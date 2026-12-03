// Pure runtime detection of the desktop shell around the renderer.
// No imports: tests run this against fake window objects directly.

export type DesktopKind = 'electron' | 'tauri' | 'web';

/**
 * Which shell is hosting the renderer?
 * - 'electron': the preload script already exposed window.velaDesktop.
 * - 'tauri': running inside a Tauri 2 webview (__TAURI_INTERNALS__ exists).
 * - 'web': plain browser, no desktop bridge.
 */
export function detectDesktopKind(win: Record<string, unknown>): DesktopKind {
  if (win.velaDesktop) return 'electron';
  if ('__TAURI_INTERNALS__' in win) return 'tauri';
  return 'web';
}
