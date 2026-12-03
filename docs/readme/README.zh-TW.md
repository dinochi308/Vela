<h1 align="center">
  <img src="../../build/icon.png" alt="Vela" width="64" valign="middle" /> Vela
</h1>

<p align="center">
  <a href="https://github.com/dinochi308/Vela/releases"><img src="https://img.shields.io/badge/version-2.0.0-blue" alt="版本 2.0.0" /></a>
  <img src="https://img.shields.io/badge/license-MIT-green" alt="授權：MIT" />
  <img src="https://img.shields.io/badge/platform-Windows-lightgrey" alt="平台：Windows" />
  <img src="https://img.shields.io/badge/Electron-45-47848F?logo=electron&logoColor=white" alt="Electron 45" />
  <img src="https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black" alt="React 18" />
</p>

<p align="center">
  <sub><a href="../../README.md">English</a> · 繁體中文</sub>
</p>

<h2 align="center">專注閱讀的 Markdown 與 GFM 表格檢視器。</h2>

<p align="center">
  Vela 是一款專為閱讀 Markdown 打造的檢視器，提供桌面版與瀏覽器版：把 <code>.md</code> 檔拖進來就能讀，不必在編輯器裡對著原始碼苦讀。它針對 GFM 表格提供排序、複製 CSV 與欄位對齊，並以五種介面風格與深色／淺色模式，陪伴長時間的文件、規格書與筆記閱讀。
</p>

<p align="center">
  <img src="../screenshots/01-preview-light.png" alt="Vela 預覽模式與範例文件" width="960" />
</p>

## 截圖

| 預覽模式（淺色） | GFM 表格（深色） |
| --- | --- |
| ![預覽模式，淺色主題](../screenshots/01-preview-light.png) | ![樣式化的 GFM 表格，深色主題](../screenshots/02-table-dark.png) |

| 分割模式 | 設定與風格預設 | 快速尋找（Ctrl+K） |
| --- | --- | --- |
| ![分割模式，即時預覽與原始碼](../screenshots/03-split.png) | ![設定彈出視窗與五種風格預設](../screenshots/04-settings-themes.png) | ![快速尋找面板](../screenshots/05-find.png) |

## 功能特色

- **乾淨的分頁工作區** — 無干擾的横向分頁列，提供 `Preview`、`Split`（可拖曳分隔線＋等比例同步捲動）與 `Raw`（行號原始碼編輯器）三種檢視。
- **分頁雙擊就地改名** — 在分頁名稱上雙擊即可原地編輯顯示名稱：`Enter` 套用、`Esc` 取消並還原原本的檔名，點擊分頁以外的地方也會套用。顯示名稱最長 120 字元，換行與控制字元會自動清理，輸入法（IME）組字（如中文輸入）也安全處理。改名只影響分頁顯示：檔案路徑、文件內容與未儲存狀態都不受影響，儲存時仍寫入實際檔案。輸入空白（或重新輸入原始檔名）會讓分頁恢復成檔案本身的名稱；分頁提示（tooltip）會同時顯示自訂名稱與實際檔案路徑。
- **Preview 點擊就地編輯** — 在 `Preview` 單擊任一已渲染區塊（標題、段落、清單、引用、程式碼區塊或表格）即可原地編輯：`Done` 套用變更，`Esc` 取消並還原原文。已加防護：連結、按鈕、可排序表頭、核取方塊、圖片、修飾鍵／右鍵與選取文字都不會觸發編輯器，輸入法（IME）組字（如中文輸入）也安全處理。待辦清單核取方塊可直接在 `Preview` 中點擊勾選。
- **GFM 表格強化** — 欄位對齊（左／中／右）、斑馬紋、滑鼠停留高亮、表格數字字型、點擊排序欄位、`Copy CSV` 匯出，以及 `Wrap` 自動換行開關。
- **深色／淺色模式＋五種風格預設** — 一鍵切換深色／淺色，切換時帶有圓形漣漪過場動畫；另有五種介面風格：`Swiss`（俐落格線 · 冰晶青）、`Studio`（靜謐石墨 · 高對比）、`Paper`（暖紙書房 · 三線表）、`Mono`（純粹黑白 · 無彩色）、`Terminal`（經典黑綠 · 等寬代碼）。
- **雙語介面** — 在設定中切換 `繁體中文` 與 `English`。
- **桌面版與瀏覽器版皆可使用**
  - 在任何位置拖放 `.md` 檔，或按 `Ctrl+O` 開啟。
  - 在 Electron 中直接覆寫儲存（`Ctrl+S`），支援的瀏覽器則透過 File System Access API。
  - 另存新檔（`Ctrl+Shift+S`）— 把目前分頁存成另一份 `.md` 檔：Electron 走原生儲存對話框，支援的瀏覽器走 File System Access API（不支援時自動退回一般下載）。分頁會改指向存出的副本，之後的 `Ctrl+S` 會覆寫該副本，來源檔案保持不動。
  - 文件內搜尋並高亮跳轉（`Ctrl+F`）、快速跳到分頁／標題（`Ctrl+K`），以及 `Ctrl + 滑鼠滾輪`／`Ctrl + 0` 縮放字型。

## 技術棧

| 層級 | 技術 |
| --- | --- |
| UI | React 18 · TypeScript 5 · Tailwind CSS 3 |
| Markdown | react-markdown 9 · remark-gfm 4 · rehype-highlight 7 (highlight.js) |
| 桌面 | Electron 45 · electron-builder (NSIS, x64) |
| 建置 | Vite 6 |
| 圖示 | lucide-react |

## 開始使用

需求：**Node.js 18+**

```bash
# 安裝相依套件
npm install

# 啟動網頁開發伺服器（http://localhost:5173）
npm run dev

# 型別檢查並建置網頁 bundle
npm run build

# 建置 Windows NSIS 安裝程式（.exe）-> release/
npm run electron:build
```

應用程式在瀏覽器中開箱即用，內建四份範例文件，接上本機檔案之前就能先試用。

## 下載

從 [**v2.0.0 GitHub Release**](https://github.com/dinochi308/Vela/releases/tag/v2.0.0) 下載 `Vela_2.0.0_x64-setup.exe`。

**已知限制：**

- 安裝程式**未經程式碼簽署**。首次啟動時，Windows SmartScreen 可能顯示警告——點選**其他資訊 → 仍要執行**即可繼續。
- 目前僅支援 Windows x64（尚無 macOS / Linux 版本）。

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
