<h1 align="center">
  <img src="build/icon.png" alt="Vela" width="64" valign="middle" /> Vela
</h1>

<p align="center">
  <a href="https://github.com/dinochi308/Vela/releases"><img src="https://img.shields.io/badge/version-2.0.0-blue" alt="Version 2.0.0" /></a>
  <img src="https://img.shields.io/badge/license-MIT-green" alt="License: MIT" />
  <img src="https://img.shields.io/badge/platform-Windows-lightgrey" alt="Platform: Windows" />
  <img src="https://img.shields.io/badge/Electron-45-47848F?logo=electron&logoColor=white" alt="Electron 45" />
  <img src="https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black" alt="React 18" />
</p>

<p align="center">
  <sub>English · <a href="docs/readme/README.zh-TW.md">繁體中文</a></sub>
</p>

<h2 align="center">A focused Markdown &amp; GFM table viewer.</h2>

<p align="center">
  A lightweight, focused <strong>Markdown (<code>.md</code>) &amp; GFM Table Viewer</strong> built with <strong>React, TypeScript, Tailwind CSS, and Electron</strong>. Open <code>.md</code> files by drag &amp; drop or file association, read them in a clean tabbed workspace, and work with GFM tables through sorting, CSV copy, and column alignment. Five interface style presets with dark / light mode keep long reading sessions with documents, specs, and notes comfortable — on the desktop or directly in the browser.
</p>

<p align="center">
  <img src="docs/screenshots/01-preview-light.png" alt="Vela preview mode with sample document" width="960" />
</p>

## Screenshots

| Preview (Light) | GFM Tables (Dark) |
| --- | --- |
| ![Preview mode, light theme](docs/screenshots/01-preview-light.png) | ![Styled GFM tables, dark theme](docs/screenshots/02-table-dark.png) |

| Split Mode | Settings & Style Presets | Quick Find (Ctrl+K) |
| --- | --- | --- |
| ![Split mode with live preview and raw source](docs/screenshots/03-split.png) | ![Settings popover with the five style presets](docs/screenshots/04-settings-themes.png) | ![Quick find palette](docs/screenshots/05-find.png) |

## Features

- **Clean Tabbed Workspace** — distraction-free horizontal tab bar with `Preview`, `Split` (draggable divider + proportional sync scroll), and `Raw` (line-numbered editor) views.
- **Double-Click Tab Naming** — double-click a tab's name to edit its display name in place: `Enter` applies it, `Esc` cancels and restores the original title, and clicking elsewhere applies it too. Display names accept up to 120 characters; line breaks and control characters are cleaned up automatically, and IME composition (e.g. Chinese input) is handled safely. Naming is cosmetic: the file path, document content, and unsaved-changes state stay untouched, and saving keeps writing to the real file. A blank input (or re-typing the original filename) puts the tab back on the file's actual name, and the tab tooltip always pairs the custom name with the real file path.
- **Click-to-Edit in Preview** — single-click any rendered block (heading, paragraph, list, quote, code block, or table) in `Preview` to edit it in place: `Done` applies the change, `Esc` cancels and restores the original. Guarded so links, buttons, sortable table headers, checkboxes, images, modifier/right-clicks, and active text selection never trigger the editor, and IME composition (e.g. Chinese input) is handled safely. Task list checkboxes can be toggled directly in `Preview`.
- **Enhanced GFM Tables** — column alignment (left/center/right), zebra striping, hover highlights, tabular numerals, click-to-sort columns, `Copy CSV` export, and a `Wrap` toggle.
- **Dark / Light Mode + Five Style Presets** — one-click Dark/Light toggle with a smooth circular-ripple transition, plus five interface styles: `Swiss` (crisp grid · ice cyan), `Studio` (calm graphite · high contrast), `Paper` (warm paper · booktabs tables), `Mono` (pure monochrome · zero chroma), and `Terminal` (classic CRT green · monospace code).
- **Bilingual UI** — switch between `繁體中文` and `English` in Settings.
- **Desktop & Browser Ready**
  - Drag & drop `.md` files anywhere, or open via `Ctrl+O`.
  - Direct overwrite save (`Ctrl+S`) in Electron, or via the File System Access API in supporting browsers.
  - Save As (`Ctrl+Shift+S`) — save the current tab to a fresh `.md` file through a native save dialog in Electron, or the File System Access API in supporting browsers (falls back to a regular download elsewhere). The tab re-targets the saved copy, so subsequent `Ctrl+S` overwrites that copy while the source file stays untouched.
  - In-document search with highlight & jump (`Ctrl+F`), quick tab/heading jump (`Ctrl+K`), and `Ctrl + Mouse Wheel` / `Ctrl + 0` font zoom.

## Tech Stack

| Layer | Technology |
| --- | --- |
| UI | React 18 · TypeScript 5 · Tailwind CSS 3 |
| Markdown | react-markdown 9 · remark-gfm 4 · rehype-highlight 7 (highlight.js) |
| Desktop | Electron 45 · electron-builder (NSIS, x64) |
| Build | Vite 6 |
| Icons | lucide-react |

## Getting Started

Requirements: **Node.js 18+**

```bash
# Install dependencies
npm install

# Start web dev server (http://localhost:5173)
npm run dev

# Type-check & build web bundle
npm run build

# Build Windows NSIS installer (.exe) -> release/
npm run electron:build
```

The app runs in the browser out of the box with four built-in sample documents, so you can try it before wiring up local files.

## Download

Grab `Vela_2.0.0_x64-setup.exe` from the [**v2.0.0 GitHub Release**](https://github.com/dinochi308/Vela/releases/tag/v2.0.0).

**Known limitations:**

- The installer is **not code-signed**. On first launch, Windows SmartScreen may show a warning — click **More info → Run anyway** to proceed.
- Windows x64 only at this time (no macOS / Linux builds).

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl+O` | Open local `.md` file |
| `Ctrl+S` | Save current file (direct overwrite) |
| `Ctrl+Shift+S` | Save As: save current file to a fresh `.md` file |
| `Ctrl+F` | Find in document (highlight & jump) |
| `Ctrl+K` | Quick find: open files & headings |
| `Ctrl+=` / `Ctrl+-` | Increase / decrease font size |
| `Ctrl+0` | Reset font size |
| `Ctrl + Mouse Wheel` | Zoom font size |

## License

[MIT](LICENSE) © 2026 Vela
