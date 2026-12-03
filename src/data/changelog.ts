// Built-in changelog used when GitHub release notes are unavailable
// (offline, rate-limited, missing). Keys are version numbers without the
// leading 'v'. Keep entries short: they are shown in the What's New dialog.

export const BUILT_IN_CHANGELOG: Readonly<Record<string, string>> = {
  '2.0.0': [
    'Vela 2.0.0 全新架構（Tauri）：啟動更快、安裝檔從 113MB 縮小到約 3MB。',
    '支援 Markdown 檔案關聯、單實例開檔、最近開啟清單。',
    '新增自動更新檢查（只提示，不自動安裝）。',
    '介面與 1.x 相同：五種風格、目錄導航、表格排序與 CSV 匯出。',
  ].join('\n'),
};

export function getBuiltInChangelog(version: string): string | null {
  return BUILT_IN_CHANGELOG[version] ?? null;
}
