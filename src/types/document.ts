export type ViewMode = 'preview' | 'split' | 'raw';

export type WidthMode = 'standard' | 'wide';

export interface MarkdownDocument {
  readonly id: string;
  readonly name: string;
  readonly displayName?: string;
  readonly folder: string;
  readonly content: string;
  readonly sizeBytes: number;
  readonly lastModified: string;
  readonly filePath?: string;
  readonly isSample?: boolean;
  readonly isDirty?: boolean;
}

export interface NativeFileWritable {
  write: (data: string) => Promise<void>;
  close: () => Promise<void>;
}

export interface NativeFileHandle {
  readonly name: string;
  getFile: () => Promise<File>;
  createWritable: () => Promise<NativeFileWritable>;
}

export interface DesktopFilePayload {
  readonly filePath: string;
  readonly name: string;
  readonly folder: string;
  readonly content: string;
  readonly sizeBytes: number;
  readonly lastModifiedMs: number;
}

export interface DesktopSaveResult {
  readonly ok: boolean;
  readonly error?: string;
}

export interface DesktopSaveAsRequest {
  readonly content: string;
  readonly defaultName?: string;
  readonly currentFilePath?: string;
}

export interface DesktopSaveAsResult {
  readonly ok: boolean;
  readonly canceled?: boolean;
  readonly filePath?: string;
  readonly name?: string;
  readonly folder?: string;
  readonly sizeBytes?: number;
  readonly lastModifiedMs?: number;
  readonly error?: string;
}

export interface DesktopPdfDescriptor {
  readonly filePath: string;
  readonly name: string;
  readonly sizeBytes: number;
}

export interface DesktopPickedFilesResult {
  readonly markdownFiles: DesktopFilePayload[];
  readonly pdfFiles: DesktopPdfDescriptor[];
  readonly canceled: boolean;
}

export interface VelaDesktopBridge {
  readonly getInitialFiles: () => Promise<DesktopFilePayload[]>;
  readonly getInitialPdfs?: () => Promise<DesktopPdfDescriptor[]>;
  readonly readFileByPath?: (filePath: string) => Promise<DesktopFilePayload | null>;
  readonly pickOpenFiles?: () => Promise<DesktopPickedFilesResult>;
  readonly readPdfBytes?: (filePath: string) => Promise<Uint8Array>;
  readonly writeConvertedMarkdown?: (
    pdfPath: string,
    content: string
  ) => Promise<DesktopFilePayload>;
  readonly saveFile: (filePath: string, content: string) => Promise<DesktopSaveResult>;
  readonly saveAsFile: (payload: DesktopSaveAsRequest) => Promise<DesktopSaveAsResult>;
  readonly onOpenFile: (cb: (payload: DesktopFilePayload) => void) => () => void;
  readonly onOpenPdf?: (cb: (payload: DesktopPdfDescriptor) => void) => () => void;
  readonly saveUpdateDrafts?: (
    drafts: ReadonlyArray<{
      readonly id: string;
      readonly name: string;
      readonly displayName?: string;
      readonly content: string;
      readonly lastModified: string;
      readonly isDirty: boolean;
    }>
  ) => Promise<DesktopSaveResult>;
  readonly loadUpdateDrafts?: () => Promise<
    Array<{
      readonly id: string;
      readonly name: string;
      readonly displayName?: string;
      readonly content: string;
      readonly lastModified: string;
      readonly isDirty: boolean;
    }>
  >;
  readonly clearUpdateDrafts?: () => Promise<void>;
}

export interface FilePickerAcceptType {
  readonly description?: string;
  readonly accept: Record<string, string[]>;
}

export interface WindowWithFilePicker extends Window {
  velaDesktop?: VelaDesktopBridge;
  showOpenFilePicker?: (options?: {
    multiple?: boolean;
    types?: FilePickerAcceptType[];
  }) => Promise<NativeFileHandle[]>;
  showSaveFilePicker?: (options?: {
    suggestedName?: string;
    types?: FilePickerAcceptType[];
  }) => Promise<NativeFileHandle>;
}

export interface OutlineHeading {
  readonly id: string;
  readonly text: string;
  readonly level: 1 | 2 | 3;
}

export interface RecentFileEntry {
  /** Absolute path as returned by the desktop bridge. */
  readonly filePath: string;
  /** File name shown in the UI (basename of filePath at record time). */
  readonly name: string;
  /** Epoch ms of the last successful open. */
  readonly lastOpenedAt: number;
}

export interface DocumentStats {
  readonly wordCount: number;
  readonly readingMinutes: number;
  readonly tableCount: number;
  readonly headingCount: number;
  readonly lineCount: number;
}
