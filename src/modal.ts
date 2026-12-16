import { App, Modal, Notice } from "obsidian";
import { errorMessage } from "./errors";
import { ItemKind, NameChange, splitName } from "./naming";

export type PlanItem = NameChange & {
	kind: ItemKind;
	oldPath: string;
	newPath: string;
};

export type ApplyRename = (selected: PlanItem[]) => Promise<boolean>;

/**
 * Preview of a batch rename. Every row can be unchecked; nothing is renamed
 * until the user confirms.
 */
export class RenameModal extends Modal {
	private readonly plan: PlanItem[];
	private readonly heading: string;
	private readonly onApply: ApplyRename;
	private readonly checkboxes: HTMLInputElement[] = [];
	private confirmButton: HTMLButtonElement | null = null;
	private busy = false;

	constructor(app: App, plan: PlanItem[], heading: string, onApply: ApplyRename) {
		super(app);
		this.plan = plan;
		this.heading = heading;
		this.onApply = onApply;
	}

	onOpen() {
		const { contentEl, titleEl } = this;

		titleEl.setText(this.heading);
		contentEl.empty();
		contentEl.addClass("indexflow-modal");

		contentEl.createEl("p", {
			cls: "indexflow-description",
			text: "Selected items will be renamed. Uncheck any item you want to keep as it is."
		});

		const list = contentEl.createDiv("indexflow-list");
		for (const item of this.plan) {
			this.renderRow(list, item);
		}

		const footer = contentEl.createDiv("indexflow-footer");
		const left = footer.createDiv("indexflow-footer-group");
		const right = footer.createDiv("indexflow-footer-group");

		left.createEl("button", { text: "Select all" }).addEventListener("click", () => this.setAll(true));
		left.createEl("button", { text: "Unselect all" }).addEventListener("click", () => this.setAll(false));

		right.createEl("button", { text: "Cancel" }).addEventListener("click", () => this.close());

		this.confirmButton = right.createEl("button", { cls: "mod-cta" });
		this.confirmButton.addEventListener("click", () => void this.submit());

		// Enter confirms, unless a button has focus: then that button handles it.
		this.scope.register([], "Enter", (event) => {
			if (event.target instanceof HTMLButtonElement) return true;
			void this.submit();
			return false;
		});

		this.refreshConfirm();
		this.confirmButton.focus();
	}

	onClose() {
		this.contentEl.empty();
	}

	private renderRow(list: HTMLElement, item: PlanItem) {
		const row = list.createEl("label", { cls: "indexflow-row" });

		const checkbox = row.createEl("input", { type: "checkbox" });
		checkbox.checked = true;
		checkbox.addEventListener("change", () => this.refreshConfirm());
		this.checkboxes.push(checkbox);

		const text = row.createDiv("indexflow-row-text");

		// Old name: highlight the prefix that goes away.
		const oldEl = text.createSpan("indexflow-name indexflow-name-old");
		if (item.removedPrefix) {
			oldEl.createSpan({ cls: "indexflow-mark indexflow-mark-removed", text: item.removedPrefix });
			oldEl.appendText(item.oldName.slice(item.removedPrefix.length));
		} else {
			oldEl.appendText(item.oldName);
		}

		text.createSpan({ cls: "indexflow-arrow", text: "→" });

		// New name: highlight the prefix or suffix that was added.
		const newEl = text.createSpan("indexflow-name indexflow-name-new");
		if (item.addedPrefix) {
			newEl.createSpan({ cls: "indexflow-mark", text: item.addedPrefix });
			newEl.appendText(item.newName.slice(item.addedPrefix.length));
		} else if (item.addedSuffix) {
			const { stem, ext } = splitName(item.newName, item.kind);
			const suffixStart = stem.length - item.addedSuffix.length;
			newEl.appendText(stem.slice(0, suffixStart));
			newEl.createSpan({ cls: "indexflow-mark", text: item.addedSuffix });
			newEl.appendText(ext);
		} else {
			newEl.appendText(item.newName);
		}
	}

	private setAll(checked: boolean) {
		for (const checkbox of this.checkboxes) checkbox.checked = checked;
		this.refreshConfirm();
	}

	private selectedItems(): PlanItem[] {
		return this.plan.filter((_, i) => this.checkboxes[i].checked);
	}

	private refreshConfirm() {
		if (!this.confirmButton) return;

		const count = this.selectedItems().length;
		this.confirmButton.disabled = this.busy || count === 0;
		this.confirmButton.setText(
			this.busy ? "Renaming…" : `Rename ${count} ${count === 1 ? "item" : "items"}`
		);
	}

	private async submit() {
		const selected = this.selectedItems();
		if (this.busy || selected.length === 0) return;

		this.busy = true;
		this.refreshConfirm();

		try {
			if (await this.onApply(selected)) this.close();
		} catch (error) {
			new Notice(`Index Flow: rename failed. ${errorMessage(error)}`, 10000);
		} finally {
			this.busy = false;
			this.refreshConfirm();
		}
	}
}
