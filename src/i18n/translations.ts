export type Locale = 'zh-TW' | 'en';
export type ThemeMode = 'dark' | 'light';
export type StylePreset = 'studio' | 'paper' | 'mono' | 'terminal' | 'christmas';

export interface Translations {
  readonly appName: string;
  readonly openMd: string;
  readonly openMdTitle: string;
  readonly newTab: string;
  readonly newTabTitle: string;
  readonly save: string;
  readonly saveTitle: string;
  readonly saveAs: string;
  readonly saveAsTitle: string;
  readonly unsavedLabel: string;
  readonly preview: string;
  readonly split: string;
  readonly raw: string;
  readonly fontSizeLabel: string;
  readonly decreaseFont: string;
  readonly increaseFont: string;
  readonly widthLabel: string;
  readonly standardWidth: string;
  readonly wideWidth: string;
  readonly toggleWidthTitle: string;
  readonly find: string;
  readonly findTitle: string;
  readonly moreActions: string;
  readonly themeMode: string;
  readonly darkMode: string;
  readonly lightMode: string;
  readonly toggleThemeTitle: string;
  readonly settings: string;
  readonly settingsTitle: string;
  readonly stylePreset: string;
  readonly styleDefaultBadge: string;
  readonly styleStudio: string;
  readonly styleStudioDesc: string;
  readonly stylePaper: string;
  readonly stylePaperDesc: string;
  readonly styleMono: string;
  readonly styleMonoDesc: string;
  readonly styleTerminal: string;
  readonly styleTerminalDesc: string;
  readonly styleChristmas: string;
  readonly styleChristmasDesc: string;
  readonly language: string;
  readonly langZh: string;
  readonly langEn: string;
  readonly resetSamples: string;
  readonly resetSamplesTitle: string;
  readonly openGithubTitle: string;
  readonly replaceTitle: string;
  readonly replaceFindLabel: string;
  readonly replaceWithLabel: string;
  readonly replaceBtn: string;
  readonly replaceAllBtn: string;
  readonly replaceCaseSensitive: string;
  readonly replaceMatches: (count: number) => string;
  readonly replaceHint: string;
  readonly replaceNoMoreMatches: string;
  readonly settingsVersionLabel: string;
  readonly checkUpdate: string;
  readonly updateChecking: string;
  readonly updateUpToDate: string;
  readonly updateAvailableTitle: (version: string) => string;
  readonly updateAvailableBody: string;
  readonly updateConfirm: string;
  readonly updateDismiss: string;
  readonly updateFailed: string;
  readonly updateOffline: string;
  readonly updateRetry: string;
  readonly updateCancel: string;
  readonly updateWindowTitle: string;
  readonly updateStageDownloading: string;
  readonly updateStageVerifying: string;
  readonly updateStageSaving: string;
  readonly updateStageApplying: string;
  readonly updateStageRestarting: string;
  readonly updateStageCompleted: string;
  readonly updateErrorOffline: string;
  readonly updateErrorTimeout: string;
  readonly updateErrorInvalidManifest: string;
  readonly updateErrorSignature: string;
  readonly updateErrorDownload: string;
  readonly updateErrorChecksum: string;
  readonly updateErrorSave: (detail?: string) => string;
  readonly updateErrorApply: (detail?: string) => string;
  readonly updateRecoveredDrafts: (count: number) => string;
  readonly whatsNewTitle: string;
  readonly whatsNewCloseBtn: string;
  readonly whatsNewNotesUnavailable: string;
  readonly tableAddRow: string;
  readonly tableDeleteRow: string;
  readonly tableAddCol: string;
  readonly tableDeleteCol: string;
  readonly tableEditMenu: string;
  readonly tableEditHint: string;
  readonly closeTabPrefix: string;
  readonly renameTabHint: string;
  readonly renameTabInputLabel: string;
  readonly dataTable: string;
  readonly rows: string;
  readonly cols: string;
  readonly copyCsv: string;
  readonly copiedCsv: string;
  readonly wrap: string;
  readonly wrapped: string;
  readonly copyCode: string;
  readonly copiedCode: string;
  readonly statusLines: string;
  readonly statusRevealInExplorer: string;
  readonly statusWords: string;
  readonly statusTables: string;
  readonly dropHint: string;
  readonly splitDividerTitle: string;
  readonly emptyTitle: string;
  readonly emptySubtitlePrefix: string;
  readonly emptySubtitleSuffix: string;
  readonly openFileBtn: string;
  readonly newBlankTabBtn: string;
  readonly dropOverlayTitle: string;
  readonly dropOverlaySubtitle: string;
  readonly quickFindPlaceholder: string;
  readonly quickFindFiles: string;
  readonly quickFindHeadings: string;
  readonly quickFindEmpty: (query: string) => string;
  readonly quickFindHintNavigate: string;
  readonly quickFindHintSelect: string;
  readonly quickFindHintClose: string;
  readonly recentFiles: string;
  readonly recentClearAll: string;
  readonly recentClearConfirm: string;
  readonly recentUndo: string;
  readonly recentRemoveTitle: string;
  readonly toastRecentMissing: (name: string) => string;
  readonly tocTitle: string;
  readonly tocExpand: string;
  readonly tocCollapse: string;
  readonly tocResizeTitle: string;
  readonly recentSectionShow: string;
  readonly recentSectionHide: string;
  readonly findInDocPlaceholder: string;
  readonly findNoMatch: string;
  readonly findPrev: string;
  readonly findNext: string;
  readonly findClose: string;
  readonly toastInvalidFile: string;
  readonly toastLoaded: (count: number) => string;
  readonly toastSaved: (name: string) => string;
  readonly toastSavedDirect: (name: string) => string;
  readonly toastSaveFailed: (reason?: string) => string;
  readonly toastSavedAs: (name: string) => string;
  readonly toastSavedAsFallback: (name: string) => string;
  readonly toastSaveAsFailed: (reason?: string) => string;
  readonly toastResetSamples: string;
  readonly inlineEditHint: string;
  readonly inlineEditDone: string;
  readonly inlineEditCancel: string;
  readonly inlineEditEmptyPrompt: string;
  readonly inlineEditPlaceholder: string;
  readonly inlineEditBlockTitle: string;
  readonly docMetaWords: (count: number) => string;
  readonly docMetaTables: (count: number) => string;
  readonly tableAutoBreakoutHint: string;
  readonly pdfConvertingStart: (name: string) => string;
  readonly pdfConvertingProgress: (name: string, current: number, total: number) => string;
  readonly pdfConvertedSaved: (name: string) => string;
  readonly pdfConvertedTabOnly: (name: string) => string;
  readonly pdfConvertedBatch: (ok: number, failed: number) => string;
  readonly pdfErrorNoText: (name: string) => string;
  readonly pdfErrorPassword: (name: string) => string;
  readonly pdfErrorCorrupted: (name: string) => string;
  readonly pdfErrorGeneric: (name: string, reason?: string) => string;
}

export const TRANSLATIONS: Record<Locale, Translations> = {
  'zh-TW': {
    appName: 'Vela',
    openMd: '開啟檔案',
    openMdTitle: '開啟本機 .md 或 .pdf 檔案 (Ctrl+O)',
    newTab: '新分頁',
    newTabTitle: '新增空白分頁',
    save: '儲存',
    saveTitle: '儲存目前的 .md 檔案 (Ctrl+S)',
    saveAs: '另存新檔',
    saveAsTitle: '另存為新的 .md 檔案 (Ctrl+Shift+S)',
    unsavedLabel: '未儲存變更',
    preview: '預覽',
    split: '分欄',
    raw: '原始碼',
    fontSizeLabel: '閱讀字級',
    decreaseFont: '縮小字體',
    increaseFont: '放大字體',
    widthLabel: '閱讀欄寬',
    standardWidth: '標準寬',
    wideWidth: '全寬',
    toggleWidthTitle: '切換標準寬度 / 全寬模式',
    find: '搜尋...',
    findTitle: '快速搜尋檔案與標題 (Ctrl+K) · 文件內搜尋 (Ctrl+F)',
    moreActions: '更多檢視操作',
    themeMode: '色彩模式',
    darkMode: '深色',
    lightMode: '淺色',
    toggleThemeTitle: '切換深色 / 淺色模式',
    settings: '設定',
    settingsTitle: '偏好設定（風格、色彩與語言）',
    stylePreset: '呈現層風格',
    styleDefaultBadge: '預設',
    styleStudio: 'Studio',
    styleStudioDesc: '靜謐石墨 · 高對比',
    stylePaper: 'Paper',
    stylePaperDesc: '暖紙書房 · 三線表',
    styleMono: 'Mono',
    styleMonoDesc: '純粹黑白 · 無彩色',
    styleTerminal: 'Terminal',
    styleTerminalDesc: '經典黑綠 · 等寬代碼',
    styleChristmas: 'Christmas',
    styleChristmasDesc: '雪夜松林 · 冬夜燭光',
    language: '介面語言',
    langZh: '繁體中文',
    langEn: 'English',
    resetSamples: '還原預設範例',
    resetSamplesTitle: '清除暫存分頁並還原 4 份範例文件',
    openGithubTitle: '到 GitHub 開啟專案頁面',
    replaceTitle: '取代',
    replaceFindLabel: '搜尋內容',
    replaceWithLabel: '取代為',
    replaceBtn: '取代',
    replaceAllBtn: '全部取代',
    replaceCaseSensitive: '區分大小寫',
    replaceMatches: (count: number) => `${count} 筆符合`,
    replaceHint: '僅取代目前文件內容（純文字比對）· Esc 關閉',
    replaceNoMoreMatches: '沒有更多符合項目',
    settingsVersionLabel: '目前版本',
    checkUpdate: '檢查更新',
    updateChecking: '正在檢查更新…',
    updateUpToDate: '已是最新版本',
    updateAvailableTitle: (version: string) => `有新版本 v${version} 可用`,
    updateAvailableBody: '不會自動下載或安裝；點「立即更新」後將下載更新、自動存檔並重啟套用。',
    updateConfirm: '立即更新',
    updateDismiss: '關閉',
    updateFailed: '檢查更新失敗，請稍後重試',
    updateOffline: '目前離線，無法檢查更新',
    updateRetry: '重試',
    updateCancel: '取消',
    updateWindowTitle: 'Vela 軟體更新',
    updateStageDownloading: '正在下載更新…',
    updateStageVerifying: '正在校驗更新檔案…',
    updateStageSaving: '重啟前正在自動儲存開啟中的檔案…',
    updateStageApplying: '正在準備套用更新…',
    updateStageRestarting: '正在套用更新並重新啟動 Vela…',
    updateStageCompleted: '更新完成',
    updateErrorOffline: '無法連線至更新伺服器，請檢查網路後重試',
    updateErrorTimeout: '連線逾時，請稍後重試',
    updateErrorInvalidManifest: '更新資訊格式無效，已取消更新',
    updateErrorSignature: '更新清單簽章驗證失敗，已拒絕更新',
    updateErrorDownload: '下載更新檔案失敗，目前版本仍可繼續使用',
    updateErrorChecksum: '更新檔案校驗失敗（SHA-256 不符），已拒絕套用',
    updateErrorSave: (detail?: string) =>
      detail ? `自動存檔失敗，已中止重啟與更新：${detail}` : '自動存檔失敗，已中止重啟與更新',
    updateErrorApply: (detail?: string) =>
      detail ? `套用更新失敗（已保留目前版本）：${detail}` : '套用更新失敗，已保留目前版本',
    updateRecoveredDrafts: (count: number) => `已於更新重啟後自動恢復 ${count} 個未命名分頁`,
    whatsNewTitle: '新版本更新內容',
    whatsNewCloseBtn: '知道了，開始使用',
    whatsNewNotesUnavailable: '暫時取得不了更新說明。',
    tableAddRow: '加入列',
    tableDeleteRow: '刪除列',
    tableAddCol: '加入欄',
    tableDeleteCol: '刪除欄',
    tableEditMenu: '表格操作',
    tableEditHint: '雙擊儲存格編輯 · 右鍵增刪列與欄 · Enter 確定 · Esc 取消',
    closeTabPrefix: '關閉',
    renameTabHint: '雙擊重新命名分頁',
    renameTabInputLabel: '編輯分頁顯示名稱',
    dataTable: '資料表格',
    rows: '列',
    cols: '欄',
    copyCsv: '複製 CSV',
    copiedCsv: '已複製 CSV',
    wrap: '自動換行',
    wrapped: '已換行',
    copyCode: '複製',
    copiedCode: '已複製',
    statusLines: '行數',
    statusRevealInExplorer: '在檔案總管中顯示',
    statusWords: '字數',
    statusTables: '表格',
    dropHint: '拖曳 .md / .pdf 檔案至任意處即可開啟 · Ctrl+F 內文搜尋',
    splitDividerTitle: '拖曳調整左右寬度（雙擊還原 50/50）',
    emptyTitle: '沒有開啟中的分頁',
    emptySubtitlePrefix: '直接拖曳',
    emptySubtitleSuffix: '或 .pdf 檔案至此視窗，或點擊下方按鈕開啟文件。',
    openFileBtn: '開啟 .md / .pdf 檔案',
    newBlankTabBtn: '新增空白分頁',
    dropOverlayTitle: '放開滑鼠以開啟 .md 或將 .pdf 轉為 Markdown',
    dropOverlaySubtitle: '支援多檔同時拖曳 · 離線 PDF 轉 Markdown · GFM 表格即時渲染',
    quickFindPlaceholder: '搜尋檔案名稱或本頁標題...',
    quickFindFiles: '已開啟的檔案',
    quickFindHeadings: '本頁標題',
    quickFindEmpty: (q) => `沒有符合「${q}」的項目`,
    quickFindHintNavigate: '選擇',
    quickFindHintSelect: '跳轉',
    quickFindHintClose: '關閉',
    recentFiles: '最近開啟',
    recentClearAll: '清空',
    recentClearConfirm: '確認清空？',
    recentUndo: '復原',
    recentRemoveTitle: '從最近列表移除',
    toastRecentMissing: (name) => `檔案不存在或已移除：${name}`,
    tocTitle: '目錄',
    tocExpand: '展開目錄',
    tocCollapse: '收起目錄',
    tocResizeTitle: '拖曳調整目錄寬度（雙擊還原預設寬度）',
    recentSectionShow: '展開最近開啟',
    recentSectionHide: '收起最近開啟',
    findInDocPlaceholder: '搜尋本頁文字...',
    findNoMatch: '無相符',
    findPrev: '上一個 (Shift+Enter)',
    findNext: '下一個 (Enter)',
    findClose: '關閉 (Esc)',
    toastInvalidFile: '請選擇 .md、.markdown 或 .pdf 檔案',
    toastLoaded: (n) => `已開啟 ${n} 個檔案`,
    toastSaved: (name) => `已下載 ${name}`,
    toastSavedDirect: (name) => `已直接存回本機：${name}`,
    toastSaveFailed: (reason) => (reason ? `儲存失敗：${reason}` : '儲存失敗'),
    toastSavedAs: (name) => `已另存新檔：${name}`,
    toastSavedAsFallback: (name) => `瀏覽器不支援另存對話框，已下載：${name}`,
    toastSaveAsFailed: (reason) => (reason ? `另存新檔失敗：${reason}` : '另存新檔失敗'),
    toastResetSamples: '已還原預設範例文件',
    inlineEditHint: 'Esc 取消 · Ctrl+Enter 或點外部完成',
    inlineEditDone: '完成',
    inlineEditCancel: '取消',
    inlineEditEmptyPrompt: '點擊此處開始輸入 Markdown 內容...',
    inlineEditPlaceholder: '輸入 Markdown 內容...',
    inlineEditBlockTitle: '點擊編輯此區塊',
    docMetaWords: (n) => `${n.toLocaleString()} 字`,
    docMetaTables: (n) => `${n} 張表格`,
    tableAutoBreakoutHint: '自動破格延展寬度',
    pdfConvertingStart: (name) => `正在轉換 ${name}…`,
    pdfConvertingProgress: (name, current, total) => `正在轉換 ${name}（第 ${current}/${total} 頁）…`,
    pdfConvertedSaved: (name) => `已轉換並儲存：${name}`,
    pdfConvertedTabOnly: (name) => `已轉換 ${name}（未自動寫入原資料夾，請按 Ctrl+S 另存）`,
    pdfConvertedBatch: (ok, failed) => `已轉換 ${ok} 份 PDF，${failed} 份失敗`,
    pdfErrorNoText: (name) => `${name}：此 PDF 沒有可擷取文字（可能是掃描影像 PDF）`,
    pdfErrorPassword: (name) => `${name}：此 PDF 受密碼保護或已加密，無法轉換`,
    pdfErrorCorrupted: (name) => `${name}：PDF 檔案損壞或格式無效`,
    pdfErrorGeneric: (name, reason) =>
      reason ? `${name}：PDF 轉換失敗（${reason}）` : `${name}：PDF 轉換失敗`,
  },
  en: {
    appName: 'Vela',
    openMd: 'Open File',
    openMdTitle: 'Open local .md or .pdf file (Ctrl+O)',
    newTab: 'New Tab',
    newTabTitle: 'Create blank tab',
    save: 'Save',
    saveTitle: 'Save current .md file (Ctrl+S)',
    saveAs: 'Save As',
    saveAsTitle: 'Save as a new .md file (Ctrl+Shift+S)',
    unsavedLabel: 'Unsaved changes',
    preview: 'Preview',
    split: 'Split',
    raw: 'Raw',
    fontSizeLabel: 'Font Size',
    decreaseFont: 'Decrease font size',
    increaseFont: 'Increase font size',
    widthLabel: 'Page Width',
    standardWidth: 'Standard',
    wideWidth: 'Wide',
    toggleWidthTitle: 'Toggle Standard / Wide width',
    find: 'Find...',
    findTitle: 'Quick find files & headings (Ctrl+K) · In-doc find (Ctrl+F)',
    moreActions: 'More view actions',
    themeMode: 'Appearance',
    darkMode: 'Dark',
    lightMode: 'Light',
    toggleThemeTitle: 'Toggle Dark / Light theme',
    settings: 'Settings',
    settingsTitle: 'Preferences (Style, Theme & Language)',
    stylePreset: 'Interface Style',
    styleDefaultBadge: 'Default',
    styleStudio: 'Studio',
    styleStudioDesc: 'Calm graphite · High contrast',
    stylePaper: 'Paper',
    stylePaperDesc: 'Warm paper · Booktabs',
    styleMono: 'Mono',
    styleMonoDesc: 'Pure monochrome · Zero chroma',
    styleTerminal: 'Terminal',
    styleTerminalDesc: 'Classic CRT green · Monospace',
    styleChristmas: 'Christmas',
    styleChristmasDesc: 'Snowy pine night · Candlelight gold',
    language: 'Language',
    langZh: '繁體中文',
    langEn: 'English',
    resetSamples: 'Restore Sample Docs',
    resetSamplesTitle: 'Reset saved tabs and restore the 4 sample documents',
    openGithubTitle: 'Open the project page on GitHub',
    replaceTitle: 'Replace',
    replaceFindLabel: 'Search for',
    replaceWithLabel: 'Replace with',
    replaceBtn: 'Replace',
    replaceAllBtn: 'Replace All',
    replaceCaseSensitive: 'Match case',
    replaceMatches: (count: number) => `${count} match${count === 1 ? '' : 'es'}`,
    replaceHint: 'Applies to the current document (plain text) · Esc closes',
    replaceNoMoreMatches: 'No more matches',
    settingsVersionLabel: 'Current version',
    checkUpdate: 'Check for updates',
    updateChecking: 'Checking for updates…',
    updateUpToDate: 'Up to date',
    updateAvailableTitle: (version: string) => `New version v${version} available`,
    updateAvailableBody:
      'Nothing downloads automatically. Click "Update Now" to download, auto-save, and restart.',
    updateConfirm: 'Update Now',
    updateDismiss: 'Dismiss',
    updateFailed: 'Update check failed, please retry later',
    updateOffline: 'You appear to be offline; update check unavailable',
    updateRetry: 'Retry',
    updateCancel: 'Cancel',
    updateWindowTitle: 'Vela Update',
    updateStageDownloading: 'Downloading update…',
    updateStageVerifying: 'Verifying update package…',
    updateStageSaving: 'Auto-saving open files before restart…',
    updateStageApplying: 'Preparing to apply update…',
    updateStageRestarting: 'Applying update and restarting Vela…',
    updateStageCompleted: 'Update complete',
    updateErrorOffline: 'Cannot reach update server. Check your connection and retry.',
    updateErrorTimeout: 'Connection timed out. Please try again.',
    updateErrorInvalidManifest: 'Invalid update manifest. Update canceled.',
    updateErrorSignature: 'Update manifest signature verification failed. Update rejected.',
    updateErrorDownload: 'Failed to download update. You can continue using the current version.',
    updateErrorChecksum: 'Update checksum verification failed (SHA-256 mismatch). Update rejected.',
    updateErrorSave: (detail?: string) =>
      detail
        ? `Auto-save failed; restart and update aborted: ${detail}`
        : 'Auto-save failed; restart and update aborted.',
    updateErrorApply: (detail?: string) =>
      detail
        ? `Failed to apply update (current version preserved): ${detail}`
        : 'Failed to apply update; current version preserved.',
    updateRecoveredDrafts: (count: number) =>
      `Restored ${count} untitled ${count === 1 ? 'tab' : 'tabs'} after update restart`,
    whatsNewTitle: "What's new in this version",
    whatsNewCloseBtn: 'Got it, start writing',
    whatsNewNotesUnavailable: 'Release notes are unavailable right now.',
    tableAddRow: 'Add row',
    tableDeleteRow: 'Delete row',
    tableAddCol: 'Add column',
    tableDeleteCol: 'Delete column',
    tableEditMenu: 'Table actions',
    tableEditHint: 'Double-click a cell to edit · Right-click adds/removes rows and columns · Enter confirms · Esc cancels',
    closeTabPrefix: 'Close',
    renameTabHint: 'Double-click to rename tab',
    renameTabInputLabel: 'Edit tab display name',
    dataTable: 'Data Table',
    rows: 'rows',
    cols: 'cols',
    copyCsv: 'Copy CSV',
    copiedCsv: 'Copied CSV',
    wrap: 'Wrap',
    wrapped: 'Wrapped',
    copyCode: 'Copy',
    copiedCode: 'Copied',
    statusLines: 'Lines',
    statusRevealInExplorer: 'Reveal in File Explorer',
    statusWords: 'Words',
    statusTables: 'Tables',
    dropHint: 'Drop .md / .pdf files anywhere · Ctrl+F to find in doc',
    splitDividerTitle: 'Drag to resize panes (double-click to reset 50/50)',
    emptyTitle: 'No open tabs',
    emptySubtitlePrefix: 'Drag and drop',
    emptySubtitleSuffix: 'or .pdf files anywhere in this window, or use the buttons below.',
    openFileBtn: 'Open .md / .pdf File',
    newBlankTabBtn: 'New Blank Tab',
    dropOverlayTitle: 'Drop to open .md or convert .pdf to Markdown',
    dropOverlaySubtitle: 'Multi-file drop · Offline PDF to Markdown · Instant GFM tables',
    quickFindPlaceholder: 'Search open files or headings...',
    quickFindFiles: 'Open Files',
    quickFindHeadings: 'Headings In Current File',
    quickFindEmpty: (q) => `No results for "${q}"`,
    quickFindHintNavigate: 'Navigate',
    quickFindHintSelect: 'Jump',
    quickFindHintClose: 'Close',
    recentFiles: 'Recent',
    recentClearAll: 'Clear all',
    recentClearConfirm: 'Clear all?',
    recentUndo: 'Undo',
    recentRemoveTitle: 'Remove from recent list',
    toastRecentMissing: (name) => `File not found: ${name}`,
    tocTitle: 'Outline',
    tocExpand: 'Expand outline',
    tocCollapse: 'Collapse outline',
    tocResizeTitle: 'Drag to resize outline width (double-click to reset)',
    recentSectionShow: 'Show recent files',
    recentSectionHide: 'Hide recent files',
    findInDocPlaceholder: 'Find in document...',
    findNoMatch: '0 / 0',
    findPrev: 'Previous (Shift+Enter)',
    findNext: 'Next (Enter)',
    findClose: 'Close (Esc)',
    toastInvalidFile: 'Please select .md, .markdown, or .pdf files',
    toastLoaded: (n) => `Opened ${n} ${n === 1 ? 'file' : 'files'}`,
    toastSaved: (name) => `Downloaded ${name}`,
    toastSavedDirect: (name) => `Saved directly to ${name}`,
    toastSaveFailed: (reason) => (reason ? `Save failed: ${reason}` : 'Save failed'),
    toastSavedAs: (name) => `Saved as new file: ${name}`,
    toastSavedAsFallback: (name) => `Save dialog unavailable; downloaded: ${name}`,
    toastSaveAsFailed: (reason) => (reason ? `Save As failed: ${reason}` : 'Save As failed'),
    toastResetSamples: 'Sample documents restored',
    inlineEditHint: 'Esc to cancel · Ctrl+Enter or click outside to apply',
    inlineEditDone: 'Done',
    inlineEditCancel: 'Cancel',
    inlineEditEmptyPrompt: 'Click here to start writing Markdown...',
    inlineEditPlaceholder: 'Write Markdown...',
    inlineEditBlockTitle: 'Click to edit block',
    docMetaWords: (n) => `${n.toLocaleString()} words`,
    docMetaTables: (n) => `${n} ${n === 1 ? 'table' : 'tables'}`,
    tableAutoBreakoutHint: 'Auto-expanded width',
    pdfConvertingStart: (name) => `Converting ${name}…`,
    pdfConvertingProgress: (name, current, total) =>
      `Converting ${name} (page ${current}/${total})…`,
    pdfConvertedSaved: (name) => `Converted and saved: ${name}`,
    pdfConvertedTabOnly: (name) => `Converted ${name} (press Ctrl+S to save locally)`,
    pdfConvertedBatch: (ok, failed) =>
      `Converted ${ok} PDF${ok === 1 ? '' : 's'}, ${failed} failed`,
    pdfErrorNoText: (name) =>
      `${name}: No extractable text in this PDF (possibly a scanned image PDF)`,
    pdfErrorPassword: (name) =>
      `${name}: This PDF is password-protected or encrypted and cannot be converted`,
    pdfErrorCorrupted: (name) => `${name}: PDF file is corrupted or invalid`,
    pdfErrorGeneric: (name, reason) =>
      reason ? `${name}: PDF conversion failed (${reason})` : `${name}: PDF conversion failed`,
  },
};
