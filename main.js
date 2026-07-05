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
var LEADING_INDEX_PATTERN = /^\s*\d+[A-Za-z]*\s*(?:[.\-:_\]]|\))\s*/;
function stripLeadingIndex(name) {
  return name.replace(LEADING_INDEX_PATTERN, "").trim();
}
function extractLeadingIndex(name) {
  const match = name.match(LEADING_INDEX_PATTERN);
  return match ? match[0] : "";
}
function splitExt(filename) {
  const i = filename.lastIndexOf(".");
  if (i === -1) return { base: filename, ext: "" };
  return { base: filename.slice(0, i), ext: filename.slice(i) };
}
function joinPath(folderPath, filename) {
  return (0, import_obsidian.normalizePath)(`${folderPath}/${filename}`);
}
function renumberPrefix(name) {
  const m = name.match(/^(\d+\.\s+)/);
  return m ? m[1] : "";
}
function smartUniqueName(desiredName, existingNames, preserveExtension) {
  if (!existingNames.has(desiredName)) return desiredName;
  const { base, ext } = preserveExtension ? splitExt(desiredName) : { base: desiredName, ext: "" };
  let n = 1;
  while (existingNames.has(`${base} ${n}${ext}`)) n++;
  return `${base} ${n}${ext}`;
}
function getAddedSuffixNumber(desiredName, finalName, preserveExtension) {
  if (desiredName === finalName) return "";
  const d = preserveExtension ? splitExt(desiredName) : { base: desiredName, ext: "" };
  const f = preserveExtension ? splitExt(finalName) : { base: finalName, ext: "" };
  const re = new RegExp(`^${escapeRegExp(d.base)}\\s+(\\d+)$`);
  const m = f.base.match(re);
  return m ? m[1] : "";
}
function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function errorMessage(error) {
  return error instanceof Error ? error.message : String(error);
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
      text: "Selected items will be renamed. Uncheck any item you wish to keep."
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
        const { base, ext } = item.kind === "file" ? splitExt(item.newName) : { base: item.newName, ext: "" };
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
    const submit = async () => {
      if (confirm.disabled) return;
      confirm.disabled = true;
      confirm.textContent = "Renaming...";
      try {
        const selected = this.plan.filter((_, i) => this.checkboxes[i].checked);
        const applied = await this.plugin.applyRename(selected);
        if (applied) this.close();
      } catch (error) {
        new import_obsidian.Notice(`Rename failed: ${errorMessage(error)}`);
      } finally {
        confirm.disabled = false;
        confirm.textContent = "Confirm";
      }
    };
    confirm.onclick = () => void submit();
    this.scope.register([], "Enter", () => {
      confirm.click();
      return false;
    });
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
  onload() {
    this.registerEvent(
      this.app.workspace.on("file-menu", (menu, file) => {
        if (!(file instanceof import_obsidian.TFolder)) return;
        menu.addSeparator();
        menu.addItem(
          (item) => item.setTitle("Renumber Markdown Files").setIcon("list-ordered").onClick(() => this.renumberFiles(file))
        );
        menu.addItem(
          (item) => item.setTitle("Remove File Numbering").setIcon("list-x").onClick(() => this.removeFileNumbering(file))
        );
        menu.addItem(
          (item) => item.setTitle("Renumber Subfolders").setIcon("folder-tree").onClick(() => this.renumberFolders(file))
        );
        menu.addItem(
          (item) => item.setTitle("Remove Folder Numbering").setIcon("folder-x").onClick(() => this.removeFolderNumbering(file))
        );
        if (this.lastHistory.length > 0) {
          menu.addItem(
            (item) => item.setTitle("Undo Last Operation").setIcon("undo-2").onClick(async () => {
              try {
                await this.undoRename();
              } catch (error) {
                new import_obsidian.Notice(`Undo failed: ${errorMessage(error)}`);
              }
            })
          );
        }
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
          await this.renumberFiles(folder);
        } catch (error) {
          new import_obsidian.Notice(`Renumber failed: ${errorMessage(error)}`);
        }
      }
    });
    this.addCommand({
      id: "indexflow-remove-numbering-folder-of-active-file",
      name: "Remove File Numbering",
      callback: async () => {
        const folder = this.getActiveFileFolderOrNotice();
        if (!folder) return;
        try {
          await this.removeFileNumbering(folder);
        } catch (error) {
          new import_obsidian.Notice(`Remove failed: ${errorMessage(error)}`);
        }
      }
    });
    this.addCommand({
      id: "indexflow-renumber-subfolders-of-active-file",
      name: "Renumber Subfolders",
      callback: async () => {
        const folder = this.getActiveFileFolderOrNotice();
        if (!folder) return;
        try {
          await this.renumberFolders(folder);
        } catch (error) {
          new import_obsidian.Notice(`Renumber folders failed: ${errorMessage(error)}`);
        }
      }
    });
    this.addCommand({
      id: "indexflow-remove-numbering-subfolders-of-active-file",
      name: "Remove Folder Numbering",
      callback: async () => {
        const folder = this.getActiveFileFolderOrNotice();
        if (!folder) return;
        try {
          await this.removeFolderNumbering(folder);
        } catch (error) {
          new import_obsidian.Notice(`Remove folder numbering failed: ${errorMessage(error)}`);
        }
      }
    });
    this.addCommand({
      id: "indexflow-undo-last-rename-remove",
      name: "Undo Last Operation",
      callback: async () => {
        try {
          await this.undoRename();
        } catch (error) {
          new import_obsidian.Notice(`Undo failed: ${errorMessage(error)}`);
        }
      }
    });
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
  renumberFiles(folder) {
    const files = folder.children.filter((f) => f instanceof import_obsidian.TFile && f.extension === "md");
    if (files.length === 0) {
      new import_obsidian.Notice("No Markdown files found.");
      return;
    }
    this.openRenumberPlan(
      files,
      folder,
      "file",
      "files",
      "Renumber Files Confirmation"
    );
  }
  removeFileNumbering(folder) {
    const files = folder.children.filter((f) => f instanceof import_obsidian.TFile && f.extension === "md");
    if (files.length === 0) {
      new import_obsidian.Notice("No Markdown files found.");
      return;
    }
    this.openRemovePlan(
      files,
      folder,
      "file",
      "file",
      "Remove File Numbering Confirmation"
    );
  }
  renumberFolders(folder) {
    const folders = folder.children.filter((child) => child instanceof import_obsidian.TFolder);
    if (folders.length === 0) {
      new import_obsidian.Notice("No subfolders found.");
      return;
    }
    this.openRenumberPlan(
      folders,
      folder,
      "folder",
      "folders",
      "Renumber Folders Confirmation"
    );
  }
  removeFolderNumbering(folder) {
    const folders = folder.children.filter((child) => child instanceof import_obsidian.TFolder);
    if (folders.length === 0) {
      new import_obsidian.Notice("No subfolders found.");
      return;
    }
    this.openRemovePlan(
      folders,
      folder,
      "folder",
      "folder",
      "Remove Folder Numbering Confirmation"
    );
  }
  openRenumberPlan(items, parentFolder, kind, itemLabel, title) {
    items.sort((a, b) => naturalSort(a.name, b.name));
    const width = Math.max(2, String(items.length).length);
    const planned = /* @__PURE__ */ new Set();
    const existing = new Set(parentFolder.children.map((child) => child.path));
    const plan = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const base = stripLeadingIndex(
        kind === "file" ? item.basename : item.name
      );
      const extension = kind === "file" ? ".md" : "";
      const newName = `${String(i + 1).padStart(width, "0")}. ${base}${extension}`;
      const newPath = joinPath(parentFolder.path, newName);
      if (existing.has(newPath) && newPath !== item.path || planned.has(newPath)) {
        new import_obsidian.Notice(`Collision detected while renumbering ${itemLabel}: ${newName}`);
        return;
      }
      planned.add(newPath);
      if (item.path !== newPath) {
        plan.push({
          mode: "renumber",
          kind,
          oldPath: item.path,
          newPath,
          oldName: item.name,
          newName,
          highlightPrefixNew: renumberPrefix(newName) || void 0
        });
      }
    }
    if (plan.length === 0) {
      new import_obsidian.Notice(`All ${itemLabel} are already correctly numbered.`);
      return;
    }
    new RenameModal(this.app, this, plan, title).open();
  }
  openRemovePlan(items, parentFolder, kind, itemLabel, title) {
    const existingNames = new Set(parentFolder.children.map((child) => child.name));
    const preserveExtension = kind === "file";
    const plan = [];
    for (const item of items) {
      existingNames.delete(item.name);
      const oldName = item.name;
      const prefixOld = extractLeadingIndex(oldName);
      const sourceBase = kind === "file" ? item.basename : item.name;
      const strippedBase = stripLeadingIndex(sourceBase);
      const desiredName = kind === "file" ? `${strippedBase}.md` : strippedBase;
      const finalName = smartUniqueName(
        desiredName,
        existingNames,
        preserveExtension
      );
      existingNames.add(finalName);
      const newPath = joinPath(parentFolder.path, finalName);
      if (item.path !== newPath) {
        plan.push({
          mode: "remove",
          kind,
          oldPath: item.path,
          newPath,
          oldName,
          newName: finalName,
          highlightPrefixOld: prefixOld || void 0,
          highlightSuffixDigitsNew: getAddedSuffixNumber(desiredName, finalName, preserveExtension) || void 0
        });
      }
    }
    if (plan.length === 0) {
      new import_obsidian.Notice(`No ${itemLabel} numbering found to remove.`);
      return;
    }
    new RenameModal(this.app, this, plan, title).open();
  }
  /* =========================
  	   Apply Rename (Two-phase for safety)
  ========================= */
  async applyRename(plan) {
    if (plan.length === 0) {
      new import_obsidian.Notice("No items selected.");
      return false;
    }
    const history = plan.map(({ oldPath, newPath }) => ({ oldPath, newPath }));
    await this.executeRenameTransaction(history);
    this.lastHistory = history;
    new import_obsidian.Notice(`Renamed ${history.length} item(s).`);
    return true;
  }
  async undoRename() {
    if (this.lastHistory.length === 0) {
      new import_obsidian.Notice("Nothing to undo.");
      return false;
    }
    const history = [...this.lastHistory];
    const undoOperations = [...history].reverse().map(({ oldPath, newPath }) => ({ oldPath: newPath, newPath: oldPath }));
    await this.executeRenameTransaction(undoOperations);
    this.lastHistory = [];
    new import_obsidian.Notice(`Undo completed for ${history.length} file(s).`);
    return true;
  }
  async executeRenameTransaction(operations) {
    const normalizedOperations = operations.map(({ oldPath, newPath }) => ({
      oldPath: (0, import_obsidian.normalizePath)(oldPath),
      newPath: (0, import_obsidian.normalizePath)(newPath)
    }));
    const sourcePaths = /* @__PURE__ */ new Set();
    const targetPaths = /* @__PURE__ */ new Set();
    for (const operation of normalizedOperations) {
      if (sourcePaths.has(operation.oldPath)) {
        throw new Error(`Duplicate source path: ${operation.oldPath}`);
      }
      if (targetPaths.has(operation.newPath)) {
        throw new Error(`Duplicate target path: ${operation.newPath}`);
      }
      sourcePaths.add(operation.oldPath);
      targetPaths.add(operation.newPath);
    }
    const stamp = Date.now();
    const reservedPaths = /* @__PURE__ */ new Set([...sourcePaths, ...targetPaths]);
    const transaction = [];
    for (let i = 0; i < normalizedOperations.length; i++) {
      const operation = normalizedOperations[i];
      const file = this.app.vault.getAbstractFileByPath(operation.oldPath);
      if (!(file instanceof import_obsidian.TFile) && !(file instanceof import_obsidian.TFolder)) {
        throw new Error(`Source item no longer exists: ${operation.oldPath}`);
      }
      if (!file.parent) {
        throw new Error(`The vault root cannot be renamed: ${operation.oldPath}`);
      }
      const target = this.app.vault.getAbstractFileByPath(operation.newPath);
      if (target && !sourcePaths.has(operation.newPath)) {
        throw new Error(`Target is already occupied: ${operation.newPath}`);
      }
      let attempt = 0;
      let tempPath = "";
      do {
        const suffix = attempt === 0 ? "" : `_${attempt}`;
        const tempName = `__tmp_indexflow_${stamp}_${i}${suffix}__${file.name}`;
        tempPath = joinPath(file.parent.path, tempName);
        attempt++;
      } while (reservedPaths.has(tempPath) || this.app.vault.getAbstractFileByPath(tempPath));
      reservedPaths.add(tempPath);
      transaction.push({ ...operation, file, tempPath });
    }
    try {
      for (const item of transaction) {
        await this.app.fileManager.renameFile(item.file, item.tempPath);
      }
      for (const item of transaction) {
        await this.app.fileManager.renameFile(item.file, item.newPath);
      }
    } catch (error) {
      const rollbackErrors = await this.rollbackTransaction(transaction);
      const rollbackStatus = rollbackErrors.length === 0 ? "All changes were rolled back." : `Rollback incomplete: ${rollbackErrors.join("; ")}`;
      throw new Error(`${errorMessage(error)} ${rollbackStatus}`);
    }
  }
  async rollbackTransaction(transaction) {
    const errors = [];
    for (const item of transaction) {
      if (item.file.path !== item.newPath) continue;
      try {
        await this.app.fileManager.renameFile(item.file, item.tempPath);
      } catch (error) {
        errors.push(`${item.file.path}: ${errorMessage(error)}`);
      }
    }
    for (const item of [...transaction].reverse()) {
      if (item.file.path === item.oldPath) continue;
      if (item.file.path !== item.tempPath) {
        errors.push(`${item.oldPath}: file is at unexpected path ${item.file.path}`);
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
};
//# sourceMappingURL=main.js.map
