import { App, Plugin, TFolder, TFile, Notice, Modal } from "obsidian";

/* =========================
   Utilities
========================= */

function naturalSort(a: string, b: string): number {
	return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
}

function stripLeadingIndex(name: string): string {
	// Removes leading index like "01. ", "03a. ", "02 - ", etc.
	const regex = /^\s*\d+[A-Za-z]*\s*(?:[.\-:_\]]\s*|\)\s*|\]\s*)/;
	return name.replace(regex, "").trim();
}

function extractLeadingIndex(name: string): string {
	const match = name.match(/^\s*\d+[A-Za-z]*\s*(?:[.\-:_\]]\s*|\)\s*|\]\s*)/);
	return match ? match[0] : "";
}

function splitExt(filename: string): { base: string; ext: string } {
	const i = filename.lastIndexOf(".");
	if (i === -1) return { base: filename, ext: "" };
	return { base: filename.slice(0, i), ext: filename.slice(i) };
}

function basename(path: string): string {
	return path.split("/").pop() ?? path;
}

function parentPath(path: string): string {
	const parts = path.split("/");
	parts.pop();
	return parts.join("/");
}

function renumberPrefix(name: string): string {
	// Our renumber format is "NN. " (zero-padded).
	const m = name.match(/^(\d+\.\s+)/);
	return m ? m[1] : "";
}

/**
 * Smart suffix for REMOVE ONLY:
 * - desired: "Untitled 20.md"
 * - if exists: "Untitled 20 1.md", "Untitled 20 2.md", ...
 * Returns final filename (not full path).
 */
function smartUniqueFilename(desiredFilename: string, existingFilenames: Set<string>): string {
	if (!existingFilenames.has(desiredFilename)) return desiredFilename;

	const { base, ext } = splitExt(desiredFilename);

	let n = 1;
	while (existingFilenames.has(`${base} ${n}${ext}`)) n++;

	return `${base} ${n}${ext}`;
}

/**
 * If REMOVE had to add suffix, return the suffix number (digits) for highlighting.
 * Example:
 * desired = "Untitled 20.md"
 * final   = "Untitled 20 1.md"
 * -> returns "1"
 */
function getAddedSuffixNumber(desiredFilename: string, finalFilename: string): string {
	if (desiredFilename === finalFilename) return "";

	const d = splitExt(desiredFilename);
	const f = splitExt(finalFilename);

	// We only consider suffix inserted into base, before extension.
	// Pattern: "<desiredBase> <digits>"
	const re = new RegExp(`^${escapeRegExp(d.base)}\\s+(\\d+)$`);
	const m = f.base.match(re);
	return m ? m[1] : "";
}

function escapeRegExp(s: string): string {
	return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/* =========================
   Plan Types
========================= */

type Mode = "renumber" | "remove";

type PlanItem = {
	mode: Mode;
	oldPath: string;
	newPath: string;

	// Display helpers (filenames only)
	oldName: string;
	newName: string;

	// Highlight helpers
	// Renumber: highlightPrefixNew is "01. "
	highlightPrefixNew?: string;

	// Remove: highlightPrefixOld is "01. " to show removal; highlightSuffixDigitsNew is "1" if added
	highlightPrefixOld?: string;
	highlightSuffixDigitsNew?: string;
};

/* =========================
   Modal
========================= */

class RenameModal extends Modal {
	private plan: PlanItem[];
	private plugin: IndexFlow;
	private checkboxes: HTMLInputElement[] = [];
	private titleText: string;

	constructor(app: App, plugin: IndexFlow, plan: PlanItem[], titleText: string) {
		super(app);
		this.plugin = plugin;
		this.plan = plan;
		this.titleText = titleText;
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.addClass("indexflow-modal");

		const title = contentEl.createEl("h2", { text: this.titleText });
		title.addClass("indexflow-title");

		contentEl.createEl("p", {
			text: "Selected files will be renamed. Uncheck any file you wish to keep."
		});

		const list = contentEl.createDiv("indexflow-list");

		this.plan.forEach((item) => {
			const row = list.createDiv("indexflow-row");

			const checkbox = row.createEl("input", { type: "checkbox" });
			checkbox.checked = true;
			this.checkboxes.push(checkbox);

			const text = row.createDiv("indexflow-row-text");

			// Old side (with remove highlight if needed)
			if (item.mode === "remove" && item.highlightPrefixOld) {
				const pfx = item.highlightPrefixOld;
				const rest = item.oldName.slice(pfx.length);
				const mark = text.createEl("mark", { text: pfx });
				mark.addClass("indexflow-mark");
				text.createSpan({ text: rest });
			} else {
				text.createSpan({ text: item.oldName });
			}

			text.createSpan({ text: " → " });

			// New side (Renumber highlight prefix "01. " only)
			if (item.mode === "renumber" && item.highlightPrefixNew) {
				const pfx = item.highlightPrefixNew;
				const rest = item.newName.slice(pfx.length);

				const mark = text.createEl("mark", { text: pfx });
				mark.addClass("indexflow-mark");
				text.createSpan({ text: rest });

			} else if (item.mode === "remove" && item.highlightSuffixDigitsNew) {
				// Remove highlight: show newName, but highlight ONLY the digits (e.g. "1"), not ".md"
				const digits = item.highlightSuffixDigitsNew;
				const { base, ext } = splitExt(item.newName);

				// base is like "Untitled 20 1"
				// highlight only the final digits at the end
				const re = new RegExp(`^(.*\\s)(${escapeRegExp(digits)})$`);
				const m = base.match(re);

				if (m) {
					text.createSpan({ text: m[1] });
					const mark = text.createEl("mark", { text: m[2] });
					mark.addClass("indexflow-mark");
					text.createSpan({ text: ext });
				} else {
					// Fallback (should not happen)
					text.createSpan({ text: item.newName });
				}
			} else {
				text.createSpan({ text: item.newName });
			}
		});

		const footer = contentEl.createDiv("indexflow-footer");
		const left = footer.createDiv("indexflow-left");
		const right = footer.createDiv("indexflow-right");

		left.createEl("button", { text: "Select all" }).onclick =
			() => this.checkboxes.forEach(cb => cb.checked = true);

		left.createEl("button", { text: "Unselect all" }).onclick =
			() => this.checkboxes.forEach(cb => cb.checked = false);

		const confirm = right.createEl("button", { text: "Confirm" });
		confirm.addClass("mod-warning");

		confirm.onclick = async () => {
			confirm.disabled = true;
			confirm.textContent = "Renaming...";

			try {
				const selected = this.plan.filter((_, i) => this.checkboxes[i].checked);
				await this.plugin.applyRename(selected);
				this.close();
			} catch (err: any) {
				new Notice(`Rename failed: ${err?.message ?? String(err)}`);
				confirm.disabled = false;
				confirm.textContent = "Confirm";
			}
		};

		right.createEl("button", { text: "Cancel" }).onclick = () => this.close();
	}

	onClose() {
		this.contentEl.empty();
	}
}

/* =========================
   Plugin
========================= */

export default class IndexFlow extends Plugin {
	private lastHistory: { oldPath: string; newPath: string }[] = [];

	async onload() {
		this.injectStyles();

		this.registerEvent(
			this.app.workspace.on("file-menu", (menu, file) => {
				if (!(file instanceof TFolder)) return;

				// Separator BEFORE our plugin section
				menu.addSeparator();

				menu.addItem(item =>
					item
						.setTitle("Renumber Markdown Files")
						.setIcon("list-ordered")
						.onClick(() => this.renumber(file))
				);

				if (this.lastHistory.length > 0) {
					menu.addItem(item =>
						item
							.setTitle("Undo Last Rename/Remove")
							.setIcon("undo-2")
							.onClick(() => this.undoRename())
					);
				}

				menu.addItem(item =>
					item
						.setTitle("Remove Numbering")
						.setIcon("list-x")
						.onClick(() => this.removeNumbering(file))
				);

				// Separator AFTER our plugin section
				menu.addSeparator();
			})
		);

		this.addCommand({
			id: "indexflow-renumber-folder-of-active-file",
			name: "Renumber Markdown Files",
			callback: async () => {
				const folder = this.getActiveFileFolderOrNotice();
				if (!folder) return;

				try {
					await this.renumber(folder);
				} catch (err: any) {
					new Notice(`Renumber failed: ${err?.message ?? String(err)}`);
				}
			}
		});

		this.addCommand({
			id: "indexflow-remove-numbering-folder-of-active-file",
			name: "Remove Numbering",
			callback: async () => {
				const folder = this.getActiveFileFolderOrNotice();
				if (!folder) return;

				try {
					await this.removeNumbering(folder);
				} catch (err: any) {
					new Notice(`Remove failed: ${err?.message ?? String(err)}`);
				}
			}
		});

		this.addCommand({
			id: "indexflow-undo-last-rename-remove",
			name: "Undo Last Rename/Remove",
			callback: async () => {
				try {
					await this.undoRename();
				} catch (err: any) {
					new Notice(`Undo failed: ${err?.message ?? String(err)}`);
				}
			}
		});
	}

	private async handleRenumberHotkey() {
		const file = this.app.workspace.getActiveFile();

		if (!file) {
			new Notice("No active file.");
			return;
		}

		const folder = file.parent;

		if (!folder) {
			new Notice("File must be inside a folder.");
			return;
		}

		await this.processRenumber(folder.path);
	}

	private async handleRemoveHotkey() {
		const file = this.app.workspace.getActiveFile();

		if (!file) {
			new Notice("No active file.");
			return;
		}

		const folder = file.parent;

		if (!folder) {
			new Notice("File must be inside a folder.");
			return;
		}

		await this.processRemove(folder.path);
	}

	private async handleUndoHotkey() {
		if (!this.lastRenameMap || this.lastRenameMap.size === 0) {
			new Notice("Nothing to undo.");
			return;
		}

		await this.processUndo();
	}

	private getActiveFileFolderOrNotice(): TFolder | null {
		const file = this.app.workspace.getActiveFile();

		if (!file) {
			new Notice("No active file.");
			return null;
		}

		const folder = file.parent;

		// Root vault in Obsidian is "" (empty string), NOT "/"
		if (!folder || folder.path === "") {
			new Notice("File must be inside a folder.");
			return null;
		}

		return folder;
	}

	/* =========================
	   Renumber (STRICT, no smart mode)
	========================= */

	async renumber(folder: TFolder) {
		const files = folder.children
			.filter(f => f instanceof TFile && f.extension === "md") as TFile[];

		files.sort((a, b) => naturalSort(a.name, b.name));

		const width = Math.max(2, String(files.length).length);

		// We check collisions strictly by planned new paths.
		const planned = new Set<string>();
		const existing = new Set(files.map(f => f.path));

		const plan: PlanItem[] = [];

		for (let i = 0; i < files.length; i++) {
			const file = files[i];

			const base = stripLeadingIndex(file.basename);
			const newName = `${String(i + 1).padStart(width, "0")}. ${base}.md`;
			const newPath = `${file.parent.path}/${newName}`;

			// Collision if newPath exists for a different file OR two items plan same newPath
			if ((existing.has(newPath) && newPath !== file.path) || planned.has(newPath)) {
				new Notice(`Collision detected (Renumber): ${newName}`);
				return;
			}
			planned.add(newPath);

			if (file.path !== newPath) {
				const nn = basename(newPath);
				plan.push({
					mode: "renumber",
					oldPath: file.path,
					newPath,
					oldName: file.name,
					newName: nn,
					highlightPrefixNew: renumberPrefix(nn) || undefined
				});
			}
		}

		if (plan.length === 0) {
			new Notice("All files are already correctly numbered.");
			return;
		}

		new RenameModal(this.app, this, plan, "Renumber Confirmation").open();
	}

	/* =========================
	   Remove Numbering (SMART)
	   - Removes leading index
	   - If collision, adds " 1", " 2", ...
========================= */

	async removeNumbering(folder: TFolder) {
		const files = folder.children
			.filter(f => f instanceof TFile && f.extension === "md") as TFile[];

		// Track existing filenames in this folder (filenames only for collisions).
		// Using filenames (not full paths) is correct because all are in the same folder level for this command.
		const existingNames = new Set<string>(files.map(f => f.name));

		const plan: PlanItem[] = [];

		for (const file of files) {
			// Temporarily free itself to avoid self-collision
			existingNames.delete(file.name);

			const oldName = file.name;
			const prefixOld = extractLeadingIndex(oldName);

			const strippedBase = stripLeadingIndex(file.basename); // no ext
			const desiredFilename = `${strippedBase}.md`;

			const finalFilename = smartUniqueFilename(desiredFilename, existingNames);

			// Reserve final
			existingNames.add(finalFilename);

			const desiredPath = `${file.parent.path}/${desiredFilename}`;
			const newPath = `${file.parent.path}/${finalFilename}`;

			if (file.path !== newPath) {
				plan.push({
					mode: "remove",
					oldPath: file.path,
					newPath,
					oldName,
					newName: finalFilename,
					highlightPrefixOld: prefixOld || undefined,
					highlightSuffixDigitsNew: getAddedSuffixNumber(desiredFilename, finalFilename) || undefined
				});
			}
		}

		if (plan.length === 0) {
			new Notice("No numbering found to remove.");
			return;
		}

		new RenameModal(this.app, this, plan, "Remove Numbering Confirmation").open();
	}

	/* =========================
	   Apply Rename (Two-phase for safety)
========================= */

	async applyRename(plan: PlanItem[]) {
		this.lastHistory = [];

		const stamp = Date.now();
		const tempMap: { tempPath: string; finalPath: string; originalPath: string }[] = [];

		// Phase A: old -> temp
		for (let i = 0; i < plan.length; i++) {
			const entry = plan[i];
			const file = this.app.vault.getAbstractFileByPath(entry.oldPath);

			if (!(file instanceof TFile)) continue;

			const tmpName = `__tmp_indexflow_${stamp}_${i}__${file.name}`;
			const tmpPath = `${file.parent.path}/${tmpName}`;

			await this.app.fileManager.renameFile(file, tmpPath);

			tempMap.push({
				tempPath: tmpPath,
				finalPath: entry.newPath,
				originalPath: entry.oldPath
			});
		}

		// Phase B: temp -> final
		for (const item of tempMap) {
			const tempFile = this.app.vault.getAbstractFileByPath(item.tempPath);

			if (tempFile instanceof TFile) {
				await this.app.fileManager.renameFile(tempFile, item.finalPath);

				this.lastHistory.push({
					oldPath: item.originalPath,
					newPath: item.finalPath
				});
			}
		}

		new Notice(`Renamed ${this.lastHistory.length} file(s).`);
	}

	async undoRename() {
		for (const entry of [...this.lastHistory].reverse()) {
			const file = this.app.vault.getAbstractFileByPath(entry.newPath);
			if (file instanceof TFile) {
				await this.app.fileManager.renameFile(file, entry.oldPath);
			}
		}
		this.lastHistory = [];
		new Notice("Undo completed.");
	}

	/* =========================
	   Styling (center checkbox + fix mark height)
========================= */

	injectStyles() {
		if (document.getElementById("indexflow-style")) return;

		const style = document.createElement("style");
		style.id = "indexflow-style";

		style.textContent = `
		.indexflow-modal { padding: 0; }
		.indexflow-title { margin-top: 0; margin-bottom: 12px; }

		.indexflow-list {
			max-height: 320px;
			overflow-y: auto;
			margin: 16px 0;
			padding-left: 6px;
		}

		/* Center checkbox with text */
		.indexflow-row {
			display: flex;
			align-items: center;
			gap: 10px;
			padding: 4px 0;
		}

		/* Keep row text aligned nicely even with marks */
		.indexflow-row-text {
			display: inline-flex;
			align-items: center;
			flex-wrap: wrap;
			line-height: 1.7;
		}

		.indexflow-footer {
			display: flex;
			justify-content: space-between;
			margin-top: 18px;
		}

		.indexflow-left button + button,
		.indexflow-right button + button {
			margin-left: 8px;
		}

		/* Fix mark height so it doesn't push checkbox/text out of alignment */
		.indexflow-mark {
			background-color: var(--interactive-accent);
			color: white;
			padding: 0 4px;      /* no vertical padding */
			border-radius: 4px;
			line-height: 1.4;
		}
		`;

		document.head.appendChild(style);
	}
}