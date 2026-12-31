// Built-in changelog used when GitHub release notes are unavailable
// (offline, rate-limited, missing). Keys are version numbers without the
// leading 'v'. Keep entries short: they are shown in the What's New dialog.

export const BUILT_IN_CHANGELOG: Readonly<Record<string, string>> = {
  '2.2.2': [
    '狀態列路徑可看完整路徑，點一下直接開啟檔案所在資料夾。',
    'Windows 的 .md 檔案關聯圖示改為 MD 磚，一眼就能認出 Markdown 檔。',
  ].join('\n'),
  '2.2.1': [
    '表格「已換行」模式下，行內程式碼（`code`）現在也會自動換行，最右欄不再被裁切；「不換行」模式維持原樣。',
  ].join('\n'),
  '2.2.0': [
    '新增程式內自動更新（免安裝檔精靈）：偵測到新版本時只先提示，待使用者點擊「立即更新」後於 Windows 右下角浮動小視窗即時顯示版本（舊版 → 新版）與下載／安裝進度。',
    '重啟前自動存檔與草稿保護：套用更新前自動把所有已開啟分頁的未儲存變更寫回原檔，未命名分頁自動寫入復原暫存檔並於重啟後自動恢復；若任一存檔失敗即中止重啟並顯示雙語錯誤。',
    '安全校驗與失敗回滾：下載後進行 SHA-256 校驗，替換執行檔前保留備份，套用失敗自動回滾並提供重試按鈕。',
    '修正英文介面選項超出選框問題：調整設定選單、檢查更新按鈕、取代對話框欄位標籤、表格右鍵選單與工具列在 English 語系下的寬度與換行。',
  ].join('\n'),
  '2.1.0': [
    '新增離線 PDF 轉 Markdown：支援拖入或以開啟檔案對話框選取一或多個 .pdf，本機完全離線解析（含繁體／簡體中文 CMap），不連網、不呼叫外部服務。',
    '保留閱讀順序（含雙欄）、標題階層（# / ## / ###）、段落、清單、等寬程式碼區塊、GFM 表格與連結；多頁以 --- 區隔並過濾重複頁首頁尾。',
    '防覆蓋輸出：桌面版於原 PDF 同資料夾自動寫出同名 .md（同名存在時自動編號為 名稱 (1).md），隨即開新分頁供編輯與儲存；瀏覽器版亦可離線轉換並開分頁。',
    '非同步背景轉換與錯誤提示：大檔不凍結介面並於狀態列顯示轉換進度；掃描影像 PDF、加密 PDF 與損壞 PDF 提供繁中／英文明確提示。',
  ].join('\n'),
  '2.0.0': [
    '新增 Christmas 聖誕風格：淺色走奶油雪白配聖誕紅、深色走冬夜松紅，切換風格時有節慶粒子轉場（深色→淺色飄拐杖糖、淺色→深色飄雪花，雪線推進、陣風節奏）。',
    '風格調整：移除 Swiss，保留 Studio（預設）、Paper、Mono、Terminal、Christmas 五種；舊的 Swiss 偏好會自動換成 Studio。',
    '目錄側欄可拖曳調整寬度（180–480px、寬度會記住、雙擊還原預設）。',
    '主題切換轉場：波紋改為 950ms 硬邊揭開，Terminal CRT 背景固定黑。',
  ].join('\n'),
};

export function getBuiltInChangelog(version: string): string | null {
  return BUILT_IN_CHANGELOG[version] ?? null;
}
