# Index Flow

Renumber Markdown files and subfolders in Obsidian as `01`–`99`, reorder them by drag and drop, or remove their numbering. You see every change before it happens, and you can undo it.

```
Intro.md          →  01 Intro.md
Setup.md          →  02 Setup.md
Troubleshoot.md   →  03 Troubleshoot.md
```

---

## Features

### Renumber Markdown files

- Numbers the `.md` files directly inside a folder: `01 `, `02 `, `03 ` …
- Every Markdown file in the folder is numbered — no exceptions.
- Suggests the existing order: numbered files stay in index order, unnumbered files are added at the end in natural order.
- Closes gaps: `01, 03, 07` becomes `01, 02, 03`.
- Converts the dotted format from Index Flow 2.x: `01. Intro.md` → `01 Intro.md`.
- Other files (images, PDFs, …) and subfolders are never touched.

### Renumber subfolders

- Numbers the folders directly inside a folder. Nested folders are left alone.
- Every subfolder is numbered — no exceptions.
- Folder numbering is independent from file numbering.

### Reorder by drag and drop

The renumber preview lists every item next to a fixed number column. Drag an item to another position — the numbers stay in place and the item takes the number of its new position. Names update as you drag.

```
 01  ⠿  Intro.md          01  ⠿  Intro.md
 02  ⠿  Setup.md     →    02  ⠿  Troubleshoot.md
 03  ⠿  Troubleshoot.md   03  ⠿  Setup.md
```

- **Alt+↑ / Alt+↓** moves the focused item with the keyboard.
- **Reset order** goes back to the suggested order.
- The preview also opens when a folder is already numbered, so you can reorder it at any time.

### Remove numbering

- Removes the leading index from every file or every subfolder in the folder: `01 Intro.md` → `Intro.md`.
- Recognises both `01 ` and the older `01. ` format.
- If the bare name is already taken, a suffix is added: `Note.md`, `Note 1.md`, `Note 2.md`.

### Undo last operation

- Reverts the last batch in one step (until Obsidian is restarted).

---

## Numbering rules

| Rule | Detail |
|---|---|
| Format | Two digits and a space: `01 Name` |
| Range | `01` to `99`. A folder with more than 99 Markdown files (or more than 99 subfolders) cannot be renumbered: Index Flow shows an error and changes nothing. Move some items into subfolders first. |
| Recognised as an index | `01 `–`99 ` (two digits and a space) and the legacy `1. `–`999. ` (digits, a dot and a space) |
| Not an index | Dates and other leading numbers, such as `2024-01-15 Daily`, `1984 - Orwell`, `7 Habits`, `100 Days`, `3D Printing` |

> **Titles that start with two digits and a space** — for example `10 Tips for Writing.md` — look exactly like an Index Flow number, so Index Flow treats `10 ` as an index. The preview shows this before anything happens: cancel, rename the note, and run the action again.

---

## Safety

- **Preview first.** Every operation opens a list of the planned renames. Nothing changes until you select **Rename**; **Cancel** leaves everything as it is.
- **All or nothing.** Names are checked before the first rename. Items are renamed in two phases (to a temporary name, then to the final name), so items can swap numbers safely. If anything fails, every item is moved back.
- **Collision checks ignore case**, matching how Windows and macOS treat file names.
- **Links stay intact.** Renames use Obsidian's file manager, which updates links to the renamed notes.
- **Private.** No network requests, no analytics, no access outside your vault, and note contents are never modified.

---

## Usage

Right-click a folder in the file explorer and choose:

- **Renumber Markdown files**
- **Remove file numbering**
- **Renumber subfolders**
- **Remove folder numbering**
- **Undo last operation** (shown after a rename)

The same actions are available in the command palette. There they apply to the folder that contains the active note.

---

## Installation

### Community plugins

1. Open **Settings → Community plugins** and turn off restricted mode.
2. Select **Browse**, search for **Index Flow**, then install and enable it.

### Manual

1. Download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/phongviez/obsidian-index-flow/releases/latest).
2. Copy them into `<your vault>/.obsidian/plugins/index-flow/`.
3. Reload Obsidian and enable **Index Flow** under **Settings → Community plugins**.

---

## Upgrading from 2.x

Index Flow 3.0 numbers items as `01 Name` instead of `01. Name` and no longer goes beyond `99`.

- Your existing files keep their names until you run an action.
- **Renumber** converts `01. Name` to `01 Name`.
- **Remove numbering** removes both formats.
- Leading numbers that are not followed by a dot or a space (for example `02 - Name` or `02) Name`) are no longer treated as an index.

---

## Development

Requires Node.js 22.18 or later.

```bash
npm ci            # install dependencies
npm run dev       # rebuild main.js on every change
npm run build     # type-check and build for release
npm test          # run unit tests
npm run check     # type-check and run unit tests
```

To try the plugin, link the repository into a test vault so that Obsidian loads the freshly built `main.js`:

```powershell
# Windows (PowerShell)
New-Item -ItemType Junction -Path "<vault>\.obsidian\plugins\index-flow" -Target "<path to this repository>"
```

```bash
# macOS / Linux
ln -s "<path to this repository>" "<vault>/.obsidian/plugins/index-flow"
```

After each build, disable and re-enable the plugin, or run **Reload app without saving** from the command palette.

### Project layout

| Path | Purpose |
|---|---|
| `src/main.ts` | Plugin entry: menus, commands, rename transaction, undo |
| `src/modal.ts` | Preview dialogs: sortable renumber list and remove list |
| `src/errors.ts` | Error message helper |
| `src/naming.ts` | Pure naming rules (no Obsidian API), covered by unit tests |
| `tests/` | Unit tests for `src/naming.ts` |

### Releasing

1. `npm version 3.2.0` (or `minor` / `major`) updates `package.json`, `manifest.json` and `versions.json`, commits, and creates the tag.
2. `git push --follow-tags`
3. GitHub Actions builds the plugin and creates a draft release titled **Index Flow 3.2** with `main.js`, `manifest.json` and `styles.css`. Add notes from `CHANGELOG.md` and **publish it right away**: Obsidian already sees the new version in `manifest.json` on `main`, and updates fail until the release is published.

Versions are shown as `3.1`, `3.2` … Obsidian and npm require three numbers, so the files use `3.1.0`, `3.2.0` …

---

## License

[MIT](LICENSE)
