// Tauri 2 implementation of the window.velaDesktop bridge.
// Command names and payload shapes match the Rust commands in
// src-tauri/src/main.rs and reuse the Desktop* interfaces from
// types/document.ts, so existing frontend components work unchanged.
import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import type {
  DesktopFilePayload,
  DesktopSaveAsRequest,
  DesktopSaveAsResult,
  DesktopSaveResult,
  VelaDesktopBridge,
} from '../types/document';

export function createTauriDesktopBridge(): VelaDesktopBridge {
  return {
    getInitialFiles: () => invoke<DesktopFilePayload[]>('get_initial_files'),

    readFileByPath: (filePath: string) =>
      invoke<DesktopFilePayload | null>('open_markdown_file', { path: filePath }),

    saveFile: (filePath: string, content: string) =>
      invoke<DesktopSaveResult>('save_markdown_file', { filePath, content }),

    saveAsFile: (payload: DesktopSaveAsRequest) =>
      invoke<DesktopSaveAsResult>('save_as_markdown_file', { request: payload }),

    onOpenFile: (cb: (payload: DesktopFilePayload) => void) => {
      const unlisten: Promise<UnlistenFn> = listen<DesktopFilePayload>(
        'vela:open-file',
        (event) => cb(event.payload)
      );
      return () => {
        void unlisten.then((fn) => fn());
      };
    },
  };
}
