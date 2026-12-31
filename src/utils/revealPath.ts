import { invoke } from '@tauri-apps/api/core';

export type RevealInvoke = (
  command: string,
  args?: Record<string, unknown>
) => Promise<unknown>;

/** Tauri opener plugin command that opens the system file manager and selects the item. */
export const REVEAL_IN_EXPLORER_COMMAND = 'plugin:opener|reveal_item_in_dir';

/**
 * Reveals a file in the system file explorer (Windows Explorer / Finder).
 * Failures (missing file, permission denied, non-Tauri shell) are swallowed
 * after a console warning so clicking the status-bar path never breaks the UI.
 */
export async function revealFileInExplorer(
  filePath: string | null | undefined,
  invokeImpl: RevealInvoke = invoke
): Promise<boolean> {
  const target = typeof filePath === 'string' ? filePath.trim() : '';
  if (!target) return false;
  try {
    await invokeImpl(REVEAL_IN_EXPLORER_COMMAND, { paths: [target] });
    return true;
  } catch (err) {
    console.warn('[vela] Failed to reveal file in explorer:', err);
    return false;
  }
}
