import {
	Menu,
	Notice,
	Plugin,
	TAbstractFile,
	TFile,
	TFolder,
	normalizePath
} from "obsidian";
import { errorMessage } from "./errors";
import { PlanItem, RemoveModal, RenumberModal, RenumberPreview } from "./modal";
import { ItemKind, MAX_INDEX, NameChange, planRemove, planRenumber, suggestOrder } from "./naming";

type RenameOperation = {
	oldPath: string;
	newPath: string;
};

type TransactionItem = RenameOperation & {
	file: TAbstractFile;
	tempPath: string;
};

type Action = "renumber" | "remove";

const NOTICE_ERROR_MS = 10000;

function joinPath(folderPath: string, name: string): string {
	return normalizePath(`${folderPath}/${name}`);
}

function isMarkdownFile(file: TAbstractFile): file is TFile {
	return file instanceof TFile && file.extension === "md";
}

function isFolder(file: TAbstractFile): file is TFolder {
	return file instanceof TFolder;
}

function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
	return `${count} ${count === 1 ? singular : pluralForm}`;
}

function describeKind(kind: ItemKind): { one: string; many: string } {
	return kind === "file"
		? { one: "Markdown file", many: "Markdown files" }
		: { one: "subfolder", many: "subfolders" };
}

export default class IndexFlow extends Plugin {
	/** Last applied batch, so it can be undone. Kept for the current session only. */
	private lastHistory: RenameOperation[] = [];
	/** Guards against starting a second batch while one is running. */
	private busy = false;

	onload() {
		this.registerEvent(
			this.app.workspace.on("file-menu", (menu, file) => {
				if (file instanceof TFolder) this.buildFolderMenu(menu, file);
			})
		);

		// Command ids are kept from 2.x so that existing hotkeys keep working.
		this.addFolderCommand(
			"indexflow-renumber-folder-of-active-file",
			"Renumber Markdown files",
			"file",
			"renumber"
		);
		this.addFolderCommand(
			"indexflow-remove-numbering-folder-of-active-file",
			"Remove file numbering",
			"file",
			"remove"
		);
		this.addFolderCommand(
			"indexflow-renumber-subfolders-of-active-file",
			"Renumber subfolders",
			"folder",
			"renumber"
		);
		this.addFolderCommand(
			"indexflow-remove-numbering-subfolders-of-active-file",
			"Remove folder numbering",
			"folder",
			"remove"
		);

		this.addCommand({
			id: "indexflow-undo-last-rename-remove",
			name: "Undo last operation",
			checkCallback: (checking) => {
				if (this.lastHistory.length === 0) return false;
				if (!checking) void this.undoRename();
				return true;
			}
		});
	}

	/* =========================
	   Entry points
	========================= */

	private buildFolderMenu(menu: Menu, folder: TFolder) {
		menu.addSeparator();

		menu.addItem(item => item
			.setTitle("Renumber Markdown files")
			.setIcon("list-ordered")
			.onClick(() => this.preview(folder, "file", "renumber")));

		menu.addItem(item => item
			.setTitle("Remove file numbering")
			.setIcon("list-x")
			.onClick(() => this.preview(folder, "file", "remove")));

		menu.addItem(item => item
			.setTitle("Renumber subfolders")
			.setIcon("folder-tree")
			.onClick(() => this.preview(folder, "folder", "renumber")));

		menu.addItem(item => item
			.setTitle("Remove folder numbering")
			.setIcon("folder-x")
			.onClick(() => this.preview(folder, "folder", "remove")));

		if (this.lastHistory.length > 0) {
			menu.addItem(item => item
				.setTitle("Undo last operation")
				.setIcon("undo-2")
				.onClick(() => void this.undoRename()));
		}

		menu.addSeparator();
	}

	/** Command that acts on the folder containing the active file. */
	private addFolderCommand(id: string, name: string, kind: ItemKind, action: Action) {
		this.addCommand({
			id,
			name,
			checkCallback: (checking) => {
				const folder = this.app.workspace.getActiveFile()?.parent;
				if (!folder) return false;
				if (!checking) this.preview(folder, kind, action);
				return true;
			}
		});
	}

	/* =========================
	   Planning
	========================= */

	private preview(folder: TFolder, kind: ItemKind, action: Action) {
		try {
			if (action === "renumber") {
				this.openRenumber(folder, kind);
			} else {
				this.openRemove(folder, kind);
			}
		} catch (error) {
			new Notice(`Index Flow: ${errorMessage(error)}`, NOTICE_ERROR_MS);
		}
	}

	/**
	 * Opens the sortable renumber preview. It opens even when everything is
	 * already numbered, so the order can still be changed.
	 */
	private openRenumber(folder: TFolder, kind: ItemKind) {
		const items = this.itemsOf(folder, kind);
		const { one, many } = describeKind(kind);

		if (items.length === 0) {
			new Notice(`No ${many} in this folder.`);
			return;
		}

		if (items.length > MAX_INDEX) {
			new Notice(
				`Cannot renumber: this folder has ${plural(items.length, one, many)}. ` +
				`Index Flow numbers at most ${MAX_INDEX} (01–${MAX_INDEX}). ` +
				`Move some ${many} into subfolders and try again.`,
				NOTICE_ERROR_MS
			);
			return;
		}

		const siblingNames = folder.children.map(child => child.name);
		const initialOrder = suggestOrder(items.map(item => item.name), kind);

		const buildPreview = (order: string[]): RenumberPreview => {
			const plan = planRenumber(order, siblingNames, kind);
			return {
				rows: this.toPlan(folder, kind, plan.entries),
				error: plan.collision
					? `“${plan.collision}” already exists in this folder. Rename or move that item, or change the order.`
					: undefined
			};
		};

		const heading = `Renumber ${kind === "file" ? "files" : "folders"} in “${this.folderLabel(folder)}”`;
		new RenumberModal(this.app, heading, initialOrder, buildPreview, plan => this.applyRename(plan)).open();
	}

	private openRemove(folder: TFolder, kind: ItemKind) {
		const items = this.itemsOf(folder, kind);
		const { many } = describeKind(kind);

		if (items.length === 0) {
			new Notice(`No ${many} in this folder.`);
			return;
		}

		const changes = planRemove(
			items.map(item => item.name),
			folder.children.map(child => child.name),
			kind
		);

		if (changes.length === 0) {
			new Notice(`No numbered ${many} in this folder.`);
			return;
		}

		const heading = `Remove ${kind === "file" ? "file" : "folder"} numbering in “${this.folderLabel(folder)}”`;
		new RemoveModal(this.app, heading, this.toPlan(folder, kind, changes), plan => this.applyRename(plan)).open();
	}

	private itemsOf(folder: TFolder, kind: ItemKind): TAbstractFile[] {
		return kind === "file"
			? folder.children.filter(isMarkdownFile)
			: folder.children.filter(isFolder);
	}

	private toPlan(folder: TFolder, kind: ItemKind, changes: NameChange[]): PlanItem[] {
		return changes.map(change => ({
			...change,
			kind,
			oldPath: joinPath(folder.path, change.oldName),
			newPath: joinPath(folder.path, change.newName)
		}));
	}

	private folderLabel(folder: TFolder): string {
		return folder.isRoot() ? this.app.vault.getName() : folder.name;
	}

	/* =========================
	   Apply and undo
	========================= */

	async applyRename(plan: PlanItem[]): Promise<boolean> {
		if (plan.length === 0) {
			new Notice("Nothing to rename.");
			return false;
		}

		const operations = plan.map(({ oldPath, newPath }) => ({ oldPath, newPath }));
		await this.runExclusive(() => this.executeRenameTransaction(operations));

		this.lastHistory = operations;
		new Notice(`Renamed ${plural(operations.length, "item")}.`);
		return true;
	}

	async undoRename(): Promise<void> {
		if (this.lastHistory.length === 0) {
			new Notice("Nothing to undo.");
			return;
		}

		const history = this.lastHistory;
		const operations = [...history]
			.reverse()
			.map(({ oldPath, newPath }) => ({ oldPath: newPath, newPath: oldPath }));

		try {
			await this.runExclusive(() => this.executeRenameTransaction(operations));
			this.lastHistory = [];
			new Notice(`Undid renaming of ${plural(history.length, "item")}.`);
		} catch (error) {
			new Notice(`Index Flow: undo failed. ${errorMessage(error)}`, NOTICE_ERROR_MS);
		}
	}

	private async runExclusive(task: () => Promise<void>): Promise<void> {
		if (this.busy) {
			throw new Error("Another Index Flow operation is still running.");
		}

		this.busy = true;
		try {
			await task();
		} finally {
			this.busy = false;
		}
	}

	/**
	 * Renames every item in two phases: first to a unique temporary name, then
	 * to its final name. This lets items swap names (01 ↔ 02) safely. If any
	 * step fails, every item is moved back to where it started.
	 *
	 * All checks run before the first rename, so an invalid batch changes nothing.
	 */
	private async executeRenameTransaction(operations: RenameOperation[]): Promise<void> {
		const normalized = operations.map(({ oldPath, newPath }) => ({
			oldPath: normalizePath(oldPath),
			newPath: normalizePath(newPath)
		}));
		const sourcePaths = new Set<string>();
		const targetPaths = new Set<string>();

		for (const { oldPath, newPath } of normalized) {
			if (sourcePaths.has(oldPath)) throw new Error(`Duplicate source path: ${oldPath}`);
			if (targetPaths.has(newPath)) throw new Error(`Duplicate target path: ${newPath}`);

			sourcePaths.add(oldPath);
			targetPaths.add(newPath);
		}

		const stamp = Date.now();
		const reservedPaths = new Set([...sourcePaths, ...targetPaths]);
		const transaction: TransactionItem[] = [];

		for (let i = 0; i < normalized.length; i++) {
			const operation = normalized[i];
			const file = this.app.vault.getAbstractFileByPath(operation.oldPath);

			if (!file) {
				throw new Error(`“${operation.oldPath}” no longer exists. Nothing was renamed.`);
			}
			if (!file.parent) {
				throw new Error("The vault root cannot be renamed.");
			}

			const target = this.app.vault.getAbstractFileByPath(operation.newPath);
			if (target && !sourcePaths.has(operation.newPath)) {
				throw new Error(
					`“${operation.newPath}” is already taken. The folder may have changed since the preview opened. Nothing was renamed.`
				);
			}

			const tempPath = this.uniqueTempPath(file, `${stamp}_${i}`, reservedPaths);
			reservedPaths.add(tempPath);
			transaction.push({ ...operation, file, tempPath });
		}

		try {
			// Phase A: free every source path.
			for (const item of transaction) {
				await this.app.fileManager.renameFile(item.file, item.tempPath);
			}

			// Phase B: move every item to its final path.
			for (const item of transaction) {
				await this.app.fileManager.renameFile(item.file, item.newPath);
			}
		} catch (error) {
			const rollbackErrors = await this.rollbackTransaction(transaction);
			const rollbackStatus = rollbackErrors.length === 0
				? "All changes were rolled back."
				: `Rollback incomplete: ${rollbackErrors.join("; ")}`;

			throw new Error(`${errorMessage(error)} ${rollbackStatus}`);
		}
	}

	/** A free path next to `file`, used to park it during the two-phase rename. */
	private uniqueTempPath(file: TAbstractFile, id: string, reserved: Set<string>): string {
		const folderPath = file.parent?.path ?? "";

		for (let attempt = 0; ; attempt++) {
			const suffix = attempt === 0 ? "" : `_${attempt}`;
			const tempPath = joinPath(folderPath, `__tmp_indexflow_${id}${suffix}__${file.name}`);

			if (!reserved.has(tempPath) && !this.app.vault.getAbstractFileByPath(tempPath)) {
				return tempPath;
			}
		}
	}

	private async rollbackTransaction(transaction: TransactionItem[]): Promise<string[]> {
		const errors: string[] = [];

		// Move items that already reached their final path back to their temporary path.
		for (const item of transaction) {
			if (item.file.path !== item.newPath) continue;

			try {
				await this.app.fileManager.renameFile(item.file, item.tempPath);
			} catch (error) {
				errors.push(`${item.file.path}: ${errorMessage(error)}`);
			}
		}

		// With every final path free again, restore the original paths.
		for (const item of [...transaction].reverse()) {
			if (item.file.path === item.oldPath) continue;

			if (item.file.path !== item.tempPath) {
				errors.push(`${item.oldPath}: item is at unexpected path ${item.file.path}`);
				continue;
			}

			try {
				await this.app.fileManager.renameFile(item.file, item.oldPath);
			} catch (error) {
				errors.push(`${item.oldPath}: ${errorMessage(error)}`);
			}
		}

		return errors;
	}
}
