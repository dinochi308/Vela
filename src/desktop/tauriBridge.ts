// Tauri 2 implementation of the window.velaDesktop bridge.
// Command names and payload shapes match the Rust commands in
// src-tauri/src/main.rs and reuse the Desktop* interfaces from
// types/document.ts, so existing frontend components work unchanged.
import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import type {
  DesktopFilePayload,
  DesktopPdfDescriptor,
  DesktopPickedFilesResult,
  DesktopSaveAsRequest,
  DesktopSaveAsResult,
  DesktopSaveResult,
  VelaDesktopBridge,
} from '../types/document';

export function createTauriDesktopBridge(): VelaDesktopBridge {
  return {
    getInitialFiles: () => invoke<DesktopFilePayload[]>('get_initial_files'),

    getInitialPdfs: () => invoke<DesktopPdfDescriptor[]>('get_initial_pdfs'),

    readFileByPath: (filePath: string) =>
      invoke<DesktopFilePayload | null>('open_markdown_file', { path: filePath }),

    pickOpenFiles: () => invoke<DesktopPickedFilesResult>('pick_open_files'),

    readPdfBytes: async (filePath: string) => {
      const buf = await invoke<ArrayBuffer>('read_pdf_bytes', { filePath });
      return new Uint8Array(buf);
    },

    writeConvertedMarkdown: (pdfPath: string, content: string) =>
      invoke<DesktopFilePayload>('write_converted_markdown', { pdfPath, content }),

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

    onOpenPdf: (cb: (payload: DesktopPdfDescriptor) => void) => {
      const unlisten: Promise<UnlistenFn> = listen<DesktopPdfDescriptor>(
        'vela:open-pdf',
        (event) => cb(event.payload)
      );
      return () => {
        void unlisten.then((fn) => fn());
      };
    },

    saveUpdateDrafts: (drafts) =>
      invoke<DesktopSaveResult>('save_update_drafts', { drafts }),

    loadUpdateDrafts: () => invoke('load_update_drafts'),

    clearUpdateDrafts: () => invoke<void>('clear_update_drafts'),
  };
}
