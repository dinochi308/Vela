// Installs the desktop bridge onto window.velaDesktop before the app renders.
// Electron's preload exposes the bridge itself; under Tauri we substitute an
// invoke-based implementation with the same interface, so every existing
// consumer (useDocuments, App) keeps reading window.velaDesktop unchanged.
import { detectDesktopKind, type DesktopKind } from './detect';
import { createTauriDesktopBridge } from './tauriBridge';
import type { VelaDesktopBridge } from '../types/document';

export function installDesktopBridge(
  win: Record<string, unknown>,
  createTauriBridge: () => VelaDesktopBridge = createTauriDesktopBridge
): DesktopKind {
  const kind = detectDesktopKind(win);
  if (kind === 'tauri' && !win.velaDesktop) {
    win.velaDesktop = createTauriBridge();
  }
  return kind;
}
