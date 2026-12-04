// Built-in changelog used when GitHub release notes are unavailable
// (offline, rate-limited, missing). Keys are version numbers without the
// leading 'v'. Keep entries short: they are shown in the What's New dialog.

export const BUILT_IN_CHANGELOG: Readonly<Record<string, string>> = {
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
