export const DEFAULT_FALLBACK_NAME = 'untitled.md';

const WINDOWS_RESERVED_NAME_RE = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
// Windows illegal filename chars (< > : " / \ | ? *) and ASCII control chars (0x00-0x1F, 0x7F)
const ILLEGAL_FILENAME_CHARS_RE = /[<>:"/\\|?*\x00-\x1f\x7f]/g;

/**
 * Pure ESM filename sanitizer for browser / Vite frontend.
 * Must stay behaviorally identical to `electron/sanitizeFileName.cjs`
 * (enforced by parity tests in `tests/web-save-as.test.ts`).
 */
export function sanitizeFileName(
  rawName: unknown,
  fallback: string = DEFAULT_FALLBACK_NAME
): string {
  const safeFallback =
    typeof fallback === 'string' && fallback.trim().length > 0
      ? fallback.trim()
      : DEFAULT_FALLBACK_NAME;

  if (typeof rawName !== 'string') {
    return safeFallback;
  }

  let cleaned = rawName.replace(ILLEGAL_FILENAME_CHARS_RE, '').trim();
  cleaned = cleaned.replace(/[\s.]+$/g, '').trim();

  if (!cleaned || cleaned === '.' || cleaned === '..') {
    return safeFallback;
  }

  const baseStem = cleaned.split('.')[0].trim();
  if (WINDOWS_RESERVED_NAME_RE.test(baseStem)) {
    return safeFallback;
  }

  return cleaned;
}
