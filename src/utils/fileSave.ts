import { sanitizeFileName } from './sanitizeFileName.ts';
import type { Translations } from '../i18n/translations';
import type {
  FilePickerAcceptType,
  MarkdownDocument,
  NativeFileHandle,
  VelaDesktopBridge,
} from '../types/document';

export { sanitizeFileName };

export function isWindowsPlatform(): boolean {
  const proc = (globalThis as { process?: { platform?: string } }).process;
  if (proc?.platform) {
    return proc.platform === 'win32';
  }
  if (typeof navigator !== 'undefined') {
    const platform =
      (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform ||
      navigator.platform ||
      navigator.userAgent ||
      '';
    return /win/i.test(platform);
  }
  return false;
}

export function isSameFilePath(
  a: string | undefined,
  b: string | undefined,
  caseInsensitive: boolean = isWindowsPlatform()
): boolean {
  if (!a || !b) return false;
  return caseInsensitive ? a.toLowerCase() === b.toLowerCase() : a === b;
}

export function applySavedDocumentUpdate(
  prevDocs: readonly MarkdownDocument[],
  updatedDoc: MarkdownDocument,
  savedContent: string,
  fileHandles?: Map<string, NativeFileHandle>,
  caseInsensitive: boolean = isWindowsPlatform()
): MarkdownDocument[] {
  const nextDocs: MarkdownDocument[] = [];

  for (const doc of prevDocs) {
    if (doc.id === updatedDoc.id) {
      const contentUnchanged = doc.content === savedContent;
      const { displayName: _prevDisplayName, ...docWithoutDisplayName } = doc;
      nextDocs.push({
        ...docWithoutDisplayName,
        ...(updatedDoc.displayName !== undefined ? { displayName: updatedDoc.displayName } : {}),
        name: updatedDoc.name,
        folder: updatedDoc.folder,
        filePath: updatedDoc.filePath,
        isSample: updatedDoc.isSample,
        sizeBytes: contentUnchanged ? updatedDoc.sizeBytes : doc.sizeBytes,
        lastModified: contentUnchanged ? updatedDoc.lastModified : doc.lastModified,
        isDirty: contentUnchanged ? false : doc.isDirty,
      });
      continue;
    }

    if (
      updatedDoc.filePath &&
      doc.filePath &&
      isSameFilePath(doc.filePath, updatedDoc.filePath, caseInsensitive)
    ) {
      fileHandles?.delete(doc.id);
      continue;
    }

    nextDocs.push(doc);
  }

  return nextDocs;
}

export const MARKDOWN_PICKER_TYPES: FilePickerAcceptType[] = [
  {
    description: 'Markdown Files',
    accept: {
      'text/markdown': ['.md', '.markdown', '.mdx'],
      'text/plain': ['.txt'],
    },
  },
];

export const OPEN_PICKER_TYPES: FilePickerAcceptType[] = [
  {
    description: 'Markdown & PDF Files',
    accept: {
      'text/markdown': ['.md', '.markdown', '.mdx'],
      'text/plain': ['.txt'],
      'application/pdf': ['.pdf'],
    },
  },
  ...MARKDOWN_PICKER_TYPES,
  {
    description: 'PDF Files',
    accept: {
      'application/pdf': ['.pdf'],
    },
  },
];

export function formatTimestamp(epochMs: number): string {
  const d = new Date(epochMs);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function isAbortError(err: unknown): boolean {
  if (typeof DOMException !== 'undefined' && err instanceof DOMException && err.name === 'AbortError') {
    return true;
  }
  if (err instanceof Error && err.name === 'AbortError') {
    return true;
  }
  return (
    typeof err === 'object' &&
    err !== null &&
    'name' in err &&
    (err as { name?: unknown }).name === 'AbortError'
  );
}

export function triggerBrowserDownload(fileName: string, content: string): void {
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export interface SaveActionResult {
  readonly saved: boolean;
  readonly canceled: boolean;
  readonly updatedDoc?: MarkdownDocument;
  readonly toast?: string;
}

export interface SaveDocumentDeps {
  readonly doc: MarkdownDocument;
  readonly bridge?: VelaDesktopBridge;
  readonly fileHandles: Map<string, NativeFileHandle>;
  readonly triggerDownload?: (fileName: string, content: string) => void;
  readonly t: Translations;
  readonly nowMs?: () => number;
}

export async function performSaveDocument({
  doc,
  bridge,
  fileHandles,
  triggerDownload = triggerBrowserDownload,
  t,
  nowMs = Date.now,
}: SaveDocumentDeps): Promise<SaveActionResult> {
  const byteLength = new TextEncoder().encode(doc.content).length;

  // 1. Electron desktop direct overwrite save
  if (bridge && doc.filePath) {
    try {
      const res = await bridge.saveFile(doc.filePath, doc.content);
      if (res && res.ok) {
        return {
          saved: true,
          canceled: false,
          updatedDoc: {
            ...doc,
            sizeBytes: byteLength,
            lastModified: formatTimestamp(nowMs()),
            isDirty: false,
          },
          toast: t.toastSavedDirect(doc.name),
        };
      }
      return {
        saved: false,
        canceled: false,
        toast: t.toastSaveFailed(res?.error),
      };
    } catch (err) {
      return {
        saved: false,
        canceled: false,
        toast: t.toastSaveFailed(err instanceof Error ? err.message : String(err)),
      };
    }
  }

  // 2. Browser File System Access API direct overwrite
  const handle = fileHandles.get(doc.id);
  if (handle) {
    try {
      const writable = await handle.createWritable();
      await writable.write(doc.content);
      await writable.close();
      return {
        saved: true,
        canceled: false,
        updatedDoc: {
          ...doc,
          sizeBytes: byteLength,
          lastModified: formatTimestamp(nowMs()),
          isDirty: false,
        },
        toast: t.toastSavedDirect(doc.name),
      };
    } catch {
      // Fall through to standard download if permission was revoked
    }
  }

  // 3. Standard browser download fallback
  const downloadName = sanitizeFileName(doc.name);
  triggerDownload(downloadName, doc.content);
  return {
    saved: true,
    canceled: false,
    updatedDoc: {
      ...doc,
      isDirty: false,
    },
    toast: t.toastSaved(downloadName),
  };
}

export interface SaveAsDocumentDeps {
  readonly doc: MarkdownDocument;
  readonly bridge?: VelaDesktopBridge;
  readonly showSaveFilePicker?: (options?: {
    suggestedName?: string;
    types?: FilePickerAcceptType[];
  }) => Promise<NativeFileHandle>;
  readonly fileHandles: Map<string, NativeFileHandle>;
  readonly triggerDownload?: (fileName: string, content: string) => void;
  readonly t: Translations;
  readonly nowMs?: () => number;
}

export async function performSaveAsDocument({
  doc,
  bridge,
  showSaveFilePicker,
  fileHandles,
  triggerDownload = triggerBrowserDownload,
  t,
  nowMs = Date.now,
}: SaveAsDocumentDeps): Promise<SaveActionResult> {
  const byteLength = new TextEncoder().encode(doc.content).length;

  // 1. Electron desktop Save As dialog
  if (bridge?.saveAsFile) {
    try {
      const safeDefaultName = sanitizeFileName(doc.name);
      const res = await bridge.saveAsFile({
        content: doc.content,
        defaultName: safeDefaultName,
        currentFilePath: doc.filePath,
      });

      if (res?.canceled) {
        return { saved: false, canceled: true };
      }

      if (res?.ok && res.filePath) {
        fileHandles.delete(doc.id);
        const nextName = res.name || safeDefaultName;
        const { displayName: _clearedDisplayName, ...docWithoutDisplayName } = doc;
        return {
          saved: true,
          canceled: false,
          updatedDoc: {
            ...docWithoutDisplayName,
            name: nextName,
            folder: res.folder || doc.folder,
            filePath: res.filePath,
            sizeBytes: res.sizeBytes ?? byteLength,
            lastModified: formatTimestamp(res.lastModifiedMs || nowMs()),
            isSample: false,
            isDirty: false,
          },
          toast: t.toastSavedAs(nextName),
        };
      }

      return {
        saved: false,
        canceled: false,
        toast: t.toastSaveAsFailed(res?.error),
      };
    } catch (err) {
      return {
        saved: false,
        canceled: false,
        toast: t.toastSaveAsFailed(err instanceof Error ? err.message : String(err)),
      };
    }
  }

  // 2. Web File System Access API showSaveFilePicker
  if (typeof showSaveFilePicker === 'function') {
    try {
      const handle = await showSaveFilePicker({
        suggestedName: sanitizeFileName(doc.name),
        types: MARKDOWN_PICKER_TYPES,
      });

      const writable = await handle.createWritable();
      await writable.write(doc.content);
      await writable.close();

      fileHandles.set(doc.id, handle);
      const nextName = handle.name || sanitizeFileName(doc.name);

      const { displayName: _clearedDisplayName, ...docWithoutDisplayName } = doc;

      return {
        saved: true,
        canceled: false,
        updatedDoc: {
          ...docWithoutDisplayName,
          name: nextName,
          folder: 'local',
          filePath: undefined,
          sizeBytes: byteLength,
          lastModified: formatTimestamp(nowMs()),
          isSample: false,
          isDirty: false,
        },
        toast: t.toastSavedAs(nextName),
      };
    } catch (err) {
      if (isAbortError(err)) {
        return { saved: false, canceled: true };
      }
      return {
        saved: false,
        canceled: false,
        toast: t.toastSaveAsFailed(err instanceof Error ? err.message : String(err)),
      };
    }
  }

  // 3. Browser fallback when showSaveFilePicker is unsupported
  const downloadName = sanitizeFileName(doc.name);
  triggerDownload(downloadName, doc.content);
  return {
    saved: true,
    canceled: false,
    updatedDoc: {
      ...doc,
      isDirty: false,
    },
    toast: t.toastSavedAsFallback(downloadName),
  };
}
