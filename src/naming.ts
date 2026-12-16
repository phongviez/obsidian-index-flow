/**
 * Pure naming logic for Index Flow.
 *
 * Nothing in this module touches the Obsidian API, so it can be unit-tested
 * with plain Node. It works on names only (never paths): the plugin layer is
 * responsible for turning names into vault paths.
 */

export type ItemKind = "file" | "folder";

/** Highest index Index Flow will assign. Indexes are always two digits. */
export const MAX_INDEX = 99;

/**
 * Leading index recognised by Index Flow:
 * - current format: exactly two digits followed by whitespace ("01 ")
 * - legacy format from v1/v2: one to three digits, a dot and whitespace ("01. ", "100. ")
 *
 * The lookahead requires a visible character after the prefix, so a name that
 * consists of nothing but an index is never reduced to an empty name.
 */
const INDEX_PREFIX_PATTERN = /^(?:\d{1,3}\.\s+|\d{2}\s+)(?=\S)/;

export type NameChange = {
	oldName: string;
	newName: string;
	/** Prefix removed from the old name, if any ("01. "). */
	removedPrefix?: string;
	/** Prefix added to the new name by renumbering ("01 "). */
	addedPrefix?: string;
	/** Digits appended to avoid a collision when removing numbering ("1"). */
	addedSuffix?: string;
};

export type RenumberResult =
	| { status: "ok"; changes: NameChange[] }
	| { status: "too-many"; count: number }
	| { status: "collision"; name: string };

/* =========================
   Basic helpers
========================= */

export function naturalCompare(a: string, b: string): number {
	return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
}

/** Key used to detect collisions: Windows and macOS file systems ignore case. */
function nameKey(name: string): string {
	return name.normalize("NFC").toLowerCase();
}

/**
 * Splits a name into stem and extension. Folders never have an extension, so
 * "v1.2 Drafts" stays intact.
 */
export function splitName(name: string, kind: ItemKind): { stem: string; ext: string } {
	if (kind === "folder") return { stem: name, ext: "" };

	const dot = name.lastIndexOf(".");
	if (dot <= 0) return { stem: name, ext: "" };

	return { stem: name.slice(0, dot), ext: name.slice(dot) };
}

export function extractIndexPrefix(stem: string): string {
	const match = stem.match(INDEX_PREFIX_PATTERN);
	return match ? match[0] : "";
}

export function stripIndexPrefix(stem: string): string {
	return stem.slice(extractIndexPrefix(stem).length);
}

/** Numeric value of the leading index, or null when the stem is not numbered. */
export function parseIndex(stem: string): number | null {
	const prefix = extractIndexPrefix(stem);
	return prefix ? parseInt(prefix, 10) : null;
}

export function formatIndex(index: number): string {
	if (!Number.isInteger(index) || index < 1 || index > MAX_INDEX) {
		throw new RangeError(`Index must be an integer between 1 and ${MAX_INDEX}: ${index}`);
	}
	return `${String(index).padStart(2, "0")} `;
}

/**
 * Order used when renumbering: numbered items keep their relative order (by
 * index, then by title), unnumbered items follow in natural order. This way a
 * newly created note lands at the end of the list.
 */
export function compareForRenumber(a: string, b: string, kind: ItemKind): number {
	const stemA = splitName(a, kind).stem;
	const stemB = splitName(b, kind).stem;
	const indexA = parseIndex(stemA);
	const indexB = parseIndex(stemB);

	if (indexA !== null && indexB !== null) {
		return (
			indexA - indexB ||
			naturalCompare(stripIndexPrefix(stemA), stripIndexPrefix(stemB)) ||
			naturalCompare(a, b)
		);
	}
	if (indexA !== null) return -1;
	if (indexB !== null) return 1;
	return naturalCompare(a, b);
}

/* =========================
   Planning
========================= */

/**
 * Plans renumbering of `names` (the items to number) inside a folder whose
 * children are `siblingNames` (all children, including `names`).
 *
 * Only names of items that are NOT being renumbered count as occupied: items
 * inside the batch free their names during the two-phase rename.
 */
export function planRenumber(
	names: string[],
	siblingNames: string[],
	kind: ItemKind
): RenumberResult {
	if (names.length > MAX_INDEX) {
		return { status: "too-many", count: names.length };
	}

	const ordered = [...names].sort((a, b) => compareForRenumber(a, b, kind));
	const batch = new Set(names.map(nameKey));
	const occupied = new Set(siblingNames.map(nameKey).filter(key => !batch.has(key)));
	const planned = new Set<string>();
	const changes: NameChange[] = [];

	for (let i = 0; i < ordered.length; i++) {
		const oldName = ordered[i];
		const { stem, ext } = splitName(oldName, kind);
		const prefix = formatIndex(i + 1);
		const newName = `${prefix}${stripIndexPrefix(stem)}${ext}`;
		const key = nameKey(newName);

		if (occupied.has(key) || planned.has(key)) {
			return { status: "collision", name: newName };
		}
		planned.add(key);

		if (newName !== oldName) {
			changes.push({
				oldName,
				newName,
				removedPrefix: extractIndexPrefix(stem) || undefined,
				addedPrefix: prefix
			});
		}
	}

	return { status: "ok", changes };
}

/**
 * Plans removal of leading indexes from `names` inside a folder whose children
 * are `siblingNames`. When the bare name is taken, a numeric suffix is added:
 * "Note.md" → "Note 1.md" → "Note 2.md".
 *
 * Names are claimed conservatively: an item's current name stays reserved
 * until that item has been processed, so the result is valid no matter which
 * items end up being renamed.
 */
export function planRemove(
	names: string[],
	siblingNames: string[],
	kind: ItemKind
): NameChange[] {
	const ordered = [...names].sort((a, b) => compareForRenumber(a, b, kind));
	const taken = new Set(siblingNames.map(nameKey));
	const changes: NameChange[] = [];

	for (const oldName of ordered) {
		const { stem, ext } = splitName(oldName, kind);
		const removedPrefix = extractIndexPrefix(stem);
		if (!removedPrefix) continue;

		taken.delete(nameKey(oldName));

		const bareStem = stem.slice(removedPrefix.length);
		let newName = `${bareStem}${ext}`;
		let addedSuffix: string | undefined;

		for (let n = 1; taken.has(nameKey(newName)); n++) {
			addedSuffix = String(n);
			newName = `${bareStem} ${n}${ext}`;
		}

		taken.add(nameKey(newName));
		changes.push({ oldName, newName, removedPrefix, addedSuffix });
	}

	return changes;
}
