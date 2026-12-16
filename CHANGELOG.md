# Changelog

## 3.1

### New

- **Reorder by drag and drop.** The renumber preview shows every item next to a fixed number column. Drag an item to a new position and it takes that number; names update as you drag. Works for both files and subfolders.
- **Keyboard reordering** with Alt+↑ and Alt+↓ on the focused item.
- **Reset order** button to return to the suggested order.
- The renumber preview now also opens for folders that are already numbered, so they can be reordered.

### Changed

- **No more checkboxes.** Renumbering numbers every Markdown file (or every subfolder) in the folder, and removing numbering applies to every numbered item. To keep everything as it is, select **Cancel**.
- Unchanged items are shown dimmed in the renumber preview.
- A name collision with an item outside the batch is shown inside the preview; changing the order can resolve it.
- Release titles use the short version, such as **Index Flow 3.1**.

## 3.0.0

### Breaking changes

- New numbering format: `01 Name` instead of `01. Name`.
- Numbering is always two digits and stops at `99`. Renumbering a folder with more than 99 Markdown files (or more than 99 subfolders) now shows a clear error and changes nothing, instead of switching every name to three digits.
- Only Index Flow's own formats are recognised as an index: `01 ` and the legacy `01. `. Prefixes such as `02 - ` or `02) ` are left alone.

### Improvements

- Renumbering converts names in the 2.x format (`01. Name` → `01 Name`).
- Dates and titles that start with a number (`2024-01-15 Daily`, `1984 - Orwell`, `100 Days`, `3D Printing`) are no longer mistaken for an index.
- Numbered items keep their order by index; new, unnumbered items are added at the end.
- Name collisions are checked without regard to case, matching Windows and macOS.
- The preview shows removed prefixes in a separate colour, lets you click anywhere on a row to toggle it, and shows how many items will be renamed.
- Commands in the command palette only appear when they can run, and they also work for notes at the vault root.
- Clearer error messages, for example when a target name is taken by an item you unchecked.
- Only one rename can run at a time.

### Fixes

- Renumbering no longer reports a false collision when an item takes a name that another item in the same batch is giving up (for example `02 X.md` and `X.md`).
- Pressing Enter while a button has focus now activates that button instead of always confirming.
- The undo message no longer says "file(s)" when folders were renamed.

### Development

- Source split into `src/main.ts`, `src/modal.ts` and `src/naming.ts`.
- Added TypeScript type checking, unit tests, a watch mode (`npm run dev`) and `versions.json`.
- `main.js` is no longer committed; GitHub Actions builds it and attaches it to each release.

## 2.2.2

- Renumber and remove numbering for subfolders.
- Rollback when a rename fails part-way.

## 1.0.0

- First release: renumber and remove numbering for Markdown files, with preview and undo.
