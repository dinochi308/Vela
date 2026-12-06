import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { INITIAL_DOCUMENTS } from '../data/mockData';
import type { Translations } from '../i18n/translations';
import type {
  DesktopFilePayload,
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
  MARKDOWN_PICKER_TYPES,
  performSaveAsDocument,
  performSaveDocument,
} from '../utils/fileSave';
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
  const [recentFiles, setRecentFiles] = useState<RecentFileEntry[]>(() =>
    parseRecentFiles(readRecentStorage())
  );

  // Store FileSystemFileHandles for direct overwrite save (Ctrl+S)
  const fileHandlesRef = useRef<Map<string, NativeFileHandle>>(new Map());
  const toastTimerRef = useRef<number | null>(null);
  const isSavingRef = useRef<boolean>(false);
  const recentFilesRef = useRef<RecentFileEntry[]>(recentFiles);

  useEffect(() => {
    recentFilesRef.current = recentFiles;
  }, [recentFiles]);

  const showToast = useCallback((message: string) => {
    setStatusToast(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setStatusToast(null);
      toastTimerRef.current = null;
    }, 2600);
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

  // Desktop Electron bridge: open .md files passed via double-click or CLI
  useEffect(() => {
    const bridge = (window as WindowWithFilePicker).velaDesktop;
    if (!bridge) return;

    void bridge.getInitialFiles().then((list) => {
      if (Array.isArray(list)) {
        list.forEach(ingestDesktopPayload);
      }
    });

    const unsubscribe = bridge.onOpenFile(ingestDesktopPayload);
    return unsubscribe;
  }, [ingestDesktopPayload]);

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
      const files = Array.from(fileList).filter((f) => isMarkdownFile(f.name));
      if (files.length === 0) {
        showToast(t.toastInvalidFile);
        return;
      }

      const loaded: MarkdownDocument[] = await Promise.all(
        files.map(async (file) => {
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
      showToast(t.toastLoaded(loaded.length));
    },
    [showToast, t]
  );

  // Open local files via File System Access API (enables direct overwrite save)
  // Returns true if handled natively, false if caller should trigger <input type="file">
  const openLocalWithFilePicker = useCallback(async (): Promise<boolean> => {
    const win = window as WindowWithFilePicker;
    if (typeof win.showOpenFilePicker !== 'function') {
      return false;
    }

    try {
      const handles = await win.showOpenFilePicker({
        multiple: true,
        types: MARKDOWN_PICKER_TYPES,
      });

      if (!handles || handles.length === 0) return true;

      const loaded: MarkdownDocument[] = [];
      for (const handle of handles) {
        const file = await handle.getFile();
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

      if (loaded.length === 0) {
        showToast(t.toastInvalidFile);
        return true;
      }

      setDocuments((prev) => {
        const incomingNames = new Set(loaded.map((d) => d.name));
        const remaining = prev.filter((d) => !incomingNames.has(d.name));
        return [...remaining, ...loaded];
      });
      setActiveId(loaded[loaded.length - 1].id);
      showToast(t.toastLoaded(loaded.length));
      return true;
    } catch (err) {
      // User cancelled picker — do not fall back to second dialog
      if (isAbortError(err)) {
        return true;
      }
      return false;
    }
  }, [showToast, t]);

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
    resetSamples,
    statusToast,
    recentFiles,
    openRecentFile,
    removeRecentFileEntry,
    clearRecentFileEntries,
    restoreRecentFile,
  };
}
