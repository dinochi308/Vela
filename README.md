<h1 align="center">
  <img src="build/icon.png" alt="Vela" width="64" valign="middle" /> Vela
</h1>

<p align="center">
  <a href="https://github.com/dinochi308/Vela/releases"><img src="https://img.shields.io/badge/version-2.2.0-blue" alt="Version 2.2.0" /></a>
  <img src="https://img.shields.io/badge/license-MIT-green" alt="License: MIT" />
  <img src="https://img.shields.io/badge/platform-Windows-lightgrey" alt="Platform: Windows" />
  <img src="https://img.shields.io/badge/Tauri-2-24C8DB?logo=tauri&logoColor=white" alt="Tauri 2" />
  <img src="https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black" alt="React 18" />
</p>

<p align="center">
  <sub>English · <a href="docs/readme/README.zh-TW.md">繁體中文</a></sub>
</p>

<h2 align="center">A distraction-free Markdown and GFM table viewer for Windows.</h2>

<p align="center">
  Vela is a focus-oriented viewer for Markdown documents and GFM tables, available as a Windows x64 desktop app and a browser version. Version 2.0.0 is rebuilt on Tauri 2 with Rust and the system WebView: the installer is about 3.5 MB, roughly 97% smaller than 1.0.0, with faster startup and lower memory use. Documents open in Preview, Split, or Raw view, and you can edit tables, search, and replace without leaving the reader's flow.
</p>

<p align="center">
  <img src="docs/screenshots/00-hero.png" alt="Main Vela window in the default Studio style, showing a Markdown document in Split view with the outline sidebar open" width="960" />
</p>

## Highlights

- **Lightweight 2.0 core** — Rebuilt on Tauri 2 (Rust) with the system WebView; the installer is about 3.5 MB, roughly 97% smaller than 1.0.0, with faster startup and lower memory use.
- **Readable pages, editable tables** — Preview, Split, and Raw views with click-to-edit in Preview, and right-click tools to add or remove table rows and columns and edit them cell by cell.
- **Built for long documents** — An outline sidebar for h1–h3 that follows scrolling, Ctrl+F search with in-document replace (skipping YAML frontmatter), and Ctrl+K quick jump.

## Screenshots

| Screenshots | |
| --- | --- |
| ![Preview view in a light style, rendering headings, lists, and code blocks](docs/screenshots/01-preview-light.png) | ![A GFM table in a dark style, with the row and column editing hint shown above it](docs/screenshots/02-table-dark.png) |
| ![Split view with the Markdown source on the left and the live preview on the right](docs/screenshots/03-split.png) | ![Settings panel showing the appearance styles, with Studio as the default](docs/screenshots/04-settings-themes.png) |
| ![The Ctrl+K quick find panel searching the current document](docs/screenshots/05-find.png) | ![Terminal style with CRT effect on a dark background](docs/screenshots/06-terminal-dark.png) |
| ![Terminal style on a light background](docs/screenshots/07-terminal-light.png) | ![Outline sidebar listing h1–h3 headings next to the document, with adjustable width](docs/screenshots/08-outline-sidebar.png) |

<p align="center">
  <img src="docs/screenshots/theme-ripple.gif" alt="Circular-ripple transition when switching between dark and light mode" width="720" />
  <br />
  <sub>Theme ripple: the circular-ripple transition when switching between dark and light mode.</sub>
</p>

## Features

- **Clean Tabbed Workspace** — distraction-free horizontal tab bar with `Preview`, `Split` (draggable divider + proportional sync scroll), and `Raw` (line-numbered editor) views.
- **Double-Click Tab Naming** — double-click a tab's name to edit its display name in place: `Enter` applies it, `Esc` cancels and restores the original title, and clicking elsewhere applies it too. Display names accept up to 120 characters; line breaks and control characters are cleaned up automatically, and IME composition (e.g. Chinese input) is handled safely. Naming is cosmetic: the file path, document content, and unsaved-changes state stay untouched, and saving keeps writing to the real file. A blank input (or re-typing the original filename) puts the tab back on the file's actual name, and the tab tooltip always pairs the custom name with the real file path.
- **Click-to-Edit in Preview** — single-click any rendered block (heading, paragraph, list, quote, code block, or table) in `Preview` to edit it in place: `Done` applies the change, `Esc` cancels and restores the original. Guarded so links, buttons, sortable table headers, checkboxes, images, modifier/right-clicks, and active text selection never trigger the editor, and IME composition (e.g. Chinese input) is handled safely. Task list checkboxes can be toggled directly in `Preview`.
- **Enhanced GFM Tables** — column alignment (left/center/right), zebra striping, hover highlights, tabular numerals, click-to-sort columns, `Copy CSV` export, and a `Wrap` toggle.
- **Dark / Light Mode + Five Style Presets** — one-click Dark/Light toggle with a smooth circular-ripple transition, plus five interface styles: `Studio` (default; calm graphite · high contrast), `Paper` (warm paper · booktabs tables), `Mono` (pure monochrome · zero chroma), `Terminal` (classic CRT green · monospace code), and `Christmas` (festive red & green · holiday theme).
- **Bilingual UI** — switch between `繁體中文` and `English` in Settings.
- **Desktop & Browser Ready**
  - Drag & drop `.md` files anywhere, or open via `Ctrl+O`.
  - Direct overwrite save (`Ctrl+S`) in the desktop app, or via the File System Access API in supporting browsers.
  - Save As (`Ctrl+Shift+S`) — save the current tab to a fresh `.md` file through the native save dialog in the desktop app (Tauri), or the File System Access API in supporting browsers (falls back to a regular download elsewhere). The tab re-targets the saved copy, so subsequent `Ctrl+S` overwrites that copy while the source file stays untouched.
  - In-document search with highlight & jump (`Ctrl+F`), quick tab/heading jump (`Ctrl+K`), and `Ctrl + Mouse Wheel` / `Ctrl + 0` font zoom.

## Tech Stack

| Layer | Technology |
| --- | --- |
| UI | React 18 · TypeScript 5 · Tailwind CSS 3 |
| Markdown | react-markdown 9 · remark-gfm 4 · rehype-highlight 7 (highlight.js) |
| Desktop | Tauri 2 (Rust · system WebView, NSIS installer, x64) |
| Build | Vite 6 |
| Icons | lucide-react |

## Getting Started

Requirements: **Node.js 18+**, the **Rust toolchain** (install via [`rustup`](https://rustup.rs)), and **WebView2** (preinstalled on Windows 11).

```bash
# Install dependencies
npm install

# Start web dev server (http://localhost:5173)
npm run dev

# Type-check & build web bundle
npm run build

# Build Windows NSIS installer (.exe) -> src-tauri/target/release/bundle/nsis/
npx tauri build
```

The app runs in the browser out of the box with four built-in sample documents, so you can try it before wiring up local files.

## Download

Grab `Vela_2.2.0_x64-setup.exe` from the [**v2.2.0 GitHub Release**](https://github.com/dinochi308/Vela/releases/tag/v2.2.0).

**Known limitations:**

- The installer is **not code-signed**. On first launch, Windows SmartScreen may show a warning — click **More info → Run anyway** to proceed.
- Windows x64 only at this time (no macOS / Linux builds).

## Signed Auto-Update Manifest (Release Process)

Vela's in-app updater verifies every `update-manifest.json` using an **Ed25519** signature before trusting the update metadata or downloading any binary:

- **Official release Ed25519 public key (`VELA_UPDATE_PUBLIC_KEY`):**
  ```text
  02b5fb16dd2ab1e343b15b3329ef07cf1f7af1348fe0dc7579015cdc5b835753
  ```

1. **Key management & build-time injection (never commit the private key):**
   Keep the corresponding Ed25519 private key (`vela-update-ed25519.key`, PKCS#8 PEM) strictly outside the repository (e.g., local encrypted vault or CI secret). Embed the 64-character hex public key at build time via `VELA_UPDATE_PUBLIC_KEY` when running `npx tauri build` (or override via `VELA_UPDATE_PUBLIC_KEY` at runtime for local simulation tests). To rotate or generate a fresh keypair offline (Node.js 18+ `node:crypto`):
   ```bash
   node -e "const c=require('crypto');const {publicKey,privateKey}=c.generateKeyPairSync('ed25519');console.log('PUBLIC_HEX=',publicKey.export({format:'der',type:'spki'}).subarray(-32).toString('hex'));console.log(privateKey.export({format:'pem',type:'pkcs8'}));"
   ```
2. **Manifest format (`update-manifest.json`):**
   ```json
   {
     "version": "2.3.0",
     "notes": "Release notes...",
     "url": "https://github.com/dinochi308/Vela/releases/download/v2.3.0/vela.exe",
     "sha256": "<64-char lowercase SHA-256 of vela.exe or .zip>",
     "pubDate": "2026-12-15T12:00:00Z",
     "signature": "<128-char hex Ed25519 signature>"
   }
   ```
3. **Canonical signing payload & signing command:**
   The Ed25519 signature signs the UTF-8 canonical string binding `version`, `url`, `sha256`, `pubDate`, and `notes`:
   ```text
   vela-update-manifest-v1
   version="<version>"
   url="<url>"
   sha256="<lowercase-sha256>"
   pubDate="<pubDate-or-empty>"
   notes="<JSON-escaped notes>"
   ```
   Example signing snippet (Node.js 18+, keeping `vela-update-ed25519.key` outside git):
   ```bash
   node -e "const fs=require('fs'),c=require('crypto');const m=JSON.parse(fs.readFileSync('update-manifest.json','utf8'));const payload=['vela-update-manifest-v1','version='+JSON.stringify(m.version.trim()),'url='+JSON.stringify(m.url.trim()),'sha256='+JSON.stringify(m.sha256.trim().toLowerCase()),'pubDate='+JSON.stringify((m.pubDate||'').trim()),'notes='+JSON.stringify(m.notes||'')].join('\n');m.signature=c.sign(null,Buffer.from(payload,'utf8'),fs.readFileSync('/path/to/vela-update-ed25519.key','utf8')).toString('hex');fs.writeFileSync('update-manifest.json',JSON.stringify(m,null,2)+'\n');"
   ```
   Upload both the signed `update-manifest.json` and the release `vela.exe` (or `.zip`) to the GitHub Release. Any missing, malformed, or tampered manifest is rejected before download.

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
