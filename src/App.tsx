import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FolderOpen, Upload } from 'lucide-react';
import { FindBar } from './components/FindBar';
import { MarkdownViewer } from './components/MarkdownViewer';
import { QuickFindModal } from './components/QuickFindModal';
import { RawEditor } from './components/RawEditor';
import { ReplaceModal } from './components/ReplaceModal';
import { StatusBar } from './components/StatusBar';
import { TabBar } from './components/TabBar';
import { TocSidebar } from './components/TocSidebar';
import { TopBar } from './components/TopBar';
import { UpdateProgressCard } from './components/UpdateProgressCard';
import { UpdateToast } from './components/UpdateToast';
import { VelaLogo } from './components/VelaLogo';
import { ChristmasEmptyArt } from './components/VelaLogoChristmas';
import { WhatsNewModal } from './components/WhatsNewModal';
import { useDocuments } from './hooks/useDocuments';
import { useOutline } from './hooks/useOutline';
import { getDefaultFontSizeForStyle, usePreferences } from './hooks/usePreferences';
import { useUpdateChecker } from './hooks/useUpdateChecker';
import type { ViewMode } from './types/document';
import { applyWindowTitle } from './utils/windowTitle';
import { readStorageWithMigration, STORAGE_KEYS } from './utils/storageMigration';
import {
  acquireWhatsNewLock,
  markWhatsNewShown,
  readSeenWhatsNewVersion,
  shouldShowWhatsNew,
  WHATS_NEW_CONTENT_REVISION,
} from './utils/whatsNew';
import { pickActiveHeading } from './utils/toc';
import {
  clampTocWidth,
  DEFAULT_TOC_WIDTH,
  readStoredTocWidth,
  writeStoredTocWidth,
} from './utils/tocWidth';
import { getTabDisplayName, isTabRenameInputTarget } from './utils/tabRename';

const FONT_SIZE_STORAGE_KEY = STORAGE_KEYS.fontSize.key;
const LEGACY_FONT_SIZE_STORAGE_KEY = STORAGE_KEYS.fontSize.legacyKey;
const TOC_COLLAPSED_STORAGE_KEY = 'vela-toc-collapsed';

export interface AppProps {
  readonly initialViewMode?: ViewMode;
}

export function App({ initialViewMode = 'preview' }: AppProps) {
  const {
    theme,
    setTheme,
    toggleTheme,
    stylePreset,
    setStylePreset,
    widthMode,
    setWidthMode,
    locale,
    setLocale,
    t,
  } = usePreferences();

  const {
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
  } = useDocuments(t);

  const [viewMode, setViewMode] = useState<ViewMode>(initialViewMode);
  const [customFontSize, setCustomFontSize] = useState<number | null>(() => {
    const raw = readStorageWithMigration(
      FONT_SIZE_STORAGE_KEY,
      LEGACY_FONT_SIZE_STORAGE_KEY
    );
    if (raw !== null) {
      const saved = Number(raw);
      if (Number.isFinite(saved) && saved >= 10 && saved <= 28) return saved;
    }
    return null;
  });
  const fontSize = customFontSize ?? getDefaultFontSizeForStyle(stylePreset);

  const adjustFontSize = useCallback(
    (delta: number) => {
      setCustomFontSize((prev) => {
        const base = prev ?? getDefaultFontSizeForStyle(stylePreset);
        const next = Math.round((base + delta) * 2) / 2;
        return Math.min(28, Math.max(10, next));
      });
    },
    [stylePreset]
  );

  const resetFontSize = useCallback(() => {
    setCustomFontSize(null);
    try {
      window.localStorage.removeItem(FONT_SIZE_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }, []);
  const [splitRatio, setSplitRatio] = useState<number>(48);
  const [isResizingSplit, setIsResizingSplit] = useState<boolean>(false);
  const [quickFindOpen, setQuickFindOpen] = useState<boolean>(false);
  const [findBarOpen, setFindBarOpen] = useState<boolean>(false);
  const [replaceOpen, setReplaceOpen] = useState<boolean>(false);
  const [whatsNewVersion, setWhatsNewVersion] = useState<string | null>(null);
  const updateChecker = useUpdateChecker({
    onAutoSaveBeforeRestart: autoSaveForUpdate,
  });
  const [findQuery, setFindQuery] = useState<string>('');
  const [findMatchCount, setFindMatchCount] = useState<number>(0);
  const [activeFindIndex, setActiveFindIndex] = useState<number>(0);
  const [globalDragOver, setGlobalDragOver] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const mainContainerRef = useRef<HTMLElement>(null);
  const viewerScrollRef = useRef<HTMLDivElement>(null);
  const rawTextareaRef = useRef<HTMLTextAreaElement>(null);
  const scrollLockRef = useRef<'raw' | 'preview' | null>(null);
  const scrollLockTimerRef = useRef<number | null>(null);

  const { headings, stats } = useOutline(activeDocument?.content ?? '');

  // TOC sidebar: track which heading is currently in view
  const [activeTocHeadingId, setActiveTocHeadingId] = useState<string | null>(null);
  const tocOffsetsRef = useRef<{ id: string; top: number }[]>([]);
  const tocRafRef = useRef<number | null>(null);

  // Collapsed state persists so the panel remembers itself across sessions.
  const [tocCollapsed, setTocCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(TOC_COLLAPSED_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });

  const toggleTocCollapsed = useCallback(() => {
    setTocCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(TOC_COLLAPSED_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  // Resizable outline sidebar: persisted width, clamped so the content area
  // always stays usable (180–480px, default 208px).
  const [tocWidth, setTocWidth] = useState<number>(() =>
    readStoredTocWidth(window.localStorage)
  );
  const [isResizingToc, setIsResizingToc] = useState<boolean>(false);

  useEffect(() => {
    writeStoredTocWidth(window.localStorage, tocWidth);
  }, [tocWidth]);

  const resetTocWidth = useCallback(() => {
    setTocWidth(DEFAULT_TOC_WIDTH);
  }, []);

  // Pointer-event based sidebar resize. Pointer capture keeps the gesture on
  // the handle even when the cursor leaves it (over content or webview edge).
  const handleTocResizePointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsResizingToc(true);
  }, []);

  const handleTocResizePointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (!isResizingToc) return;
    const container = mainContainerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    if (rect.width <= 0) return;
    setTocWidth(clampTocWidth(e.clientX - rect.left));
  }, [isResizingToc]);

  const handleTocResizePointerEnd = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setIsResizingToc(false);
  }, []);

  // While dragging: col-resize cursor and no text selection anywhere.
  useEffect(() => {
    if (!isResizingToc) return;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    return () => {
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
  }, [isResizingToc]);

  const refreshTocOffsets = useCallback(() => {
    const container = viewerScrollRef.current;
    if (!container || headings.length === 0) {
      tocOffsetsRef.current = [];
      return;
    }
    const containerRect = container.getBoundingClientRect();
    const offsets: { id: string; top: number }[] = [];
    for (const heading of headings) {
      const el = document.getElementById(heading.id);
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      offsets.push({ id: heading.id, top: rect.top - containerRect.top + container.scrollTop });
    }
    tocOffsetsRef.current = offsets;
    // IDs are generated by the same slugify+dedupe pipeline as the renderer
    // (useOutline / MarkdownViewer), so anchors always resolve.
  }, [headings, tocCollapsed, tocWidth]);

  useEffect(() => {
    refreshTocOffsets();
  }, [refreshTocOffsets, activeDocument?.id, viewMode]);

  // rAF-throttled scroll listener — one highlight update per frame, so large
  // documents don't stall the scroll.
  useEffect(() => {
    if (viewMode === 'raw') {
      setActiveTocHeadingId(null);
      return;
    }
    const container = viewerScrollRef.current;
    if (!container) return;

    const updateActive = () => {
      tocRafRef.current = null;
      setActiveTocHeadingId(pickActiveHeading(tocOffsetsRef.current, container.scrollTop));
    };
    const onScroll = () => {
      if (tocRafRef.current !== null) return;
      tocRafRef.current = window.requestAnimationFrame(updateActive);
    };

    updateActive();
    container.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      container.removeEventListener('scroll', onScroll);
      if (tocRafRef.current !== null) {
        window.cancelAnimationFrame(tocRafRef.current);
        tocRafRef.current = null;
      }
    };
  }, [viewMode, activeDocument?.id, refreshTocOffsets]);

  useEffect(() => {
    if (viewerScrollRef.current) {
      viewerScrollRef.current.scrollTop = 0;
    }
    if (rawTextareaRef.current) {
      rawTextareaRef.current.scrollTop = 0;
    }
    setActiveFindIndex(0);
  }, [activeDocument?.id]);

  // Reset active find index when query changes
  useEffect(() => {
    setActiveFindIndex(0);
  }, [findQuery]);

  // In Raw-only mode, count and select matches inside textarea
  useEffect(() => {
    if (viewMode !== 'raw' || !findBarOpen || !activeDocument) return;
    const needle = findQuery.trim().toLowerCase();
    if (!needle) {
      setFindMatchCount(0);
      return;
    }
    const lower = activeDocument.content.toLowerCase();
    const positions: number[] = [];
    let pos = lower.indexOf(needle, 0);
    while (pos !== -1) {
      positions.push(pos);
      pos = lower.indexOf(needle, pos + needle.length);
    }
    setFindMatchCount(positions.length);

    if (positions.length > 0 && rawTextareaRef.current) {
      const idx = ((activeFindIndex % positions.length) + positions.length) % positions.length;
      const start = positions[idx];
      const ta = rawTextareaRef.current;
      ta.setSelectionRange(start, start + needle.length);
      // Scroll approximate line into view
      const linesBefore = activeDocument.content.slice(0, start).split('\n').length;
      const lineHeight = Math.max(12, fontSize - 1) * 1.7;
      ta.scrollTop = Math.max(0, (linesBefore - 4) * lineHeight);
    }
  }, [viewMode, findBarOpen, findQuery, activeFindIndex, activeDocument, fontSize]);

  // Auto update check once per session, shortly after startup (Tauri only).
  useEffect(() => {
    const timer = window.setTimeout(() => updateChecker.check('startup'), 2500);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // What's New: show once per new app version (multi-window lock guarded).
  useEffect(() => {
    const current = __APP_VERSION__;
    try {
      const seen = readSeenWhatsNewVersion(window.localStorage);
      if (
        shouldShowWhatsNew(seen, current, WHATS_NEW_CONTENT_REVISION) &&
        acquireWhatsNewLock(window.localStorage, current, Date.now())
      ) {
        setWhatsNewVersion(current);
      }
    } catch {
      // Storage unavailable — skip the dialog silently.
    }
  }, []);

  const closeWhatsNew = useCallback(() => {
    try {
      markWhatsNewShown(window.localStorage, __APP_VERSION__, WHATS_NEW_CONTENT_REVISION);
    } catch {
      // Ignore storage errors
    }
    setWhatsNewVersion(null);
  }, []);

  const handleApplyReplace = useCallback(
    (nextContent: string) => {
      updateActiveContent(nextContent, { isDirty: true });
    },
    [updateActiveContent]
  );

  // Native window title follows the active document: path + file name under
  // Tauri, document.title fallback elsewhere. Identity changes only when the
  // title-relevant fields change, so ordinary edits don't re-run it.
  const titleDoc = useMemo(() => {
    if (!activeDocument) return null;
    return { name: activeDocument.name, filePath: activeDocument.filePath };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeDocument?.id, activeDocument?.name, activeDocument?.filePath]);

  useEffect(() => {
    applyWindowTitle(titleDoc);
  }, [titleDoc]);

  const handleOpenFilePicker = useCallback(async () => {
    const handled = await openLocalWithFilePicker();
    if (!handled) {
      fileInputRef.current?.click();
    }
  }, [openLocalWithFilePicker]);

  // Persist custom font size only when user explicitly overrides style default
  useEffect(() => {
    if (customFontSize === null) return;
    try {
      window.localStorage.setItem(FONT_SIZE_STORAGE_KEY, String(customFontSize));
    } catch {
      // Ignore storage errors
    }
  }, [customFontSize]);

  // Ctrl + Mouse Wheel to zoom document font size (classic text editor feel)
  useEffect(() => {
    const handleWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      if (e.deltaY < 0) {
        adjustFontSize(1);
      } else if (e.deltaY > 0) {
        adjustFontSize(-1);
      }
    };
    window.addEventListener('wheel', handleWheel, { passive: false });
    return () => window.removeEventListener('wheel', handleWheel);
  }, [adjustFontSize]);

  // Sync window/tab title with active document display name and dirty state
  useEffect(() => {
    if (!activeDocument) {
      document.title = 'Vela';
      return;
    }
    const displayName = getTabDisplayName(activeDocument);
    const dirtyPrefix = activeDocument.isDirty ? '• ' : '';
    document.title = `${dirtyPrefix}${displayName} — Vela`;
  }, [
    activeDocument?.name,
    activeDocument?.displayName,
    activeDocument?.filePath,
    activeDocument?.isDirty,
  ]);

  // Document keyboard shortcuts: Ctrl+O, Ctrl+S, Ctrl+Shift+S, Ctrl+F, Ctrl+K, Ctrl+=/-/0
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.repeat || e.altKey) return;
      if (isTabRenameInputTarget(e.target)) return;
      if (!(e.ctrlKey || e.metaKey)) return;
      const key = e.key.toLowerCase();

      if (key === 'k') {
        e.preventDefault();
        setFindBarOpen(false);
        setQuickFindOpen((prev) => !prev);
      } else if (key === 'f') {
        e.preventDefault();
        setQuickFindOpen(false);
        setFindBarOpen(true);
      } else if (key === 's') {
        e.preventDefault();
        if (e.shiftKey) {
          void saveAsActiveDocument();
        } else {
          void saveActiveDocument();
        }
      } else if (key === 'o') {
        e.preventDefault();
        void handleOpenFilePicker();
      } else if (key === '=' || key === '+') {
        e.preventDefault();
        adjustFontSize(1);
      } else if (key === '-') {
        e.preventDefault();
        adjustFontSize(-1);
      } else if (key === '0') {
        e.preventDefault();
        resetFontSize();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [saveActiveDocument, saveAsActiveDocument, handleOpenFilePicker, adjustFontSize, resetFontSize]);

  // Draggable split-pane divider pointer events
  useEffect(() => {
    if (!isResizingSplit) return;

    const handleMouseMove = (e: MouseEvent) => {
      const container = mainContainerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0) return;
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      setSplitRatio(Math.min(80, Math.max(20, pct)));
    };

    const handleMouseUp = () => {
      setIsResizingSplit(false);
    };

    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isResizingSplit]);

  // Proportional sync scroll in Split mode
  const lockScrollSource = useCallback((source: 'raw' | 'preview') => {
    scrollLockRef.current = source;
    if (scrollLockTimerRef.current !== null) {
      window.clearTimeout(scrollLockTimerRef.current);
    }
    scrollLockTimerRef.current = window.setTimeout(() => {
      scrollLockRef.current = null;
    }, 60);
  }, []);

  const handleRawScrollRatio = useCallback(
    (ratio: number) => {
      if (viewMode !== 'split' || scrollLockRef.current === 'preview') return;
      const previewEl = viewerScrollRef.current;
      if (!previewEl) return;
      lockScrollSource('raw');
      const max = previewEl.scrollHeight - previewEl.clientHeight;
      if (max > 0) {
        previewEl.scrollTop = ratio * max;
      }
    },
    [viewMode, lockScrollSource]
  );

  const handlePreviewScrollRatio = useCallback(
    (ratio: number) => {
      if (viewMode !== 'split' || scrollLockRef.current === 'raw') return;
      const rawEl = rawTextareaRef.current;
      if (!rawEl) return;
      lockScrollSource('preview');
      const max = rawEl.scrollHeight - rawEl.clientHeight;
      if (max > 0) {
        rawEl.scrollTop = ratio * max;
      }
    },
    [viewMode, lockScrollSource]
  );

  const handleJumpToHeading = useCallback((id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, []);

  const handleFileInputChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      if (e.target.files && e.target.files.length > 0) {
        void loadFiles(e.target.files);
        e.target.value = '';
      }
    },
    [loadFiles]
  );

  const handleWindowDragOver = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (e.dataTransfer.types.includes('Files')) {
      setGlobalDragOver(true);
    }
  }, []);

  const handleWindowDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      setGlobalDragOver(false);
      if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        void loadFiles(e.dataTransfer.files);
      }
    },
    [loadFiles]
  );

  const handleFindNext = useCallback(() => {
    if (findMatchCount === 0) return;
    setActiveFindIndex((idx) => (idx + 1) % findMatchCount);
  }, [findMatchCount]);

  const handleFindPrev = useCallback(() => {
    if (findMatchCount === 0) return;
    setActiveFindIndex((idx) => (idx - 1 + findMatchCount) % findMatchCount);
  }, [findMatchCount]);

  return (
    <div
      className="h-[100dvh] w-full flex flex-col bg-surface text-on-surface overflow-hidden relative"
      onDragOver={handleWindowDragOver}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setGlobalDragOver(false);
      }}
      onDrop={handleWindowDrop}
    >
      {/* Hidden native file input fallback */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".md,.markdown,.mdx,.txt,.pdf"
        multiple
        onChange={handleFileInputChange}
        className="hidden"
      />

      {/* Compact utility toolbar */}
      <TopBar
        viewMode={viewMode}
        onChangeViewMode={setViewMode}
        widthMode={widthMode}
        onChangeWidthMode={setWidthMode}
        fontSize={fontSize}
        onDecreaseFont={() => adjustFontSize(-1)}
        onIncreaseFont={() => adjustFontSize(1)}
        onOpenFilePicker={() => void handleOpenFilePicker()}
        onNewTab={createNewTab}
        onSaveFile={() => void saveActiveDocument()}
        onSaveAsFile={() => void saveAsActiveDocument()}
        hasActiveDocument={Boolean(activeDocument)}
        isActiveDirty={Boolean(activeDocument?.isDirty)}
        onOpenQuickFind={() => setQuickFindOpen(true)}
        theme={theme}
        onChangeTheme={setTheme}
        onToggleTheme={toggleTheme}
        stylePreset={stylePreset}
        onChangeStylePreset={setStylePreset}
        locale={locale}
        onChangeLocale={setLocale}
        onResetSamples={resetSamples}
        onOpenReplace={() => setReplaceOpen(true)}
        updateCheckStatus={updateChecker.status}
        updateCheckErrorCode={updateChecker.checkErrorCode}
        availableUpdateVersion={updateChecker.update?.version ?? null}
        onCheckUpdate={() => updateChecker.check('manual')}
        onStartUpdate={updateChecker.startUpdate}
        t={t}
      />

      {/* Classic Horizontal Document Tab Bar */}
      <TabBar
        documents={documents}
        activeId={activeId}
        stylePreset={stylePreset}
        onSelectTab={setActiveId}
        onRenameTab={renameTab}
        onCloseTab={closeTab}
        onNewTab={createNewTab}
        onReorderTab={moveTab}
        t={t}
      />

      {/* Full-Width Document Canvas (Zero Sidebars) */}
      <main
        ref={mainContainerRef}
        className="vela-main-canvas relative flex-1 flex min-h-0 overflow-hidden"
      >
        {/* Left TOC sidebar (Preview / Split only; hidden for heading-less docs) */}
        {activeDocument && viewMode !== 'raw' && headings.length > 0 && (
          <TocSidebar
            headings={headings}
            activeHeadingId={activeTocHeadingId}
            collapsed={tocCollapsed}
            width={tocWidth}
            onToggleCollapsed={toggleTocCollapsed}
            onJumpToHeading={handleJumpToHeading}
            t={t}
          />
        )}

        {/* Vertical resize handle between the outline sidebar and the content.
            Hidden when the sidebar is collapsed or not shown. */}
        {activeDocument && viewMode !== 'raw' && headings.length > 0 && !tocCollapsed && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label={t.tocResizeTitle}
            title={t.tocResizeTitle}
            onPointerDown={handleTocResizePointerDown}
            onPointerMove={handleTocResizePointerMove}
            onPointerUp={handleTocResizePointerEnd}
            onPointerCancel={handleTocResizePointerEnd}
            onDoubleClick={resetTocWidth}
            className={`w-1 flex-shrink-0 cursor-col-resize touch-none transition-colors ${
              isResizingToc ? 'bg-accent' : 'bg-transparent hover:bg-accent/60'
            }`}
          />
        )}

        {/* Floating In-Document Find Bar (Ctrl+F), positioned relative to <main> (Audit #10) */}
        <FindBar
          open={findBarOpen}
          query={findQuery}
          matchCount={findMatchCount}
          activeIndex={activeFindIndex}
          stylePreset={stylePreset}
          onQueryChange={setFindQuery}
          onPrev={handleFindPrev}
          onNext={handleFindNext}
          onClose={() => {
            setFindBarOpen(false);
            setFindQuery('');
          }}
          t={t}
        />

        {!activeDocument ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <div
              className={`max-w-md w-full p-8 border border-outline-variant bg-surface-container-low space-y-5 ${
                stylePreset === 'terminal'
                  ? 'rounded-none'
                  : stylePreset === 'mono'
                    ? 'rounded-[2px]'
                    : 'rounded-lg'
              }`}
            >
              {stylePreset === 'christmas' ? (
                <div className="w-12 h-12 mx-auto text-on-surface-muted">
                  <ChristmasEmptyArt className="w-12 h-12" />
                </div>
              ) : (
                <VelaLogo className="vela-brand-logo w-12 h-12 mx-auto" title={t.appName} />
              )}
              <div className="space-y-1.5">
                <h2 className="text-sm font-headline font-semibold text-on-surface">
                  {t.emptyTitle}
                </h2>
                <p className="text-xs text-on-surface-muted leading-relaxed">
                  {t.emptySubtitlePrefix}{' '}
                  <code className="vela-inline-code">.md</code>{' '}
                  {t.emptySubtitleSuffix}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleOpenFilePicker()}
                  className={`h-8 inline-flex items-center gap-1.5 px-3.5 whitespace-nowrap bg-primary-btn hover:bg-primary-btn-hover text-xs font-medium text-primary-btn-fg transition-colors ${
                    stylePreset === 'terminal'
                      ? 'rounded-none'
                      : stylePreset === 'mono'
                        ? 'rounded-[2px]'
                        : 'rounded-md'
                  }`}
                >
                  <FolderOpen className="w-3.5 h-3.5 flex-shrink-0" strokeWidth={1.5} />
                  <span>{t.openFileBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={createNewTab}
                  className={`h-8 inline-flex items-center gap-1.5 px-3.5 whitespace-nowrap bg-surface-container-high hover:bg-surface-variant border border-outline-variant text-xs font-medium text-on-surface-variant hover:text-on-surface transition-colors ${
                    stylePreset === 'terminal'
                      ? 'rounded-none'
                      : stylePreset === 'mono'
                        ? 'rounded-[2px]'
                        : 'rounded-md'
                  }`}
                >
                  <span>{t.newBlankTabBtn}</span>
                </button>
              </div>
              <div className="pt-3 border-t border-outline-variant flex items-center justify-center gap-4 text-[11px] font-mono text-on-surface-muted">
                <span>Ctrl+O</span>
                <span>·</span>
                <span>Ctrl+K</span>
                <span>·</span>
                <span>Ctrl+F</span>
              </div>
            </div>
          </div>
        ) : (
          <>
            {viewMode === 'raw' && (
              <RawEditor
                fileName={activeDocument.name}
                content={activeDocument.content}
                fontSize={fontSize}
                onChange={updateActiveContent}
                textareaRef={rawTextareaRef}
              />
            )}

            {viewMode === 'preview' && (
              <MarkdownViewer
                document={activeDocument}
                widthMode={widthMode}
                fontSize={fontSize}
                stylePreset={stylePreset}
                stats={stats}
                editable
                onUpdateContent={updateActiveContent}
                scrollContainerRef={viewerScrollRef}
                findQuery={findBarOpen ? findQuery : ''}
                activeFindIndex={activeFindIndex}
                onFindCountChange={setFindMatchCount}
                t={t}
              />
            )}

            {viewMode === 'split' && (
              <>
                <div
                  className="h-full flex min-w-0 overflow-hidden"
                  style={{ width: `${splitRatio}%` }}
                >
                  <RawEditor
                    fileName={activeDocument.name}
                    content={activeDocument.content}
                    fontSize={fontSize}
                    onChange={updateActiveContent}
                    textareaRef={rawTextareaRef}
                    onScrollRatio={handleRawScrollRatio}
                  />
                </div>

                {/* Draggable Split Divider (double-click to reset 50/50) */}
                <div
                  role="separator"
                  aria-orientation="vertical"
                  onMouseDown={() => setIsResizingSplit(true)}
                  onDoubleClick={() => setSplitRatio(50)}
                  title={t.splitDividerTitle}
                  className={`w-1.5 flex-shrink-0 cursor-col-resize border-x border-outline-variant transition-colors ${
                    isResizingSplit
                      ? 'bg-accent'
                      : 'bg-surface-container hover:bg-accent/60'
                  }`}
                />

                <div
                  className="h-full flex min-w-0 overflow-hidden"
                  style={{ width: `${100 - splitRatio}%` }}
                >
                  <MarkdownViewer
                    document={activeDocument}
                    widthMode="wide"
                    fontSize={fontSize}
                    stylePreset={stylePreset}
                    stats={stats}
                    scrollContainerRef={viewerScrollRef}
                    onScrollRatio={handlePreviewScrollRatio}
                    findQuery={findBarOpen ? findQuery : ''}
                    activeFindIndex={activeFindIndex}
                    onFindCountChange={setFindMatchCount}
                    t={t}
                  />
                </div>
              </>
            )}
          </>
        )}
      </main>

      {/* Classic Bottom Status Bar */}
      <StatusBar
        activeDocument={activeDocument}
        stats={stats}
        statusToast={statusToast}
        pdfConversionStatus={pdfConversionStatus}
        stylePreset={stylePreset}
        t={t}
      />

      {/* Global Drag & Drop Overlay */}
      {globalDragOver && (
        <div
          className="fixed inset-0 z-50 bg-surface-dim/85 backdrop-blur-sm flex items-center justify-center p-6"
          onDragLeave={() => setGlobalDragOver(false)}
        >
          <div
            className={`max-w-md w-full border-2 border-dashed border-accent bg-surface-container p-10 text-center space-y-2.5 pointer-events-none ${
              stylePreset === 'terminal'
                ? 'rounded-none'
                : stylePreset === 'mono'
                  ? 'rounded-[2px]'
                  : 'rounded-lg'
            }`}
          >
            <Upload className="w-7 h-7 text-accent mx-auto" strokeWidth={1.5} />
            <p className="text-sm font-headline font-semibold text-on-surface">
              {t.dropOverlayTitle}
            </p>
            <p className="text-xs font-mono text-on-surface-muted">
              {t.dropOverlaySubtitle}
            </p>
          </div>
        </div>
      )}

      {/* Replace dialog (plain-text, current document only) */}
      <ReplaceModal
        open={replaceOpen && Boolean(activeDocument)}
        content={activeDocument?.content ?? ''}
        stylePreset={stylePreset}
        onClose={() => setReplaceOpen(false)}
        onApplyContent={handleApplyReplace}
        t={t}
      />

      {/* Update prompt (user-initiated: clicking Update Now starts in-app update) */}
      {updateChecker.status === 'available' && updateChecker.update && (
        <UpdateToast
          currentVersion={__APP_VERSION__}
          update={updateChecker.update}
          stylePreset={stylePreset}
          onStartUpdate={updateChecker.startUpdate}
          onDismiss={updateChecker.dismiss}
          t={t}
        />
      )}

      {/* Fallback in-app bottom-right progress card when child window is unavailable */}
      {updateChecker.showInlineProgress && updateChecker.progressState && (
        <UpdateProgressCard
          state={updateChecker.progressState}
          stylePreset={stylePreset}
          t={t}
          onRetry={updateChecker.startUpdate}
          onCancel={updateChecker.cancelUpdate}
          onClose={updateChecker.dismiss}
        />
      )}

      {/* What's New dialog (once per new version) */}
      {whatsNewVersion !== null && (
        <WhatsNewModal
          version={whatsNewVersion}
          stylePreset={stylePreset}
          onClose={closeWhatsNew}
          t={t}
        />
      )}

      {/* Quick Find Command Palette (Ctrl+K) */}
      <QuickFindModal
        open={quickFindOpen}
        documents={documents}
        headings={headings}
        recentFiles={recentFiles}
        stylePreset={stylePreset}
        onClose={() => setQuickFindOpen(false)}
        onSelectDocument={setActiveId}
        onJumpToHeading={handleJumpToHeading}
        onOpenRecentFile={(filePath) => void openRecentFile(filePath)}
        onRemoveRecentFile={removeRecentFileEntry}
        onRestoreRecentFile={restoreRecentFile}
        onClearRecentFiles={clearRecentFileEntries}
        t={t}
      />
    </div>
  );
}

export default App;
