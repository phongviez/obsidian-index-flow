import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
	MAX_INDEX,
	changedEntries,
	compareForRenumber,
	extractIndexPrefix,
	formatIndex,
	parseIndex,
	planRemove,
	planRenumber,
	splitName,
	stripIndexPrefix,
	suggestOrder
} from "../src/naming.ts";
import type { NameChange } from "../src/naming.ts";

function renames(changes: NameChange[]): string[] {
	return changes.map(change => `${change.oldName} -> ${change.newName}`);
}

/** Renumbers in the suggested order and returns only the items that change. */
function renumberChanges(names: string[], siblings: string[] = names, kind: "file" | "folder" = "file"): NameChange[] {
	const plan = planRenumber(suggestOrder(names, kind), siblings, kind);
	assert.equal(plan.collision, undefined, `unexpected collision: ${plan.collision}`);
	return changedEntries(plan.entries);
}

describe("index prefix detection", () => {
	test("recognises the current two-digit format", () => {
		assert.equal(extractIndexPrefix("01 Intro"), "01 ");
		assert.equal(extractIndexPrefix("99 Last"), "99 ");
		assert.equal(stripIndexPrefix("07 Setup guide"), "Setup guide");
	});

	test("recognises the legacy dotted format from v1/v2", () => {
		assert.equal(extractIndexPrefix("01. Intro"), "01. ");
		assert.equal(extractIndexPrefix("1. Intro"), "1. ");
		assert.equal(extractIndexPrefix("100. Intro"), "100. ");
		assert.equal(stripIndexPrefix("03.  Spaced"), "Spaced");
	});

	test("leaves dates, years and other leading numbers alone", () => {
		for (const stem of [
			"2024-01-15 Daily",
			"2024 Review",
			"1984 - Orwell",
			"3D-Printing",
			"3D Printing",
			"100_days",
			"100 Days",
			"7 Habits",
			"1.5 Release notes",
			"v2. Notes",
			"Intro"
		]) {
			assert.equal(extractIndexPrefix(stem), "", stem);
			assert.equal(stripIndexPrefix(stem), stem, stem);
		}
	});

	test("never reduces a name to nothing", () => {
		assert.equal(extractIndexPrefix("01"), "");
		assert.equal(extractIndexPrefix("01 "), "");
		assert.equal(extractIndexPrefix("01. "), "");
	});

	test("parses the numeric value of the index", () => {
		assert.equal(parseIndex("05 Five"), 5);
		assert.equal(parseIndex("12. Twelve"), 12);
		assert.equal(parseIndex("Plain"), null);
	});
});

describe("formatIndex", () => {
	test("always pads to two digits", () => {
		assert.equal(formatIndex(1), "01 ");
		assert.equal(formatIndex(10), "10 ");
		assert.equal(formatIndex(MAX_INDEX), "99 ");
	});

	test("rejects indexes outside 1–99", () => {
		assert.throws(() => formatIndex(0), RangeError);
		assert.throws(() => formatIndex(100), RangeError);
		assert.throws(() => formatIndex(1.5), RangeError);
	});
});

describe("splitName", () => {
	test("splits the extension of files only", () => {
		assert.deepEqual(splitName("01 Note.md", "file"), { stem: "01 Note", ext: ".md" });
		assert.deepEqual(splitName("v1.2 Drafts", "folder"), { stem: "v1.2 Drafts", ext: "" });
		assert.deepEqual(splitName(".hidden", "file"), { stem: ".hidden", ext: "" });
	});
});

describe("compareForRenumber", () => {
	test("keeps numbered items in index order, then unnumbered items", () => {
		const names = ["Zeta.md", "10 Ten.md", "02. Two.md", "Alpha.md", "01 One.md"];
		names.sort((a, b) => compareForRenumber(a, b, "file"));
		assert.deepEqual(names, ["01 One.md", "02. Two.md", "10 Ten.md", "Alpha.md", "Zeta.md"]);
	});

	test("sorts unnumbered items naturally", () => {
		const names = ["Note 10.md", "Note 2.md", "Note 1.md"];
		names.sort((a, b) => compareForRenumber(a, b, "file"));
		assert.deepEqual(names, ["Note 1.md", "Note 2.md", "Note 10.md"]);
	});
});

describe("suggestOrder", () => {
	test("keeps numbered items first and appends new ones", () => {
		assert.deepEqual(
			suggestOrder(["New.md", "03 C.md", "01 A.md"], "file"),
			["01 A.md", "03 C.md", "New.md"]
		);
	});
});

describe("planRenumber", () => {
	test("numbers unnumbered files with the new format", () => {
		const changes = renumberChanges(["Intro.md", "Setup.md"]);

		assert.deepEqual(renames(changes), ["Intro.md -> 01 Intro.md", "Setup.md -> 02 Setup.md"]);
		assert.equal(changes[0].addedPrefix, "01 ");
	});

	test("converts the legacy dotted format", () => {
		const changes = renumberChanges(["01. Intro.md", "02. Setup.md", "100. Late.md"]);

		assert.deepEqual(renames(changes), [
			"01. Intro.md -> 01 Intro.md",
			"02. Setup.md -> 02 Setup.md",
			"100. Late.md -> 03 Late.md"
		]);
		assert.equal(changes[0].removedPrefix, "01. ");
	});

	test("closes gaps and appends new items at the end", () => {
		const changes = renumberChanges(["01 A.md", "03 C.md", "07 D.md", "New note.md"]);

		assert.deepEqual(renames(changes), [
			"03 C.md -> 02 C.md",
			"07 D.md -> 03 D.md",
			"New note.md -> 04 New note.md"
		]);
	});

	test("returns one entry per item, unchanged ones included", () => {
		const names = ["01 A.md", "02 B.md"];
		const plan = planRenumber(names, names, "file");

		assert.deepEqual(renames(plan.entries), ["01 A.md -> 01 A.md", "02 B.md -> 02 B.md"]);
		assert.deepEqual(changedEntries(plan.entries), []);
	});

	test("follows the given order exactly (drag and drop)", () => {
		const names = ["01 Intro.md", "02 Setup.md", "03 Troubleshoot.md"];
		const plan = planRenumber(["01 Intro.md", "03 Troubleshoot.md", "02 Setup.md"], names, "file");

		assert.deepEqual(renames(changedEntries(plan.entries)), [
			"03 Troubleshoot.md -> 02 Troubleshoot.md",
			"02 Setup.md -> 03 Setup.md"
		]);
	});

	test("handles a full reversal", () => {
		const names = ["01 A.md", "02 B.md", "03 C.md"];
		const plan = planRenumber([...names].reverse(), names, "file");

		assert.deepEqual(renames(plan.entries), ["03 C.md -> 01 C.md", "02 B.md -> 02 B.md", "01 A.md -> 03 A.md"]);
		assert.equal(plan.collision, undefined);
	});

	test("does not report a collision with a name freed by the same batch", () => {
		// "X.md" becomes "02 X.md", which "02 X.md" frees by becoming "01 X.md".
		const changes = renumberChanges(["02 X.md", "X.md"]);

		assert.deepEqual(renames(changes), ["02 X.md -> 01 X.md", "X.md -> 02 X.md"]);
	});

	test("reports a collision with an item outside the batch", () => {
		const plan = planRenumber(["Intro.md"], ["Intro.md", "01 Intro.md"], "file");
		assert.equal(plan.collision, "01 Intro.md");
	});

	test("a different order can resolve a collision", () => {
		const siblings = ["A.md", "B.md", "01 A.md"];
		assert.equal(planRenumber(["A.md", "B.md"], siblings, "file").collision, "01 A.md");
		assert.equal(planRenumber(["B.md", "A.md"], siblings, "file").collision, undefined);
	});

	test("treats names that differ only in case as a collision", () => {
		const plan = planRenumber(["Intro.md"], ["Intro.md", "01 intro.md"], "file");
		assert.equal(plan.collision, "01 Intro.md");
	});

	test("accepts exactly 99 items", () => {
		const names = Array.from({ length: 99 }, (_, i) => `Note ${i + 1}.md`);
		const changes = renumberChanges(names);

		assert.equal(changes.length, 99);
		assert.equal(changes[98].newName, "99 Note 99.md");
	});

	test("refuses more than 99 items", () => {
		const names = Array.from({ length: 100 }, (_, i) => `Note ${i + 1}.md`);
		assert.throws(() => planRenumber(names, names, "file"), RangeError);
	});

	test("renumbers folders without treating dots as extensions", () => {
		const changes = renumberChanges(["v1.2 Drafts", "Archive"], undefined, "folder");

		assert.deepEqual(renames(changes), ["Archive -> 01 Archive", "v1.2 Drafts -> 02 v1.2 Drafts"]);
	});

	test("ignores siblings of the other kind unless their names clash", () => {
		const changes = renumberChanges(["Notes.md"], ["Notes.md", "Notes", "image.png"]);
		assert.deepEqual(renames(changes), ["Notes.md -> 01 Notes.md"]);
	});
});

describe("planRemove", () => {
	test("removes both current and legacy prefixes", () => {
		const names = ["01 Intro.md", "02. Setup.md", "Plain.md"];
		const changes = planRemove(names, names, "file");

		assert.deepEqual(renames(changes), ["01 Intro.md -> Intro.md", "02. Setup.md -> Setup.md"]);
		assert.equal(changes[0].removedPrefix, "01 ");
	});

	test("adds a suffix when the bare name is taken", () => {
		const names = ["01 Note.md", "02 Note.md", "Note.md"];
		const changes = planRemove(names, names, "file");

		assert.deepEqual(renames(changes), ["01 Note.md -> Note 1.md", "02 Note.md -> Note 2.md"]);
		assert.equal(changes[0].addedSuffix, "1");
	});

	test("lets the first item take a name that is free", () => {
		const names = ["01 Note.md", "02 Note.md"];
		const changes = planRemove(names, names, "file");

		assert.deepEqual(renames(changes), ["01 Note.md -> Note.md", "02 Note.md -> Note 1.md"]);
		assert.equal(changes[0].addedSuffix, undefined);
	});

	test("checks collisions case-insensitively", () => {
		const changes = planRemove(["01 Note.md"], ["01 Note.md", "note.md"], "file");
		assert.deepEqual(renames(changes), ["01 Note.md -> Note 1.md"]);
	});

	test("does not touch dated or numeric titles", () => {
		const names = ["2024-01-15 Daily.md", "1984 - Orwell.md", "100 Days.md"];
		assert.deepEqual(planRemove(names, names, "file"), []);
	});

	test("has no upper limit on the number of items", () => {
		const names = Array.from({ length: 150 }, (_, i) => `${String((i % 99) + 1).padStart(2, "0")} Note ${i}.md`);
		assert.equal(planRemove(names, names, "file").length, 150);
	});

	test("works for folders", () => {
		const names = ["01 Projects", "02 Areas"];
		assert.deepEqual(renames(planRemove(names, names, "folder")), ["01 Projects -> Projects", "02 Areas -> Areas"]);
	});
});
