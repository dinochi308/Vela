// Pure constants and clamping for the TOC sidebar's resizable width, split
// out of TocSidebar.tsx so tests can import them without pulling React.

/** Default expanded sidebar width in px (matches the old w-52 class). */
export const TOC_DEFAULT_WIDTH = 208;
export const TOC_MIN_WIDTH = 160;
export const TOC_MAX_WIDTH = 420;
/** localStorage key the width persists under. */
export const TOC_WIDTH_STORAGE_KEY = 'vela.tocWidth';

export function clampTocWidth(value: number): number {
  if (!Number.isFinite(value)) return TOC_DEFAULT_WIDTH;
  return Math.min(TOC_MAX_WIDTH, Math.max(TOC_MIN_WIDTH, Math.round(value)));
}
