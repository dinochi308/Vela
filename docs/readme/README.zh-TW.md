<h1 align="center">
  <img src="../../build/icon.png" alt="Vela" width="64" valign="middle" /> Vela
</h1>

<p align="center">
  <a href="https://github.com/dinochi308/Vela/releases"><img src="https://img.shields.io/badge/version-2.2.0-blue" alt="版本 2.2.0" /></a>
  <img src="https://img.shields.io/badge/license-MIT-green" alt="授權：MIT" />
  <img src="https://img.shields.io/badge/platform-Windows-lightgrey" alt="平台：Windows" />
  <img src="https://img.shields.io/badge/Tauri-2-24C8DB?logo=tauri&logoColor=white" alt="Tauri 2" />
  <img src="https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black" alt="React 18" />
</p>

<p align="center">
  <sub><a href="../../README.md">English</a> · 繁體中文</sub>
</p>

<h2 align="center">專注閱讀的 Markdown 與 GFM 表格檢視器</h2>

<p align="center">
  Vela 是一款專注閱讀的 Markdown 與 GFM 表格檢視器，提供 Windows x64 桌面版與瀏覽器版。2.0.0 改以 Tauri 2（Rust）搭配系統 WebView 打造，安裝檔約 3.5 MB，比 1.0.0 縮小約 97%，啟動更快、記憶體佔用更低。文件可在 Preview、Split、Raw 三種檢視間切換，編輯表格、搜尋與取代都不必離開閱讀節奏。
</p>

<p align="center">
  <img src="../screenshots/00-hero.png" alt="Vela 主視窗，預設 Studio 風格，以 Split 檢視顯示 Markdown 文件，左側為目錄側欄" width="960" />
</p>

## 亮點

- **輕量 2.0 核心** — 改用 Tauri 2（Rust）與系統 WebView，安裝檔約 3.5 MB，比 1.0.0 縮小約 97%，啟動更快、記憶體佔用更低。
- **好讀的版面，好編的表格** — Preview、Split、Raw 三種檢視，Preview 點擊即可就地編輯，表格右鍵就能增刪列與欄，並逐列逐欄編輯。
- **為長文件而生** — 目錄側欄列出 h1–h3 並跟隨捲動，Ctrl+F 搜尋與文件內取代（跳過 YAML frontmatter），Ctrl+K 快速跳轉。

## 截圖

| 截圖 | |
| --- | --- |
| ![淺色風格的 Preview 檢視，呈現標題、清單與程式碼區塊](../screenshots/01-preview-light.png) | ![深色風格下的 GFM 表格，上方顯示列與欄的編輯提示](../screenshots/02-table-dark.png) |
| ![Split 檢視，左側為 Markdown 原始內容，右側為即時預覽](../screenshots/03-split.png) | ![設定面板顯示外觀風格，預設為 Studio](../screenshots/04-settings-themes.png) |
| ![Ctrl+K 快速尋找面板，正在搜尋目前文件](../screenshots/05-find.png) | ![Terminal 風格在深色背景下的 CRT 效果](../screenshots/06-terminal-dark.png) |
| ![Terminal 風格在淺色背景下的呈現](../screenshots/07-terminal-light.png) | ![目錄側欄列出文件的 h1–h3 標題，寬度可拖曳調整](../screenshots/08-outline-sidebar.png) |

<p align="center">
  <img src="../screenshots/theme-ripple.gif" alt="深色與淺色模式切換時的圓形漣漪轉場" width="720" />
  <br />
  <sub>風格漣漪：深色／淺色模式切換時的圓形漣漪轉場。</sub>
</p>

## 功能特色

- **乾淨的分頁工作區** — 無干擾的横向分頁列，提供 `Preview`、`Split`（可拖曳分隔線＋等比例同步捲動）與 `Raw`（行號原始碼編輯器）三種檢視。
- **分頁雙擊就地改名** — 在分頁名稱上雙擊即可原地編輯顯示名稱：`Enter` 套用、`Esc` 取消並還原原本的檔名，點擊分頁以外的地方也會套用。顯示名稱最長 120 字元，換行與控制字元會自動清理，輸入法（IME）組字（如中文輸入）也安全處理。改名只影響分頁顯示：檔案路徑、文件內容與未儲存狀態都不受影響，儲存時仍寫入實際檔案。輸入空白（或重新輸入原始檔名）會讓分頁恢復成檔案本身的名稱；分頁提示（tooltip）會同時顯示自訂名稱與實際檔案路徑。
- **Preview 點擊就地編輯** — 在 `Preview` 單擊任一已渲染區塊（標題、段落、清單、引用、程式碼區塊或表格）即可原地編輯：`Done` 套用變更，`Esc` 取消並還原原文。已加防護：連結、按鈕、可排序表頭、核取方塊、圖片、修飾鍵／右鍵與選取文字都不會觸發編輯器，輸入法（IME）組字（如中文輸入）也安全處理。待辦清單核取方塊可直接在 `Preview` 中點擊勾選。
- **GFM 表格強化** — 欄位對齊（左／中／右）、斑馬紋、滑鼠停留高亮、表格數字字型、點擊排序欄位、`Copy CSV` 匯出，以及 `Wrap` 自動換行開關。
- **深色／淺色模式＋五種風格預設** — 一鍵切換深色／淺色，切換時帶有圓形漣漪過場動畫；另有五種介面風格：`Studio`（預設；靜謐石墨 · 高對比）、`Paper`（暖紙書房 · 三線表）、`Mono`（純粹黑白 · 無彩色）、`Terminal`（經典黑綠 · 等寬代碼）、`Christmas`（節慶紅綠 · 聖誕主題）。
- **雙語介面** — 在設定中切換 `繁體中文` 與 `English`。
- **桌面版與瀏覽器版皆可使用**
  - 在任何位置拖放 `.md` 檔，或按 `Ctrl+O` 開啟。
  - 桌面版可直接覆寫儲存（`Ctrl+S`），支援的瀏覽器則透過 File System Access API。
  - 另存新檔（`Ctrl+Shift+S`）— 把目前分頁存成另一份 `.md` 檔：桌面版（Tauri）走原生儲存對話框，支援的瀏覽器走 File System Access API（不支援時自動退回一般下載）。分頁會改指向存出的副本，之後的 `Ctrl+S` 會覆寫該副本，來源檔案保持不動。
  - 文件內搜尋並高亮跳轉（`Ctrl+F`）、快速跳到分頁／標題（`Ctrl+K`），以及 `Ctrl + 滑鼠滾輪`／`Ctrl + 0` 縮放字型。

## 技術棧

| 層級 | 技術 |
| --- | --- |
| UI | React 18 · TypeScript 5 · Tailwind CSS 3 |
| Markdown | react-markdown 9 · remark-gfm 4 · rehype-highlight 7 (highlight.js) |
| 桌面 | Tauri 2（Rust · 系統 WebView，NSIS 安裝程式，x64） |
| 建置 | Vite 6 |
| 圖示 | lucide-react |

## 開始使用

需求：**Node.js 18+**、**Rust 工具鏈**（透過 [`rustup`](https://rustup.rs) 安裝），以及 **WebView2**（Windows 11 內建）。

```bash
# 安裝相依套件
npm install

# 啟動網頁開發伺服器（http://localhost:5173）
npm run dev

# 型別檢查並建置網頁 bundle
npm run build

# 建置 Windows NSIS 安裝程式（.exe）-> src-tauri/target/release/bundle/nsis/
npx tauri build
```

應用程式在瀏覽器中開箱即用，內建四份範例文件，接上本機檔案之前就能先試用。

## 下載

從 [**v2.2.0 GitHub Release**](https://github.com/dinochi308/Vela/releases/tag/v2.2.0) 下載 `Vela_2.2.0_x64-setup.exe`。

**已知限制：**

- 安裝程式**未經程式碼簽署**。首次啟動時，Windows SmartScreen 可能顯示警告——點選**其他資訊 → 仍要執行**即可繼續。
- 目前僅支援 Windows x64（尚無 macOS / Linux 版本）。

## 自動更新清單簽章（Release 發布流程）

Vela 的程式內自動更新會在信任更新資訊或下載檔案前，強制以 **Ed25519** 驗證 `update-manifest.json` 的簽章：

- **正式版 Ed25519 公鑰（`VELA_UPDATE_PUBLIC_KEY`）：**
  ```text
  02b5fb16dd2ab1e343b15b3329ef07cf1f7af1348fe0dc7579015cdc5b835753
  ```

1. **金鑰管理與建置期注入（私鑰絕對不可提交至 Git）：**
   對應的 Ed25519 私鑰（`vela-update-ed25519.key`，PKCS#8 PEM 格式）僅存放於 repo 之外的本機保險庫或 CI Secret；執行 `npx tauri build` 建置正式版時透過 `VELA_UPDATE_PUBLIC_KEY` 環境變數將 64 字元 hex 公鑰編譯內嵌於執行檔（本機模擬測試亦可設定 `VELA_UPDATE_PUBLIC_KEY` 覆寫）。若需離線產生新金鑰組（Node.js 18+ `node:crypto`）：
   ```bash
   node -e "const c=require('crypto');const {publicKey,privateKey}=c.generateKeyPairSync('ed25519');console.log('PUBLIC_HEX=',publicKey.export({format:'der',type:'spki'}).subarray(-32).toString('hex'));console.log(privateKey.export({format:'pem',type:'pkcs8'}));"
   ```
2. **Manifest 格式（`update-manifest.json`）：**
   ```json
   {
     "version": "2.3.0",
     "notes": "更新說明...",
     "url": "https://github.com/dinochi308/Vela/releases/download/v2.3.0/vela.exe",
     "sha256": "<64 字元小寫 SHA-256>",
     "pubDate": "2026-12-15T12:00:00Z",
     "signature": "<128 字元 hex Ed25519 簽章>"
   }
   ```
3. **Canonical 簽章內容與簽署指令：**
   簽章涵蓋 `version`、`url`、`sha256`、`pubDate` 與 `notes`（任一欄位遭竄改即驗簽失敗）：
   ```text
   vela-update-manifest-v1
   version="<version>"
   url="<url>"
   sha256="<lowercase-sha256>"
   pubDate="<pubDate 或空字串>"
   notes="<JSON 跳脫後的 notes>"
   ```
   簽署範例（Node.js 18+，`vela-update-ed25519.key` 務必保存在 repo 之外）：
   ```bash
   node -e "const fs=require('fs'),c=require('crypto');const m=JSON.parse(fs.readFileSync('update-manifest.json','utf8'));const payload=['vela-update-manifest-v1','version='+JSON.stringify(m.version.trim()),'url='+JSON.stringify(m.url.trim()),'sha256='+JSON.stringify(m.sha256.trim().toLowerCase()),'pubDate='+JSON.stringify((m.pubDate||'').trim()),'notes='+JSON.stringify(m.notes||'')].join('\n');m.signature=c.sign(null,Buffer.from(payload,'utf8'),fs.readFileSync('/path/to/vela-update-ed25519.key','utf8')).toString('hex');fs.writeFileSync('update-manifest.json',JSON.stringify(m,null,2)+'\n');"
   ```
   發版時將已簽章的 `update-manifest.json` 與對應 `vela.exe`（或 `.zip`）一併上傳至 GitHub Releases；若缺少簽章、格式錯誤或內容遭竄改，Vela 將直接拒絕更新並顯示雙語錯誤訊息。

## 鍵盤快速鍵

| 快速鍵 | 功能 |
| --- | --- |
| `Ctrl+O` | 開啟本機 `.md` 檔 |
| `Ctrl+S` | 儲存目前檔案（直接覆寫） |
| `Ctrl+Shift+S` | 另存新檔：將目前檔案存成另一份 `.md` 檔 |
| `Ctrl+F` | 文件內搜尋（高亮並跳轉） |
| `Ctrl+K` | 快速尋找：開啟檔案與標題 |
| `Ctrl+=` / `Ctrl+-` | 放大／縮小字型 |
| `Ctrl+0` | 重設字型大小 |
| `Ctrl + 滑鼠滾輪` | 縮放字型大小 |

## 授權

[MIT](../../LICENSE) © 2026 Vela
