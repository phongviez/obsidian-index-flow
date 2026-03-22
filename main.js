var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);

// main.ts
var main_exports = {};
__export(main_exports, {
  default: () => IndexFlow
});
module.exports = __toCommonJS(main_exports);
var import_obsidian = require("obsidian");
function naturalSort(a, b) {
  return a.localeCompare(b, void 0, { numeric: true, sensitivity: "base" });
}
function stripLeadingIndex(name) {
  const regex = /^\s*\d+[A-Za-z]*\s*(?:[.\-:_\]]\s*|\)\s*|\]\s*)/;
  return name.replace(regex, "").trim();
}
function extractLeadingIndex(name) {
  const match = name.match(/^\s*\d+[A-Za-z]*\s*(?:[.\-:_\]]\s*|\)\s*|\]\s*)/);
  return match ? match[0] : "";
}
function splitExt(filename) {
  const i = filename.lastIndexOf(".");
  if (i === -1) return { base: filename, ext: "" };
  return { base: filename.slice(0, i), ext: filename.slice(i) };
}
function basename(path) {
  var _a;
  return (_a = path.split("/").pop()) != null ? _a : path;
}
function renumberPrefix(name) {
  const m = name.match(/^(\d+\.\s+)/);
  return m ? m[1] : "";
}
function smartUniqueFilename(desiredFilename, existingFilenames) {
  if (!existingFilenames.has(desiredFilename)) return desiredFilename;
  const { base, ext } = splitExt(desiredFilename);
  let n = 1;
  while (existingFilenames.has(`${base} ${n}${ext}`)) n++;
  return `${base} ${n}${ext}`;
}
function getAddedSuffixNumber(desiredFilename, finalFilename) {
  if (desiredFilename === finalFilename) return "";
  const d = splitExt(desiredFilename);
  const f = splitExt(finalFilename);
  const re = new RegExp(`^${escapeRegExp(d.base)}\\s+(\\d+)$`);
  const m = f.base.match(re);
  return m ? m[1] : "";
}
function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
var RenameModal = class extends import_obsidian.Modal {
  constructor(app, plugin, plan, titleText) {
    super(app);
    __publicField(this, "plan");
    __publicField(this, "plugin");
    __publicField(this, "checkboxes", []);
    __publicField(this, "titleText");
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
      if (item.mode === "remove" && item.highlightPrefixOld) {
        const pfx = item.highlightPrefixOld;
        const rest = item.oldName.slice(pfx.length);
        const mark = text.createEl("mark", { text: pfx });
        mark.addClass("indexflow-mark");
        text.createSpan({ text: rest });
      } else {
        text.createSpan({ text: item.oldName });
      }
      text.createSpan({ text: " \u2192 " });
      if (item.mode === "renumber" && item.highlightPrefixNew) {
        const pfx = item.highlightPrefixNew;
        const rest = item.newName.slice(pfx.length);
        const mark = text.createEl("mark", { text: pfx });
        mark.addClass("indexflow-mark");
        text.createSpan({ text: rest });
      } else if (item.mode === "remove" && item.highlightSuffixDigitsNew) {
        const digits = item.highlightSuffixDigitsNew;
        const { base, ext } = splitExt(item.newName);
        const re = new RegExp(`^(.*\\s)(${escapeRegExp(digits)})$`);
        const m = base.match(re);
        if (m) {
          text.createSpan({ text: m[1] });
          const mark = text.createEl("mark", { text: m[2] });
          mark.addClass("indexflow-mark");
          text.createSpan({ text: ext });
        } else {
          text.createSpan({ text: item.newName });
        }
      } else {
        text.createSpan({ text: item.newName });
      }
    });
    const footer = contentEl.createDiv("indexflow-footer");
    const left = footer.createDiv("indexflow-left");
    const right = footer.createDiv("indexflow-right");
    left.createEl("button", { text: "Select all" }).onclick = () => this.checkboxes.forEach((cb) => cb.checked = true);
    left.createEl("button", { text: "Unselect all" }).onclick = () => this.checkboxes.forEach((cb) => cb.checked = false);
    const confirm = right.createEl("button", { text: "Confirm" });
    confirm.addClass("mod-warning");
    confirm.onclick = async () => {
      var _a;
      confirm.disabled = true;
      confirm.textContent = "Renaming...";
      try {
        const selected = this.plan.filter((_, i) => this.checkboxes[i].checked);
        await this.plugin.applyRename(selected);
        this.close();
      } catch (err) {
        new import_obsidian.Notice(`Rename failed: ${(_a = err == null ? void 0 : err.message) != null ? _a : String(err)}`);
        confirm.disabled = false;
        confirm.textContent = "Confirm";
      }
    };
    right.createEl("button", { text: "Cancel" }).onclick = () => this.close();
  }
  onClose() {
    this.contentEl.empty();
  }
};
var IndexFlow = class extends import_obsidian.Plugin {
  constructor() {
    super(...arguments);
    __publicField(this, "lastHistory", []);
  }
  async onload() {
    this.injectStyles();
    this.registerEvent(
      this.app.workspace.on("file-menu", (menu, file) => {
        if (!(file instanceof import_obsidian.TFolder)) return;
        menu.addSeparator();
        menu.addItem(
          (item) => item.setTitle("Renumber Markdown Files").setIcon("list-ordered").onClick(() => this.renumber(file))
        );
        if (this.lastHistory.length > 0) {
          menu.addItem(
            (item) => item.setTitle("Undo Last Rename/Remove").setIcon("undo-2").onClick(() => this.undoRename())
          );
        }
        menu.addItem(
          (item) => item.setTitle("Remove Numbering").setIcon("list-x").onClick(() => this.removeNumbering(file))
        );
        menu.addSeparator();
      })
    );
    this.addCommand({
      id: "indexflow-renumber-folder-of-active-file",
      name: "Renumber Markdown Files",
      callback: async () => {
        var _a;
        const folder = this.getActiveFileFolderOrNotice();
        if (!folder) return;
        try {
          await this.renumber(folder);
        } catch (err) {
          new import_obsidian.Notice(`Renumber failed: ${(_a = err == null ? void 0 : err.message) != null ? _a : String(err)}`);
        }
      }
    });
    this.addCommand({
      id: "indexflow-remove-numbering-folder-of-active-file",
      name: "Remove Numbering",
      callback: async () => {
        var _a;
        const folder = this.getActiveFileFolderOrNotice();
        if (!folder) return;
        try {
          await this.removeNumbering(folder);
        } catch (err) {
          new import_obsidian.Notice(`Remove failed: ${(_a = err == null ? void 0 : err.message) != null ? _a : String(err)}`);
        }
      }
    });
    this.addCommand({
      id: "indexflow-undo-last-rename-remove",
      name: "Undo Last Rename/Remove",
      callback: async () => {
        var _a;
        try {
          await this.undoRename();
        } catch (err) {
          new import_obsidian.Notice(`Undo failed: ${(_a = err == null ? void 0 : err.message) != null ? _a : String(err)}`);
        }
      }
    });
  }
  async handleRenumberHotkey() {
    const file = this.app.workspace.getActiveFile();
    if (!file) {
      new import_obsidian.Notice("No active file.");
      return;
    }
    const folder = file.parent;
    if (!folder) {
      new import_obsidian.Notice("File must be inside a folder.");
      return;
    }
    await this.processRenumber(folder.path);
  }
  async handleRemoveHotkey() {
    const file = this.app.workspace.getActiveFile();
    if (!file) {
      new import_obsidian.Notice("No active file.");
      return;
    }
    const folder = file.parent;
    if (!folder) {
      new import_obsidian.Notice("File must be inside a folder.");
      return;
    }
    await this.processRemove(folder.path);
  }
  async handleUndoHotkey() {
    if (!this.lastRenameMap || this.lastRenameMap.size === 0) {
      new import_obsidian.Notice("Nothing to undo.");
      return;
    }
    await this.processUndo();
  }
  getActiveFileFolderOrNotice() {
    const file = this.app.workspace.getActiveFile();
    if (!file) {
      new import_obsidian.Notice("No active file.");
      return null;
    }
    const folder = file.parent;
    if (!folder || folder.path === "") {
      new import_obsidian.Notice("File must be inside a folder.");
      return null;
    }
    return folder;
  }
  /* =========================
     Renumber (STRICT, no smart mode)
  ========================= */
  async renumber(folder) {
    const files = folder.children.filter((f) => f instanceof import_obsidian.TFile && f.extension === "md");
    files.sort((a, b) => naturalSort(a.name, b.name));
    const width = Math.max(2, String(files.length).length);
    const planned = /* @__PURE__ */ new Set();
    const existing = new Set(files.map((f) => f.path));
    const plan = [];
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const base = stripLeadingIndex(file.basename);
      const newName = `${String(i + 1).padStart(width, "0")}. ${base}.md`;
      const newPath = `${file.parent.path}/${newName}`;
      if (existing.has(newPath) && newPath !== file.path || planned.has(newPath)) {
        new import_obsidian.Notice(`Collision detected (Renumber): ${newName}`);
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
          highlightPrefixNew: renumberPrefix(nn) || void 0
        });
      }
    }
    if (plan.length === 0) {
      new import_obsidian.Notice("All files are already correctly numbered.");
      return;
    }
    new RenameModal(this.app, this, plan, "Renumber Confirmation").open();
  }
  /* =========================
  	   Remove Numbering (SMART)
  	   - Removes leading index
  	   - If collision, adds " 1", " 2", ...
  ========================= */
  async removeNumbering(folder) {
    const files = folder.children.filter((f) => f instanceof import_obsidian.TFile && f.extension === "md");
    const existingNames = new Set(files.map((f) => f.name));
    const plan = [];
    for (const file of files) {
      existingNames.delete(file.name);
      const oldName = file.name;
      const prefixOld = extractLeadingIndex(oldName);
      const strippedBase = stripLeadingIndex(file.basename);
      const desiredFilename = `${strippedBase}.md`;
      const finalFilename = smartUniqueFilename(desiredFilename, existingNames);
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
          highlightPrefixOld: prefixOld || void 0,
          highlightSuffixDigitsNew: getAddedSuffixNumber(desiredFilename, finalFilename) || void 0
        });
      }
    }
    if (plan.length === 0) {
      new import_obsidian.Notice("No numbering found to remove.");
      return;
    }
    new RenameModal(this.app, this, plan, "Remove Numbering Confirmation").open();
  }
  /* =========================
  	   Apply Rename (Two-phase for safety)
  ========================= */
  async applyRename(plan) {
    this.lastHistory = [];
    const stamp = Date.now();
    const tempMap = [];
    for (let i = 0; i < plan.length; i++) {
      const entry = plan[i];
      const file = this.app.vault.getAbstractFileByPath(entry.oldPath);
      if (!(file instanceof import_obsidian.TFile)) continue;
      const tmpName = `__tmp_indexflow_${stamp}_${i}__${file.name}`;
      const tmpPath = `${file.parent.path}/${tmpName}`;
      await this.app.fileManager.renameFile(file, tmpPath);
      tempMap.push({
        tempPath: tmpPath,
        finalPath: entry.newPath,
        originalPath: entry.oldPath
      });
    }
    for (const item of tempMap) {
      const tempFile = this.app.vault.getAbstractFileByPath(item.tempPath);
      if (tempFile instanceof import_obsidian.TFile) {
        await this.app.fileManager.renameFile(tempFile, item.finalPath);
        this.lastHistory.push({
          oldPath: item.originalPath,
          newPath: item.finalPath
        });
      }
    }
    new import_obsidian.Notice(`Renamed ${this.lastHistory.length} file(s).`);
  }
  async undoRename() {
    for (const entry of [...this.lastHistory].reverse()) {
      const file = this.app.vault.getAbstractFileByPath(entry.newPath);
      if (file instanceof import_obsidian.TFile) {
        await this.app.fileManager.renameFile(file, entry.oldPath);
      }
    }
    this.lastHistory = [];
    new import_obsidian.Notice("Undo completed.");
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
};
//# sourceMappingURL=main.js.map
