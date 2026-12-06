// Window title = native OS title-bar text under Tauri; document.title is the
// safe fallback for web / Electron shells (Electron mirrors page title by
// default). Format: "path\to\file.md — Vela", or "Vela" with no document.
import { getCurrentWindow } from '@tauri-apps/api/window';

export interface WindowTitleDocument {
  readonly name: string;
  readonly filePath?: string | null;
}

export function computeWindowTitle(doc: WindowTitleDocument | null): string {
  if (!doc) return 'Vela';
  return doc.filePath ? `${doc.filePath} — Vela` : `${doc.name} — Vela`;
}

/**
 * Applies the window title for the given document. Never throws: under
 * Tauri it additionally calls the native setTitle command; without the
 * runtime it only touches document.title.
 */
export function applyWindowTitle(
  doc: WindowTitleDocument | null,
  win: Window & { __TAURI_INTERNALS__?: unknown } = window
): void {
  const title = computeWindowTitle(doc);
  win.document.title = title;
  if (!('__TAURI_INTERNALS__' in win)) return;
  void Promise.resolve(getCurrentWindow().setTitle(title)).catch(() => {
    // Native title unavailable — document.title already carries the text.
  });
}
