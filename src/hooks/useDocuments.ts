import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { INITIAL_DOCUMENTS } from '../data/mockData';
import type { Translations } from '../i18n/translations';
import type {
  DesktopFilePayload,
  DesktopPdfDescriptor,
  MarkdownDocument,
  NativeFileHandle,
  RecentFileEntry,
  WindowWithFilePicker,
} from '../types/document';
import {
  applySavedDocumentUpdate,
  formatTimestamp,
  isAbortError,
  isSameFilePath,
  OPEN_PICKER_TYPES,
  performSaveAsDocument,
  performSaveDocument,
} from '../utils/fileSave';
import { isPdfFileName, resolveUniqueMarkdownName } from '../utils/pdfOutputName';
import { PdfConversionError } from '../utils/pdfToMarkdownCore';
import {
  clearDocumentStorage,
  readStorageWithMigration,
  STORAGE_KEYS,
} from '../utils/storageMigration';
import {
  addRecentFile,
  clearRecentFiles,
  findRecentFile,
  parseRecentFiles,
  RECENT_FILES_STORAGE_KEY,
  removeRecentFile,
  serializeRecentFiles,
} from '../utils/recentFiles';
import { applyTabRename } from '../utils/tabRename';
import { reorderTabById } from '../utils/tabReorder';
import {
  autoSaveAllBeforeUpdate,
  mergeRecoveredDrafts,
  UPDATE_DRAFTS_STORAGE_KEY,
  type AutoSaveBeforeUpdateResult,
  type RecoveryDraft,
} from '../utils/updateAutoSave';

const TABS_STORAGE_KEY = STORAGE_KEYS.tabs.key;
const ACTIVE_STORAGE_KEY = STORAGE_KEYS.activeTab.key;
const LEGACY_TABS_STORAGE_KEY = STORAGE_KEYS.tabs.legacyKey;
const LEGACY_ACTIVE_STORAGE_KEY = STORAGE_KEYS.activeTab.legacyKey;
const MAX_PERSIST_BYTES = 2 * 1024 * 1024; // 2 MB guard for localStorage

const isMarkdownFile = (fileName: string): boolean => {
  const lower = fileName.toLowerCase();
  return lower.endsWith('.md') || lower.endsWith('.markdown') || lower.endsWith('.mdx') || lower.endsWith('.txt');
};

const NEW_TAB_TEMPLATE = `# Untitled Document

在此輸入 Markdown 內容，或切換至 **Split** 模式即時預覽表格：

| 欄位 A | 欄位 B | 數值 | 狀態 |
| :--- | :--- | ---: | :---: |
| 項目一 | 範例說明 | 100 | Active |
| 項目二 | 範例說明 | 250 | Draft |
`;

function isDesktopApp(): boolean {
  return Boolean((window as WindowWithFilePicker).velaDesktop);
}

function readRecentStorage(): string | null {
  try {
    return window.localStorage.getItem(RECENT_FILES_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeRecentStorage(list: readonly RecentFileEntry[]): void {
  try {
    window.localStorage.setItem(RECENT_FILES_STORAGE_KEY, serializeRecentFiles(list));
  } catch {
    // Ignore quota errors
  }
}

function loadPersistedTabs(): MarkdownDocument[] {
  try {
    const raw = readStorageWithMigration(TABS_STORAGE_KEY, LEGACY_TABS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        return parsed as MarkdownDocument[];
      }
    }
  } catch {
    // Fallback below
  }
  // In the installed desktop app, start completely clean with zero demo tabs.
  return isDesktopApp() ? [] : [...INITIAL_DOCUMENTS];
}

function loadPersistedActiveId(docs: readonly MarkdownDocument[]): string {
  try {
    const saved = readStorageWithMigration(ACTIVE_STORAGE_KEY, LEGACY_ACTIVE_STORAGE_KEY);
    if (saved && docs.some((d) => d.id === saved)) return saved;
  } catch {
    // Ignore storage errors
  }
  return docs[0]?.id ?? '';
}

export function useDocuments(t: Translations) {
  const [documents, setDocuments] = useState<MarkdownDocument[]>(() => loadPersistedTabs());
  const [activeId, setActiveId] = useState<string>(() => loadPersistedActiveId(documents));
  const [untitledCount, setUntitledCount] = useState<number>(1);
  const [statusToast, setStatusToast] = useState<string | null>(null);
  const [pdfConversionStatus, setPdfConversionStatus] = useState<string | null>(null);
  const [recentFiles, setRecentFiles] = useState<RecentFileEntry[]>(() =>
    parseRecentFiles(readRecentStorage())
  );

  // Store FileSystemFileHandles for direct overwrite save (Ctrl+S)
  const fileHandlesRef = useRef<Map<string, NativeFileHandle>>(new Map());
  const toastTimerRef = useRef<number | null>(null);
  const isSavingRef = useRef<boolean>(false);
  const recentFilesRef = useRef<RecentFileEntry[]>(recentFiles);
  const documentsRef = useRef<MarkdownDocument[]>(documents);

  useEffect(() => {
    recentFilesRef.current = recentFiles;
  }, [recentFiles]);

  useEffect(() => {
    documentsRef.current = documents;
  }, [documents]);

  const showToast = useCallback((message: string, durationMs: number = 2600) => {
    setStatusToast(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setStatusToast(null);
      toastTimerRef.current = null;
    }, durationMs);
  }, []);

  const recordRecentOpen = useCallback((filePath: string, name: string) => {
    const next = addRecentFile(recentFilesRef.current, {
      filePath,
      name,
      lastOpenedAt: Date.now(),
    });
    recentFilesRef.current = next;
    setRecentFiles(next);
    writeRecentStorage(next);
  }, []);

  const ingestDesktopPayload = useCallback(
    (payload: DesktopFilePayload) => {
      const doc: MarkdownDocument = {
        id: `desktop-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        name: payload.name,
        folder: payload.folder,
        content: payload.content,
        sizeBytes: payload.sizeBytes,
        lastModified: formatTimestamp(payload.lastModifiedMs || Date.now()),
        filePath: payload.filePath,
        isSample: false,
        isDirty: false,
      };
      setDocuments((prev) => {
        const remaining = prev.filter((d) => !isSameFilePath(d.filePath, payload.filePath));
        return [...remaining, doc];
      });
      setActiveId(doc.id);
      if (payload.filePath) {
        recordRecentOpen(payload.filePath, payload.name);
      }
    },
    [recordRecentOpen]
  );

  const formatPdfError = useCallback(
    (fileName: string, err: unknown): string => {
      if (err instanceof PdfConversionError) {
        switch (err.code) {
          case 'NO_TEXT_LAYER':
            return t.pdfErrorNoText(fileName);
          case 'PASSWORD_REQUIRED':
            return t.pdfErrorPassword(fileName);
          case 'CORRUPTED_PDF':
            return t.pdfErrorCorrupted(fileName);
          default:
            return t.pdfErrorGeneric(fileName, err.message);
        }
      }
      const msg = err instanceof Error ? err.message : String(err);
      return t.pdfErrorGeneric(fileName, msg);
    },
    [t]
  );

  /**
   * Convert a single PDF's raw bytes into Markdown.
   * - When `sourcePath` is provided in Tauri desktop, atomically writes `name.md`
   *   (or `name (1).md`, ...) into the original PDF's folder and opens it as a tab.
   * - Otherwise opens a new editable tab (and in desktop single-drop mode, offers
   *   Save As without silently overwriting).
   */
  const convertSinglePdf = useCallback(
    async (
      fileName: string,
      bytes: Uint8Array,
      options?: { sourcePath?: string; offerSaveAs?: boolean }
    ): Promise<{ ok: true; savedToDisk: boolean; outputName: string } | { ok: false; error: string }> => {
      try {
        setPdfConversionStatus(t.pdfConvertingStart(fileName));
        const { convertPdfBytesToMarkdown } = await import('../utils/pdfConverter');
        const result = await convertPdfBytesToMarkdown(bytes, {
          onProgress: ({ currentPage, totalPages }) => {
            setPdfConversionStatus(t.pdfConvertingProgress(fileName, currentPage, totalPages));
          },
        });

        const bridge = (window as WindowWithFilePicker).velaDesktop;

        // Desktop path known: write directly to the same folder with auto-numbering
        if (options?.sourcePath && bridge?.writeConvertedMarkdown) {
          const payload = await bridge.writeConvertedMarkdown(options.sourcePath, result.markdown);
          ingestDesktopPayload(payload);
          return { ok: true, savedToDisk: true, outputName: payload.name };
        }

        // Open as a new editable tab with non-colliding display name
        const existingNames = documentsRef.current.map((d) => d.name);
        const mdName = resolveUniqueMarkdownName(fileName, existingNames);
        const byteLength = new TextEncoder().encode(result.markdown).length;
        const docId = `pdf-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        const newDoc: MarkdownDocument = {
          id: docId,
          name: mdName,
          folder: 'local',
          content: result.markdown,
          sizeBytes: byteLength,
          lastModified: formatTimestamp(Date.now()),
          isSample: false,
          isDirty: true,
        };

        setDocuments((prev) => [...prev, newDoc]);
        setActiveId(docId);

        // Desktop drop without OS path: offer Save As dialog so user can pick folder without overwriting
        if (options?.offerSaveAs && bridge?.saveAsFile) {
          const saveRes = await bridge.saveAsFile({
            content: result.markdown,
            defaultName: mdName,
          });
          if (saveRes?.ok && saveRes.filePath) {
            const savedName = saveRes.name || mdName;
            setDocuments((prev) =>
              prev.map((d) =>
                d.id === docId
                  ? {
                      ...d,
                      name: savedName,
                      folder: saveRes.folder || d.folder,
                      filePath: saveRes.filePath,
                      sizeBytes: saveRes.sizeBytes ?? byteLength,
                      lastModified: formatTimestamp(saveRes.lastModifiedMs || Date.now()),
                      isDirty: false,
                    }
                  : d
              )
            );
            recordRecentOpen(saveRes.filePath, savedName);
            return { ok: true, savedToDisk: true, outputName: savedName };
          }
        }

        return { ok: true, savedToDisk: false, outputName: mdName };
      } catch (err) {
        return { ok: false, error: formatPdfError(fileName, err) };
      } finally {
        setPdfConversionStatus(null);
      }
    },
    [formatPdfError, ingestDesktopPayload, recordRecentOpen, t]
  );

  const processPdfBatch = useCallback(
    async (
      items: ReadonlyArray<
        | { kind: 'file'; file: File }
        | { kind: 'desktop'; descriptor: DesktopPdfDescriptor }
      >
    ) => {
      if (items.length === 0) return;
      const bridge = (window as WindowWithFilePicker).velaDesktop;
      let okCount = 0;
      let failCount = 0;
      let lastError = '';
      let lastSavedToDisk = false;
      let lastOutputName = '';

      for (const item of items) {
        if (item.kind === 'desktop') {
          if (!bridge?.readPdfBytes) {
            failCount += 1;
            lastError = t.pdfErrorGeneric(item.descriptor.name);
            continue;
          }
          try {
            const bytes = await bridge.readPdfBytes(item.descriptor.filePath);
            const res = await convertSinglePdf(item.descriptor.name, bytes, {
              sourcePath: item.descriptor.filePath,
            });
            if (res.ok) {
              okCount += 1;
              lastSavedToDisk = res.savedToDisk;
              lastOutputName = res.outputName;
            } else {
              failCount += 1;
              lastError = res.error;
            }
          } catch (err) {
            failCount += 1;
            lastError = formatPdfError(item.descriptor.name, err);
          }
        } else {
          try {
            const buf = await item.file.arrayBuffer();
            const res = await convertSinglePdf(item.file.name, new Uint8Array(buf), {
              offerSaveAs: items.length === 1,
            });
            if (res.ok) {
              okCount += 1;
              lastSavedToDisk = res.savedToDisk;
              lastOutputName = res.outputName;
            } else {
              failCount += 1;
              lastError = res.error;
            }
          } catch (err) {
            failCount += 1;
            lastError = formatPdfError(item.file.name, err);
          }
        }
      }

      if (failCount > 0 && okCount === 0) {
        showToast(lastError, 5000);
      } else if (failCount > 0) {
        showToast(t.pdfConvertedBatch(okCount, failCount), 5000);
      } else if (okCount === 1) {
        showToast(
          lastSavedToDisk
            ? t.pdfConvertedSaved(lastOutputName)
            : t.pdfConvertedTabOnly(lastOutputName),
          3600
        );
      } else if (okCount > 1) {
        showToast(t.toastLoaded(okCount), 3200);
      }
    },
    [convertSinglePdf, formatPdfError, showToast, t]
  );

  // Desktop bridge: open .md and .pdf files passed via double-click or CLI
  useEffect(() => {
    const bridge = (window as WindowWithFilePicker).velaDesktop;
    if (!bridge) return;

    void bridge.getInitialFiles().then((list) => {
      if (Array.isArray(list)) {
        list.forEach(ingestDesktopPayload);
      }
    });

    if (bridge.getInitialPdfs) {
      void bridge.getInitialPdfs().then((pdfs) => {
        if (Array.isArray(pdfs) && pdfs.length > 0) {
          void processPdfBatch(pdfs.map((descriptor) => ({ kind: 'desktop', descriptor })));
        }
      });
    }

    const unsubscribeMd = bridge.onOpenFile(ingestDesktopPayload);
    const unsubscribePdf = bridge.onOpenPdf
      ? bridge.onOpenPdf((descriptor) => {
          void processPdfBatch([{ kind: 'desktop', descriptor }]);
        })
      : () => {};

    return () => {
      unsubscribeMd();
      unsubscribePdf();
    };
  }, [ingestDesktopPayload, processPdfBatch]);

  // Recover any untitled drafts snapshotted before an auto-update restart.
  useEffect(() => {
    let active = true;
    const bridge = (window as WindowWithFilePicker).velaDesktop;

    const loadDrafts = async (): Promise<RecoveryDraft[]> => {
      if (bridge?.loadUpdateDrafts) {
        try {
          const fromDisk = await bridge.loadUpdateDrafts();
          if (Array.isArray(fromDisk) && fromDisk.length > 0) {
            return fromDisk;
          }
        } catch {
          // Fall through to localStorage check
        }
      }
      try {
        const raw = window.localStorage.getItem(UPDATE_DRAFTS_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as unknown;
          if (Array.isArray(parsed)) return parsed as RecoveryDraft[];
        }
      } catch {
        // Ignore corrupted draft JSON
      }
      return [];
    };

    void loadDrafts().then((drafts) => {
      if (!active || drafts.length === 0) return;
      let recovered = 0;
      setDocuments((prev) => {
        const merged = mergeRecoveredDrafts(prev, drafts);
        recovered = merged.recoveredCount;
        return merged.documents;
      });
      if (recovered > 0) {
        setActiveId((prevActive) => prevActive || drafts[0].id);
        showToast(t.updateRecoveredDrafts(recovered), 4000);
      }
      if (bridge?.clearUpdateDrafts) {
        void bridge.clearUpdateDrafts().catch(() => {});
      }
      try {
        window.localStorage.removeItem(UPDATE_DRAFTS_STORAGE_KEY);
      } catch {
        // Ignore storage errors
      }
    });

    return () => {
      active = false;
    };
    // Run once on startup.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const removeRecentFileEntry = useCallback((filePath: string): RecentFileEntry | null => {
    const result = removeRecentFile(recentFilesRef.current, filePath);
    recentFilesRef.current = result.list;
    setRecentFiles(result.list);
    writeRecentStorage(result.list);
    return result.removed;
  }, []);

  const clearRecentFileEntries = useCallback(() => {
    const emptied = clearRecentFiles();
    recentFilesRef.current = emptied;
    setRecentFiles(emptied);
    writeRecentStorage(emptied);
  }, []);

  // Re-insert a previously removed entry (undo), keeping its original time.
  const restoreRecentFile = useCallback((entry: RecentFileEntry) => {
    const next = addRecentFile(recentFilesRef.current, entry);
    recentFilesRef.current = next;
    setRecentFiles(next);
    writeRecentStorage(next);
  }, []);

  // Re-open a file from the recent list via the desktop IPC read path.
  // Returns true when handled (opened, or missing-file toast shown).
  const openRecentFile = useCallback(
    async (filePath: string): Promise<boolean> => {
      const bridge = (window as WindowWithFilePicker).velaDesktop;
      if (!bridge?.readFileByPath) return false;
      const payload = await bridge.readFileByPath(filePath);
      if (!payload) {
        const entry = findRecentFile(recentFilesRef.current, filePath);
        removeRecentFileEntry(filePath);
        showToast(t.toastRecentMissing(entry?.name ?? filePath));
        return true;
      }
      ingestDesktopPayload(payload);
      return true;
    },
    [ingestDesktopPayload, removeRecentFileEntry, showToast, t]
  );

  // Auto-persist tabs & activeId to localStorage
  useEffect(() => {
    try {
      const serialized = JSON.stringify(documents);
      if (serialized.length <= MAX_PERSIST_BYTES) {
        window.localStorage.setItem(TABS_STORAGE_KEY, serialized);
      }
      window.localStorage.setItem(ACTIVE_STORAGE_KEY, activeId);
    } catch {
      // Ignore quota errors
    }
  }, [documents, activeId]);

  const activeDocument = useMemo<MarkdownDocument | null>(() => {
    return documents.find((doc) => doc.id === activeId) ?? documents[0] ?? null;
  }, [documents, activeId]);

  const loadFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const allFiles = Array.from(fileList);
      const mdFiles = allFiles.filter((f) => isMarkdownFile(f.name));
      const pdfFiles = allFiles.filter((f) => isPdfFileName(f.name));

      if (mdFiles.length === 0 && pdfFiles.length === 0) {
        showToast(t.toastInvalidFile);
        return;
      }

      if (mdFiles.length > 0) {
        const loaded: MarkdownDocument[] = await Promise.all(
          mdFiles.map(async (file) => {
            const text = await file.text();
            return {
              id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
              name: file.name,
              folder: 'local',
              content: text,
              sizeBytes: file.size,
              lastModified: formatTimestamp(file.lastModified || Date.now()),
              isSample: false,
            };
          })
        );

        setDocuments((prev) => {
          const incomingNames = new Set(loaded.map((d) => d.name));
          const remaining = prev.filter((d) => !incomingNames.has(d.name));
          return [...remaining, ...loaded];
        });

        setActiveId(loaded[loaded.length - 1].id);
        if (pdfFiles.length === 0) {
          showToast(t.toastLoaded(loaded.length));
        }
      }

      if (pdfFiles.length > 0) {
        await processPdfBatch(pdfFiles.map((file) => ({ kind: 'file', file })));
      }
    },
    [processPdfBatch, showToast, t]
  );

  // Open local files via Tauri native dialog (desktop) or File System Access API (web)
  // Returns true if handled natively, false if caller should trigger <input type="file">
  const openLocalWithFilePicker = useCallback(async (): Promise<boolean> => {
    const win = window as WindowWithFilePicker;

    // 1. Tauri desktop native dialog (gives full paths so PDF -> .md writes to same folder)
    if (win.velaDesktop?.pickOpenFiles) {
      try {
        const picked = await win.velaDesktop.pickOpenFiles();
        if (picked.canceled) return true;
        if (picked.markdownFiles.length === 0 && picked.pdfFiles.length === 0) {
          showToast(t.toastInvalidFile);
          return true;
        }
        picked.markdownFiles.forEach(ingestDesktopPayload);
        if (picked.markdownFiles.length > 0 && picked.pdfFiles.length === 0) {
          showToast(t.toastLoaded(picked.markdownFiles.length));
        }
        if (picked.pdfFiles.length > 0) {
          await processPdfBatch(
            picked.pdfFiles.map((descriptor) => ({ kind: 'desktop', descriptor }))
          );
        }
        return true;
      } catch {
        return false;
      }
    }

    // 2. Browser File System Access API
    if (typeof win.showOpenFilePicker !== 'function') {
      return false;
    }

    try {
      const handles = await win.showOpenFilePicker({
        multiple: true,
        types: OPEN_PICKER_TYPES,
      });

      if (!handles || handles.length === 0) return true;

      const loaded: MarkdownDocument[] = [];
      const pdfFiles: File[] = [];
      for (const handle of handles) {
        const file = await handle.getFile();
        if (isPdfFileName(file.name)) {
          pdfFiles.push(file);
          continue;
        }
        if (!isMarkdownFile(file.name)) continue;
        const text = await file.text();
        const id = `handle-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        fileHandlesRef.current.set(id, handle);
        loaded.push({
          id,
          name: file.name,
          folder: 'local',
          content: text,
          sizeBytes: file.size,
          lastModified: formatTimestamp(file.lastModified || Date.now()),
          isSample: false,
        });
      }

      if (loaded.length === 0 && pdfFiles.length === 0) {
        showToast(t.toastInvalidFile);
        return true;
      }

      if (loaded.length > 0) {
        setDocuments((prev) => {
          const incomingNames = new Set(loaded.map((d) => d.name));
          const remaining = prev.filter((d) => !incomingNames.has(d.name));
          return [...remaining, ...loaded];
        });
        setActiveId(loaded[loaded.length - 1].id);
        if (pdfFiles.length === 0) {
          showToast(t.toastLoaded(loaded.length));
        }
      }

      if (pdfFiles.length > 0) {
        await processPdfBatch(pdfFiles.map((file) => ({ kind: 'file', file })));
      }
      return true;
    } catch (err) {
      // User cancelled picker — do not fall back to second dialog
      if (isAbortError(err)) {
        return true;
      }
      return false;
    }
  }, [ingestDesktopPayload, processPdfBatch, showToast, t]);

  const createNewTab = useCallback(() => {
    const name = `untitled-${untitledCount}.md`;
    const doc: MarkdownDocument = {
      id: `untitled-${Date.now()}`,
      name,
      folder: 'local',
      content: NEW_TAB_TEMPLATE,
      sizeBytes: new TextEncoder().encode(NEW_TAB_TEMPLATE).length,
      lastModified: formatTimestamp(Date.now()),
      isSample: false,
    };
    setDocuments((prev) => [...prev, doc]);
    setActiveId(doc.id);
    setUntitledCount((n) => n + 1);
  }, [untitledCount]);

  const updateActiveContent = useCallback(
    (nextContent: string, options?: { isDirty?: boolean }) => {
      if (!activeDocument) return;
      const bytes = new TextEncoder().encode(nextContent).length;
      const now = formatTimestamp(Date.now());
      const nextDirty = options?.isDirty ?? true;
      setDocuments((prev) =>
        prev.map((doc) =>
          doc.id === activeDocument.id
            ? { ...doc, content: nextContent, sizeBytes: bytes, lastModified: now, isDirty: nextDirty }
            : doc
        )
      );
    },
    [activeDocument]
  );

  const renameTab = useCallback((id: string, nextDisplayName: string) => {
    setDocuments((prev) => applyTabRename(prev, id, nextDisplayName));
  }, []);

  // Drag-and-drop / keyboard tab reordering, keyed by doc.id. Order is
  // persisted by the existing auto-persist effect on `documents`.
  const moveTab = useCallback(
    (sourceId: string, targetId: string, placeBefore: boolean) => {
      setDocuments((prev) => reorderTabById(prev, sourceId, targetId, placeBefore));
    },
    []
  );

  const closeTab = useCallback(
    (id: string) => {
      fileHandlesRef.current.delete(id);
      setDocuments((prev) => {
        const idx = prev.findIndex((doc) => doc.id === id);
        const next = prev.filter((doc) => doc.id !== id);
        if (activeId === id) {
          const fallback = next[Math.min(idx, next.length - 1)];
          setActiveId(fallback?.id ?? '');
        }
        return next;
      });
    },
    [activeId]
  );

  const saveActiveDocument = useCallback(async () => {
    if (!activeDocument || isSavingRef.current) return;
    isSavingRef.current = true;
    const savedContent = activeDocument.content;

    try {
      const win = window as WindowWithFilePicker;
      const result = await performSaveDocument({
        doc: activeDocument,
        bridge: win.velaDesktop,
        fileHandles: fileHandlesRef.current,
        t,
      });

      if (result.updatedDoc) {
        const updated = result.updatedDoc;
        setDocuments((prev) =>
          applySavedDocumentUpdate(prev, updated, savedContent, fileHandlesRef.current)
        );
      }
      if (result.toast) {
        showToast(result.toast);
      }
    } finally {
      isSavingRef.current = false;
    }
  }, [activeDocument, showToast, t]);

  const saveAsActiveDocument = useCallback(async () => {
    if (!activeDocument || isSavingRef.current) return;
    isSavingRef.current = true;
    const savedContent = activeDocument.content;

    try {
      const win = window as WindowWithFilePicker;
      const result = await performSaveAsDocument({
        doc: activeDocument,
        bridge: win.velaDesktop,
        showSaveFilePicker: win.showSaveFilePicker?.bind(win),
        fileHandles: fileHandlesRef.current,
        t,
      });

      if (result.canceled) {
        return;
      }

      if (result.updatedDoc) {
        const updated = result.updatedDoc;
        setDocuments((prev) =>
          applySavedDocumentUpdate(prev, updated, savedContent, fileHandlesRef.current)
        );
      }
      if (result.toast) {
        showToast(result.toast);
      }
    } finally {
      isSavingRef.current = false;
    }
  }, [activeDocument, showToast, t]);

  const autoSaveForUpdate = useCallback(async (): Promise<AutoSaveBeforeUpdateResult> => {
    const win = window as WindowWithFilePicker;
    const bridge = win.velaDesktop;
    const currentDocs = documentsRef.current;

    const persistDrafts = async (
      drafts: readonly RecoveryDraft[]
    ): Promise<{ ok: boolean; error?: string }> => {
      if (bridge?.saveUpdateDrafts) {
        return bridge.saveUpdateDrafts(drafts);
      }
      try {
        if (drafts.length === 0) {
          window.localStorage.removeItem(UPDATE_DRAFTS_STORAGE_KEY);
        } else {
          window.localStorage.setItem(UPDATE_DRAFTS_STORAGE_KEY, JSON.stringify(drafts));
        }
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    };

    const result = await autoSaveAllBeforeUpdate({
      documents: currentDocs,
      saveFile: bridge?.saveFile,
      fileHandles: fileHandlesRef.current,
      persistDrafts,
      flushTabStorage: () => {
        const serialized = JSON.stringify(documentsRef.current);
        if (serialized.length <= MAX_PERSIST_BYTES) {
          window.localStorage.setItem(TABS_STORAGE_KEY, serialized);
        }
        window.localStorage.setItem(ACTIVE_STORAGE_KEY, activeId);
      },
    });

    if (result.savedDocIds.length > 0) {
      const savedSet = new Set(result.savedDocIds);
      setDocuments((prev) =>
        prev.map((doc) => (savedSet.has(doc.id) ? { ...doc, isDirty: false } : doc))
      );
    }

    return result;
  }, [activeId]);

  const resetSamples = useCallback(() => {
    fileHandlesRef.current.clear();
    const fresh = [...INITIAL_DOCUMENTS];
    setDocuments(fresh);
    setActiveId(fresh[0].id);
    clearDocumentStorage();
    showToast(t.toastResetSamples);
  }, [showToast, t]);

  return {
    documents,
    activeDocument,
    activeId,
    setActiveId,
    loadFiles,
    openLocalWithFilePicker,
    createNewTab,
    updateActiveContent,
    renameTab,
    moveTab,
    closeTab,
    saveActiveDocument,
    saveAsActiveDocument,
    autoSaveForUpdate,
    resetSamples,
    statusToast,
    pdfConversionStatus,
    recentFiles,
    openRecentFile,
    removeRecentFileEntry,
    clearRecentFileEntries,
    restoreRecentFile,
  };
}
