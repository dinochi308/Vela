// Opening Vela's fixed external pages (GitHub) from the UI. The URLs are
// constants: nothing user-supplied ever reaches the shell opener. Under
// Tauri it goes through the same open_external command the markdown link
// handler uses; in the plain web / Electron renderer it falls back to
// window.open and never throws when a bridge is undefined.
import { invoke } from '@tauri-apps/api/core';

export const VELA_GITHUB_URL = 'https://github.com/dinochi308/Vela';
export const VELA_GITHUB_RELEASES_URL =
  'https://github.com/dinochi308/Vela/releases/latest';

const ALLOWED_EXTERNAL_URLS: ReadonlySet<string> = new Set([
  VELA_GITHUB_URL,
  VELA_GITHUB_RELEASES_URL,
]);

/**
 * Only the fixed, hard-coded https GitHub URLs are ever allowed through.
 */
export function isAllowedExternalUrl(url: string): boolean {
  return ALLOWED_EXTERNAL_URLS.has(url);
}

/**
 * Opens a whitelisted page in the system browser. Safe to call in any shell:
 * - Tauri: hands the URL to the Rust `open_external` command (http/https
 *   only, enforced on the Rust side as well).
 * - Web / Electron renderer: window.open with noopener; the Electron main
 *   process routes external targets itself. A missing bridge is harmless.
 */
export function openExternalVelaPage(
  url: string,
  win: Pick<Window, 'open'> & { __TAURI_INTERNALS__?: unknown } = window
): void {
  if (!isAllowedExternalUrl(url)) return;
  if ('__TAURI_INTERNALS__' in win) {
    void invoke('open_external', { url }).catch(() => {
      // Shell opener unavailable — nothing else to try safely.
    });
    return;
  }
  try {
    win.open(url, '_blank', 'noopener,noreferrer');
  } catch {
    // Pop-up blocked or unavailable — never crash the caller.
  }
}

/** Canonical alias kept for the top-bar brand link. */
export const openProjectPage = openExternalVelaPage;
