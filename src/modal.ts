import { App, Modal, Notice, setIcon } from "obsidian";
import { errorMessage } from "./errors";
import { ItemKind, NameChange, changedEntries, splitName } from "./naming";

export type PlanItem = NameChange & {
	kind: ItemKind;
	oldPath: string;
	newPath: string;
};

export type ApplyRename = (items: PlanItem[]) => Promise<boolean>;

/** Renumber preview for a given order of item names. */
export type RenumberPreview = {
	/** One row per item, in the given order (unchanged items included). */
	rows: PlanItem[];
	/** Problem that blocks confirming this order, if any. */
	error?: string;
};

type PreviewState = {
	/** Items that will be renamed on confirm. */
	changes: PlanItem[];
	error?: string;
	/** Shown when there is nothing to rename. */
	emptyMessage: string;
};

/* =========================
   Shared preview dialog
========================= */

/**
 * Base preview dialog: a list, a status line and Cancel / Rename buttons.
 * Every listed change is applied together; nothing is renamed until the user
 * confirms.
 */
abstract class PreviewModal extends Modal {
	protected listEl!: HTMLElement;
	private statusEl!: HTMLElement;
	private confirmButton!: HTMLButtonElement;
	private busy = false;
	private readonly heading: string;
	private readonly onApply: ApplyRename;

	protected constructor(app: App, heading: string, onApply: ApplyRename) {
		super(app);
		this.heading = heading;
		this.onApply = onApply;
	}

	protected abstract description(): string;
	protected abstract renderList(): void;
	protected abstract state(): PreviewState;

	/** Extra buttons on the left side of the footer. */
	protected renderFooterStart(_container: HTMLElement): void {}

	onOpen() {
		const { contentEl, titleEl } = this;

		titleEl.setText(this.heading);
		contentEl.empty();
		contentEl.addClass("indexflow-modal");

		contentEl.createEl("p", { cls: "indexflow-description", text: this.description() });

		this.listEl = contentEl.createDiv("indexflow-list");
		this.statusEl = contentEl.createDiv("indexflow-status");

		const footer = contentEl.createDiv("indexflow-footer");
		this.renderFooterStart(footer.createDiv("indexflow-footer-group"));

		const end = footer.createDiv("indexflow-footer-group");
		end.createEl("button", { text: "Cancel" }).addEventListener("click", () => this.close());
		this.confirmButton = end.createEl("button", { cls: "mod-cta" });
		this.confirmButton.addEventListener("click", () => void this.submit());

		// Enter confirms, unless a button has focus: then that button handles it.
		this.scope.register([], "Enter", (event) => {
			if (event.target instanceof HTMLButtonElement) return true;
			void this.submit();
			return false;
		});

		this.renderList();
		this.refresh();
	}

	onClose() {
		this.contentEl.empty();
	}

	/** Updates the status line and the confirm button from the current state. */
	protected refresh() {
		const { changes, error, emptyMessage } = this.state();
		const count = changes.length;

		this.statusEl.toggleClass("mod-error", Boolean(error));
		this.statusEl.setText(
			error ?? (count === 0 ? emptyMessage : `${count} ${count === 1 ? "item" : "items"} will be renamed.`)
		);

		this.confirmButton.disabled = this.busy || Boolean(error) || count === 0;
		this.confirmButton.setText(
			this.busy ? "Renaming…" : count === 0 ? "Rename" : `Rename ${count} ${count === 1 ? "item" : "items"}`
		);
	}

	private async submit() {
		const { changes, error } = this.state();
		if (this.busy || error || changes.length === 0) return;

		this.busy = true;
		this.refresh();

		try {
			if (await this.onApply(changes)) this.close();
		} catch (error) {
			new Notice(`Index Flow: rename failed. ${errorMessage(error)}`, 10000);
		} finally {
			this.busy = false;
			this.refresh();
		}
	}
}

/* =========================
   Row rendering helpers
========================= */

function renderOldName(container: HTMLElement, item: NameChange) {
	container.empty();
	if (item.removedPrefix && item.newName !== item.oldName) {
		container.createSpan({ cls: "indexflow-mark indexflow-mark-removed", text: item.removedPrefix });
		container.appendText(item.oldName.slice(item.removedPrefix.length));
	} else {
		container.appendText(item.oldName);
	}
}

function renderNewName(container: HTMLElement, item: PlanItem) {
	container.empty();
	if (item.addedPrefix) {
		container.createSpan({ cls: "indexflow-mark", text: item.addedPrefix });
		container.appendText(item.newName.slice(item.addedPrefix.length));
	} else if (item.addedSuffix) {
		const { stem, ext } = splitName(item.newName, item.kind);
		const suffixStart = stem.length - item.addedSuffix.length;
		container.appendText(stem.slice(0, suffixStart));
		container.createSpan({ cls: "indexflow-mark", text: item.addedSuffix });
		container.appendText(ext);
	} else {
		container.appendText(item.newName);
	}
}

/* =========================
   Remove numbering
========================= */

export class RemoveModal extends PreviewModal {
	private readonly plan: PlanItem[];

	constructor(app: App, heading: string, plan: PlanItem[], onApply: ApplyRename) {
		super(app, heading, onApply);
		this.plan = plan;
	}

	protected description(): string {
		return "The numbering below will be removed from every listed item.";
	}

	protected renderList() {
		for (const item of this.plan) {
			const row = this.listEl.createDiv("indexflow-row");
			const text = row.createDiv("indexflow-row-text");

			renderOldName(text.createSpan("indexflow-name"), item);
			text.createSpan({ cls: "indexflow-arrow", text: "→" });
			renderNewName(text.createSpan("indexflow-name"), item);
		}
	}

	protected state(): PreviewState {
		return { changes: this.plan, emptyMessage: "Nothing to rename." };
	}
}

/* =========================
   Renumber (sortable)
========================= */

type SortableRow = {
	name: string;
	el: HTMLElement;
	indexEl: HTMLElement;
	oldEl: HTMLElement;
	newEl: HTMLElement;
};

/** Distance from the list edge, in pixels, where dragging scrolls the list. */
const AUTOSCROLL_ZONE = 40;
const AUTOSCROLL_STEP = 12;

/**
 * Renumber preview. Numbers 01, 02, 03 … stay in place; dragging a row (or
 * pressing Alt+↑ / Alt+↓ on it) moves the item to another number.
 */
export class RenumberModal extends PreviewModal {
	private rows: SortableRow[] = [];
	private dragged: SortableRow | null = null;
	private preview: RenumberPreview = { rows: [] };
	private readonly initialOrder: string[];
	private readonly buildPreview: (order: string[]) => RenumberPreview;

	constructor(
		app: App,
		heading: string,
		initialOrder: string[],
		buildPreview: (order: string[]) => RenumberPreview,
		onApply: ApplyRename
	) {
		super(app, heading, onApply);
		this.initialOrder = initialOrder;
		this.buildPreview = buildPreview;
	}

	protected description(): string {
		return "Drag items to change their order, or use Alt+↑ and Alt+↓. Numbers stay in place; every item is renamed to match its position.";
	}

	protected renderFooterStart(container: HTMLElement) {
		container.createEl("button", { text: "Reset order" }).addEventListener("click", () => {
			this.applyOrder(this.initialOrder);
		});
	}

	protected renderList() {
		this.listEl.addClass("is-sortable");
		this.rows = this.initialOrder.map(name => this.createRow(name));

		this.listEl.addEventListener("dragover", (event) => this.onDragOver(event));
		this.listEl.addEventListener("drop", (event) => event.preventDefault());
	}

	protected state(): PreviewState {
		return {
			changes: changedEntries(this.preview.rows),
			error: this.preview.error,
			emptyMessage: "Already numbered in this order. Drag items to change it."
		};
	}

	/** Recomputes names for the current order, then updates rows and footer. */
	protected refresh() {
		this.preview = this.buildPreview(this.currentOrder());

		this.preview.rows.forEach((item, i) => {
			const row = this.rows[i];
			const unchanged = item.newName === item.oldName;

			row.indexEl.setText(String(i + 1).padStart(2, "0"));
			row.el.toggleClass("is-unchanged", unchanged);
			renderOldName(row.oldEl, item);
			renderNewName(row.newEl, item);
		});

		super.refresh();
	}

	private createRow(name: string): SortableRow {
		const el = this.listEl.createDiv({ cls: "indexflow-row indexflow-sortable-row" });
		el.draggable = true;
		el.tabIndex = 0;
		el.setAttr("aria-label", `${name}. Press Alt+Up or Alt+Down to move.`);

		const indexEl = el.createDiv("indexflow-index");
		setIcon(el.createDiv("indexflow-grip"), "grip-vertical");

		const text = el.createDiv("indexflow-row-text");
		const oldEl = text.createSpan("indexflow-name indexflow-name-old");
		text.createSpan({ cls: "indexflow-arrow", text: "→" });
		const newEl = text.createSpan("indexflow-name indexflow-name-new");

		const row: SortableRow = { name, el, indexEl, oldEl, newEl };

		el.addEventListener("dragstart", (event) => {
			this.dragged = row;
			el.addClass("is-dragging");
			if (event.dataTransfer) {
				event.dataTransfer.effectAllowed = "move";
				event.dataTransfer.setData("text/plain", name);
			}
		});

		el.addEventListener("dragend", () => {
			el.removeClass("is-dragging");
			this.dragged = null;
		});

		el.addEventListener("keydown", (event) => {
			if (!event.altKey || (event.key !== "ArrowUp" && event.key !== "ArrowDown")) return;
			event.preventDefault();
			this.moveBy(row, event.key === "ArrowUp" ? -1 : 1);
		});

		return row;
	}

	private onDragOver(event: DragEvent) {
		if (!this.dragged) return;

		event.preventDefault();
		if (event.dataTransfer) event.dataTransfer.dropEffect = "move";

		this.autoScroll(event.clientY);

		// Insert the dragged row before the first row whose middle is below the pointer.
		const before = this.rows.find(row => {
			if (row === this.dragged) return false;
			const rect = row.el.getBoundingClientRect();
			return event.clientY < rect.top + rect.height / 2;
		});

		const reference = before?.el ?? null;
		if (reference === this.dragged.el.nextElementSibling && reference !== null) return;
		if (reference === null && this.listEl.lastElementChild === this.dragged.el) return;

		this.listEl.insertBefore(this.dragged.el, reference);
		this.syncRowsFromDom();
		this.refresh();
	}

	private autoScroll(clientY: number) {
		const rect = this.listEl.getBoundingClientRect();
		if (clientY < rect.top + AUTOSCROLL_ZONE) {
			this.listEl.scrollTop -= AUTOSCROLL_STEP;
		} else if (clientY > rect.bottom - AUTOSCROLL_ZONE) {
			this.listEl.scrollTop += AUTOSCROLL_STEP;
		}
	}

	private moveBy(row: SortableRow, delta: number) {
		const from = this.rows.indexOf(row);
		const to = from + delta;
		if (to < 0 || to >= this.rows.length) return;

		const order = this.currentOrder();
		order.splice(to, 0, ...order.splice(from, 1));
		this.applyOrder(order);

		row.el.focus();
		row.el.scrollIntoView({ block: "nearest" });
	}

	/** Rearranges the rows to match `order` (a permutation of item names). */
	private applyOrder(order: string[]) {
		const byName = new Map(this.rows.map(row => [row.name, row]));
		for (const name of order) {
			const row = byName.get(name);
			if (row) this.listEl.appendChild(row.el);
		}
		this.syncRowsFromDom();
		this.refresh();
	}

	private syncRowsFromDom() {
		const byEl = new Map(this.rows.map(row => [row.el, row]));
		this.rows = Array.from(this.listEl.children)
			.map(el => byEl.get(el as HTMLElement))
			.filter((row): row is SortableRow => row !== undefined);
	}

	private currentOrder(): string[] {
		return this.rows.map(row => row.name);
	}
}
