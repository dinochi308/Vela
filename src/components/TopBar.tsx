import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Columns2,
  Copy,
  Eye,
  FileCode2,
  FilePlus2,
  FolderOpen,
  Globe,
  Maximize2,
  Minimize2,
  Moon,
  MoreHorizontal,
  Palette,
  RefreshCw,
  Replace,
  RotateCcw,
  Save,
  SaveAll,
  Search,
  Settings,
  Sun,
} from 'lucide-react';
import type { ThemeTransitionEvent } from '../hooks/usePreferences';
import type { Locale, StylePreset, ThemeMode, Translations } from '../i18n/translations';
import type { ViewMode, WidthMode } from '../types/document';
import type { UpdateCheckStatus } from '../utils/updateCheck';
import { VelaLogo } from './VelaLogo';
import type { Breadcrumb } from '../utils/pathBreadcrumb';
import { collapseBreadcrumbMiddle } from '../utils/pathBreadcrumb';
import { VELA_GITHUB_URL, openProjectPage } from '../utils/externalUrl';

export interface TopBarProps {
  readonly viewMode: ViewMode;
  readonly onChangeViewMode: (mode: ViewMode) => void;
  readonly widthMode: WidthMode;
  readonly onChangeWidthMode: (mode: WidthMode) => void;
  readonly fontSize: number;
  readonly onDecreaseFont: () => void;
  readonly onIncreaseFont: () => void;
  readonly onOpenFilePicker: () => void;
  readonly onNewTab: () => void;
  readonly onSaveFile: () => void;
  readonly onSaveAsFile: () => void;
  readonly hasActiveDocument: boolean;
  readonly isActiveDirty: boolean;
  readonly onOpenQuickFind: () => void;
  readonly theme: ThemeMode;
  readonly onChangeTheme: (mode: ThemeMode, event?: ThemeTransitionEvent) => void;
  readonly onToggleTheme: (event?: ThemeTransitionEvent) => void;
  readonly stylePreset: StylePreset;
  readonly onChangeStylePreset: (preset: StylePreset) => void;
  readonly locale: Locale;
  readonly onChangeLocale: (locale: Locale) => void;
  readonly onResetSamples: () => void;
  readonly onOpenReplace: () => void;
  readonly breadcrumb: Breadcrumb | null;
  readonly isBreadcrumbDirty: boolean;
  readonly updateCheckStatus: UpdateCheckStatus;
  readonly availableUpdateVersion: string | null;
  readonly onCheckUpdate: () => void;
  readonly t: Translations;
}

const STYLE_OPTIONS: ReadonlyArray<{
  readonly id: StylePreset;
  readonly bgSwatch: string;
  readonly accentSwatch: string;
  readonly labelKey:
    | 'styleSwiss'
    | 'styleStudio'
    | 'stylePaper'
    | 'styleMono'
    | 'styleTerminal';
  readonly descKey:
    | 'styleSwissDesc'
    | 'styleStudioDesc'
    | 'stylePaperDesc'
    | 'styleMonoDesc'
    | 'styleTerminalDesc';
  readonly isDefault?: boolean;
}> = [
  {
    id: 'swiss',
    bgSwatch: '#0F1115',
    accentSwatch: '#38BDF8',
    labelKey: 'styleSwiss',
    descKey: 'styleSwissDesc',
    isDefault: true,
  },
  {
    id: 'studio',
    bgSwatch: '#111316',
    accentSwatch: '#EEF2F6',
    labelKey: 'styleStudio',
    descKey: 'styleStudioDesc',
  },
  {
    id: 'paper',
    bgSwatch: '#FAF9F6',
    accentSwatch: '#1D4ED8',
    labelKey: 'stylePaper',
    descKey: 'stylePaperDesc',
  },
  {
    id: 'mono',
    bgSwatch: '#101010',
    accentSwatch: '#F5F5F5',
    labelKey: 'styleMono',
    descKey: 'styleMonoDesc',
  },
  {
    id: 'terminal',
    bgSwatch: '#080B09',
    accentSwatch: '#33FF57',
    labelKey: 'styleTerminal',
    descKey: 'styleTerminalDesc',
  },
];

export function TopBar({
  viewMode,
  onChangeViewMode,
  widthMode,
  onChangeWidthMode,
  fontSize,
  onDecreaseFont,
  onIncreaseFont,
  onOpenFilePicker,
  onNewTab,
  onSaveFile,
  onSaveAsFile,
  hasActiveDocument,
  isActiveDirty,
  onOpenQuickFind,
  theme,
  onChangeTheme,
  onToggleTheme,
  stylePreset,
  onChangeStylePreset,
  locale,
  onChangeLocale,
  onResetSamples,
  onOpenReplace,
  breadcrumb,
  isBreadcrumbDirty,
  updateCheckStatus,
  availableUpdateVersion,
  onCheckUpdate,
  t,
}: TopBarProps) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [overflowOpen, setOverflowOpen] = useState(false);
  const [pathCopied, setPathCopied] = useState(false);

  const handleCopyPath = () => {
    if (!breadcrumb) return;
    const write = navigator.clipboard?.writeText(breadcrumb.full);
    if (write) {
      void write.then(
        () => {
          setPathCopied(true);
          window.setTimeout(() => setPathCopied(false), 1500);
        },
        () => {
          // Clipboard unavailable — leave the tooltip untouched.
        }
      );
    }
  };
  const settingsRef = useRef<HTMLDivElement>(null);
  const overflowRef = useRef<HTMLDivElement>(null);

  const isSwiss = stylePreset === 'swiss';
  const isStudio = stylePreset === 'studio';
  const isPaper = stylePreset === 'paper';
  const isMono = stylePreset === 'mono';
  const isTerminal = stylePreset === 'terminal';

  useEffect(() => {
    if (!settingsOpen && !overflowOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (settingsOpen && settingsRef.current && !settingsRef.current.contains(target)) {
        setSettingsOpen(false);
      }
      if (overflowOpen && overflowRef.current && !overflowRef.current.contains(target)) {
        setOverflowOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSettingsOpen(false);
        setOverflowOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [settingsOpen, overflowOpen]);

  const radiusCls = isTerminal
    ? 'rounded-none'
    : isMono
      ? 'rounded-[2px]'
      : isSwiss
        ? 'rounded-[4px]'
        : 'rounded-md';

  const popoverRadiusCls = isTerminal
    ? 'rounded-none'
    : isMono
      ? 'rounded-[2px]'
      : isSwiss
        ? 'rounded-[4px]'
        : 'rounded-lg shadow-xl';

  const saveQuietCls =
    hasActiveDocument && !isActiveDirty
      ? 'opacity-45 hover:bg-transparent hover:text-on-surface-variant'
      : 'hover:text-on-surface hover:bg-surface-variant';

  const iconProps = { strokeWidth: 1.5 };

  return (
    <header
      className={`flex-shrink-0 bg-surface-container-low border-b border-outline-variant flex items-center justify-between select-none z-30 ${
        isSwiss || isTerminal ? 'h-[42px] px-0' : 'h-11 px-3 gap-2'
      }`}
    >
      {/* Left Section: Brand + File Actions + View Mode (+ Font Size) */}
      <div className={`flex items-center min-w-0 ${isSwiss || isTerminal ? 'h-full' : 'gap-1.5'}`}>
        {/* Brand Anchor — clicking opens the project's GitHub page */}
        <button
          type="button"
          onClick={() => openProjectPage(VELA_GITHUB_URL)}
          title={t.openGithubTitle}
          aria-label={t.openGithubTitle}
          className={`flex items-center gap-2 flex-shrink-0 border-r border-outline-variant text-left cursor-pointer transition-colors hover:bg-surface-variant focus:outline-none focus-visible:ring-1 focus-visible:ring-accent ${
            isSwiss || isTerminal
              ? 'h-full px-3'
              : 'pr-2 mr-0.5'
          }`}
        >
          <span
            className={`inline-flex items-center justify-center p-0.5 border border-outline/40 bg-surface-dim ${radiusCls}`}
          >
            <VelaLogo
              className="vela-brand-logo w-[20px] h-[20px] flex-shrink-0"
              decorative
            />
          </span>
          {isTerminal ? (
            <span className="hidden sm:inline-flex items-center whitespace-nowrap text-xs font-mono font-semibold text-accent terminal-glow tracking-wide">
              <span>VELA://</span>
              <span className="ml-0.5 select-none" aria-hidden="true">
                █
              </span>
            </span>
          ) : (
            <span
              className={`hidden sm:inline whitespace-nowrap text-xs font-headline font-semibold text-on-surface ${
                isSwiss ? 'uppercase tracking-[0.12em]' : 'tracking-wide'
              }`}
            >
              {t.appName}
            </span>
          )}
        </button>

        {/* File Actions Group */}
        <div
          className={`flex items-center flex-shrink-0 ${
            isSwiss || isTerminal
              ? 'h-full px-2 gap-1 border-r border-outline-variant'
              : 'gap-1'
          }`}
        >
          {/* Primary CTA: Open .md */}
          <button
            type="button"
            onClick={onOpenFilePicker}
            className={`h-7 inline-flex items-center gap-1.5 px-2.5 whitespace-nowrap ${radiusCls} text-xs font-medium bg-primary-btn hover:bg-primary-btn-hover text-primary-btn-fg transition-colors`}
            title={t.openMdTitle}
          >
            {!isTerminal && <FolderOpen className="w-3.5 h-3.5 flex-shrink-0" {...iconProps} />}
            <span>{isTerminal ? `[${t.openMd}]` : t.openMd}</span>
          </button>

          {/* New Tab */}
          <button
            type="button"
            onClick={onNewTab}
            className={`h-7 inline-flex items-center justify-center gap-1.5 px-2 whitespace-nowrap ${radiusCls} text-xs text-on-surface-variant hover:text-on-surface hover:bg-surface-variant transition-colors ${
              isSwiss || isTerminal ? 'w-7 xl:w-auto xl:px-2.5' : ''
            }`}
            title={t.newTabTitle}
            aria-label={t.newTab}
          >
            <FilePlus2 className="w-3.5 h-3.5 flex-shrink-0" {...iconProps} />
            <span className="hidden xl:inline">{isTerminal ? `+${t.newTab}` : t.newTab}</span>
          </button>

          {/* Save */}
          <button
            type="button"
            onClick={onSaveFile}
            disabled={!hasActiveDocument}
            className={`h-7 inline-flex items-center justify-center gap-1.5 px-2 whitespace-nowrap ${radiusCls} text-xs text-on-surface-variant disabled:opacity-35 disabled:pointer-events-none transition-colors ${saveQuietCls} ${
              isSwiss || isTerminal ? 'w-7 xl:w-auto xl:px-2.5' : ''
            }`}
            title={t.saveTitle}
            aria-label={t.save}
          >
            <Save className="w-3.5 h-3.5 flex-shrink-0" {...iconProps} />
            <span className="hidden xl:inline">{t.save}</span>
          </button>

          {/* Replace (plain-text find & replace for the active document) */}
          <button
            type="button"
            onClick={onOpenReplace}
            disabled={!hasActiveDocument}
            className={`h-7 inline-flex items-center justify-center gap-1.5 px-2 whitespace-nowrap ${radiusCls} text-xs text-on-surface-variant hover:text-on-surface hover:bg-surface-variant disabled:opacity-35 disabled:pointer-events-none transition-colors ${
              isSwiss || isTerminal ? 'w-7 xl:w-auto xl:px-2.5' : ''
            }`}
            title={t.replaceTitle}
            aria-label={t.replaceTitle}
          >
            <Replace className="w-3.5 h-3.5 flex-shrink-0" {...iconProps} />
            <span className="hidden xl:inline">{t.replaceTitle}</span>
          </button>

          {/* Save As (in Paper, tucked into overflow menu for calm reading bar) */}
          {!isPaper && (
            <button
              type="button"
              onClick={onSaveAsFile}
              disabled={!hasActiveDocument}
              className={`h-7 inline-flex items-center justify-center gap-1.5 px-2 whitespace-nowrap ${radiusCls} text-xs text-on-surface-variant hover:text-on-surface hover:bg-surface-variant disabled:opacity-35 disabled:pointer-events-none transition-colors ${
                isSwiss || isTerminal ? 'w-7 xl:w-auto xl:px-2.5' : ''
              }`}
              title={t.saveAsTitle}
              aria-label={t.saveAs}
            >
              <SaveAll className="w-3.5 h-3.5 flex-shrink-0" {...iconProps} />
              <span className="hidden xl:inline">{t.saveAs}</span>
            </button>
          )}
        </div>

        {/* View Mode Switcher */}
        {(isSwiss || isTerminal) && (
          <div className="h-full px-2 flex items-center gap-0.5 border-r border-outline-variant flex-shrink-0">
            {(
              [
                { id: 'preview', label: t.preview, Icon: Eye },
                { id: 'split', label: t.split, Icon: Columns2 },
                { id: 'raw', label: t.raw, Icon: FileCode2 },
              ] as const
            ).map(({ id, label, Icon }) => {
              const active = viewMode === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onChangeViewMode(id)}
                  title={label}
                  aria-label={label}
                  aria-pressed={active}
                  className={`relative h-7 inline-flex items-center justify-center gap-1.5 whitespace-nowrap ${radiusCls} text-xs font-medium transition-colors w-7 lg:w-auto lg:px-2.5 ${
                    active
                      ? isTerminal
                        ? 'bg-surface-container-highest text-on-surface border border-outline'
                        : 'bg-surface-container-highest text-on-surface'
                      : 'text-on-surface-muted hover:text-on-surface hover:bg-surface-container'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 flex-shrink-0 lg:hidden" {...iconProps} />
                  <span className="hidden lg:inline">{label}</span>
                  {active && (
                    <span
                      className={`absolute bottom-0 h-[2px] bg-accent ${
                        isTerminal ? 'left-0 right-0' : 'left-1 right-1'
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>
        )}

        {(isStudio || isMono) && (
          <>
            <div className="h-4 w-px bg-outline-variant mx-0.5 hidden sm:block" />
            <div
              className={`h-7 flex items-center bg-surface-dim border border-outline-variant ${radiusCls} p-0.5 flex-shrink-0`}
            >
              {(
                [
                  { id: 'preview', label: t.preview, Icon: Eye },
                  { id: 'split', label: t.split, Icon: Columns2 },
                  { id: 'raw', label: t.raw, Icon: FileCode2 },
                ] as const
              ).map(({ id, label, Icon }) => {
                const active = viewMode === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onChangeViewMode(id)}
                    title={label}
                    aria-label={label}
                    aria-pressed={active}
                    className={`h-6 inline-flex items-center justify-center gap-1.5 px-2 whitespace-nowrap ${
                      isMono ? 'rounded-[2px]' : 'rounded-[4px]'
                    } text-[11px] font-medium transition-colors ${
                      active
                        ? 'bg-surface-container-highest text-on-surface'
                        : 'text-on-surface-muted hover:text-on-surface'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 flex-shrink-0" {...iconProps} />
                    <span className="hidden lg:inline">{label}</span>
                  </button>
                );
              })}
            </div>
          </>
        )}

        {isPaper && (
          <div className="flex items-center gap-1 ml-2 flex-shrink-0">
            {(
              [
                { id: 'preview', label: t.preview },
                { id: 'split', label: t.split },
                { id: 'raw', label: t.raw },
              ] as const
            ).map(({ id, label }) => {
              const active = viewMode === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onChangeViewMode(id)}
                  aria-pressed={active}
                  className={`relative h-7 inline-flex items-center px-2 whitespace-nowrap text-xs transition-colors ${
                    active
                      ? 'text-on-surface font-medium'
                      : 'text-on-surface-muted hover:text-on-surface'
                  }`}
                >
                  <span>{label}</span>
                  {active && (
                    <span className="absolute left-2 right-2 bottom-0 h-[2px] bg-accent rounded-full" />
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* Font Size Controls (non-Paper on wide screens; always reachable in Settings) */}
        {!isPaper && (
          <div
            className={`hidden xl:flex items-center flex-shrink-0 font-mono text-[11px] ${
              isSwiss || isTerminal
                ? 'h-full px-2 border-r border-outline-variant gap-0.5'
                : `h-7 ml-1 bg-surface-dim border border-outline-variant ${radiusCls} px-0.5 gap-0.5`
            }`}
          >
            <button
              type="button"
              onClick={onDecreaseFont}
              className={`h-6 px-1.5 whitespace-nowrap ${radiusCls} text-on-surface-muted hover:text-on-surface hover:bg-surface-variant transition-colors`}
              title={t.decreaseFont}
            >
              A-
            </button>
            <span className="text-on-surface-muted tabular-nums px-1 whitespace-nowrap">
              {fontSize}px
            </span>
            <button
              type="button"
              onClick={onIncreaseFont}
              className={`h-6 px-1.5 whitespace-nowrap ${radiusCls} text-on-surface-muted hover:text-on-surface hover:bg-surface-variant transition-colors`}
              title={t.increaseFont}
            >
              A+
            </button>
          </div>
        )}
      </div>

      {/* Active document breadcrumb: real file name + directory path */}
      {breadcrumb && (
        <div
          className={`flex-1 min-w-0 hidden lg:flex items-center justify-center ${
            isSwiss || isTerminal
              ? 'h-full px-2 border-l border-r border-outline-variant'
              : 'px-2'
          }`}
        >
          <span
            className="flex items-center gap-1 min-w-0 text-[11px] font-mono text-on-surface-muted"
            title={breadcrumb.full}
          >
            {isBreadcrumbDirty && (
              <span className="text-accent flex-shrink-0" title={t.unsavedLabel} aria-hidden="true">
                •
              </span>
            )}
            {collapseBreadcrumbMiddle(breadcrumb.segments, 5).segments.map((seg, i, arr) => {
              const isFile = i === arr.length - 1;
              const isEllipsis = seg === '…';
              return (
                <span key={`${seg}-${i}`} className="flex items-center gap-1 min-w-0">
                  {i > 0 && (
                    <span className="text-outline flex-shrink-0" aria-hidden="true">
                      ›
                    </span>
                  )}
                  <span
                    className={`truncate ${isFile ? 'text-on-surface-variant' : ''} ${
                      isEllipsis ? 'select-none' : ''
                    }`}
                  >
                    {seg}
                  </span>
                </span>
              );
            })}
            <button
              type="button"
              onClick={handleCopyPath}
              title={pathCopied ? t.breadcrumbCopied : t.breadcrumbCopyTitle}
              aria-label={pathCopied ? t.breadcrumbCopied : t.breadcrumbCopyTitle}
              className="p-0.5 flex-shrink-0 text-on-surface-muted hover:text-on-surface hover:bg-surface-variant rounded-[3px] transition-colors"
            >
              {pathCopied ? (
                <Check className="w-3 h-3 text-status-stable" strokeWidth={1.5} />
              ) : (
                <Copy className="w-3 h-3" strokeWidth={1.5} />
              )}
            </button>
          </span>
        </div>
      )}

      {/* Right Section: Width Toggle (ALL 5 styles), Quick Find, Overflow (Paper), Theme Toggle, Settings */}
      <div className={`flex items-center flex-shrink-0 ${isSwiss || isTerminal ? 'h-full' : 'gap-1.5'}`}>
        {/* Width Mode Toggle — Always shown on >= lg across ALL 5 styles in preview mode */}
        {viewMode === 'preview' && (
          <div
            className={
              isSwiss || isTerminal
                ? 'hidden lg:flex h-full items-center px-2 border-l border-outline-variant'
                : 'hidden lg:flex items-center'
            }
          >
            <button
              type="button"
              data-width-toggle="true"
              onClick={() =>
                onChangeWidthMode(widthMode === 'standard' ? 'wide' : 'standard')
              }
              className={`h-7 inline-flex items-center gap-1.5 px-2 whitespace-nowrap ${radiusCls} border text-[11px] font-mono transition-colors ${
                widthMode === 'wide'
                  ? 'bg-accent-tint border-accent/50 text-accent'
                  : isSwiss
                    ? 'border-transparent text-on-surface-muted hover:text-on-surface hover:bg-surface-container'
                    : isTerminal
                      ? 'border-outline-variant text-on-surface-variant hover:text-on-surface hover:border-outline'
                      : isPaper
                        ? 'border-transparent text-on-surface-muted hover:text-on-surface hover:bg-surface-variant'
                        : 'bg-surface-dim border-outline-variant text-on-surface-muted hover:text-on-surface'
              }`}
              title={t.toggleWidthTitle}
            >
              {isTerminal ? (
                <span>[{widthMode === 'wide' ? t.wideWidth : t.standardWidth}]</span>
              ) : widthMode === 'wide' ? (
                <>
                  <Minimize2 className="w-3.5 h-3.5 flex-shrink-0" {...iconProps} />
                  <span>{t.wideWidth}</span>
                </>
              ) : (
                <>
                  <Maximize2 className="w-3.5 h-3.5 flex-shrink-0" {...iconProps} />
                  <span>{t.standardWidth}</span>
                </>
              )}
            </button>
          </div>
        )}

        {/* Quick Find (Ctrl+K) */}
        <div
          className={
            isSwiss || isTerminal
              ? 'h-full flex items-center px-2 border-l border-outline-variant'
              : 'flex items-center'
          }
        >
          <button
            type="button"
            onClick={onOpenQuickFind}
            className={`h-7 inline-flex items-center justify-center gap-2 whitespace-nowrap ${radiusCls} text-xs transition-colors ${
              isPaper
                ? 'px-2 text-on-surface-muted hover:text-on-surface hover:bg-surface-variant'
                : isSwiss || isTerminal
                  ? 'w-7 md:w-auto md:px-2.5 text-on-surface-muted hover:text-on-surface hover:bg-surface-container'
                  : 'px-2.5 bg-surface-dim border border-outline-variant text-on-surface-muted hover:text-on-surface hover:border-outline'
            }`}
            title={t.findTitle}
            aria-label={t.find}
          >
            {!isTerminal && <Search className="w-3.5 h-3.5 flex-shrink-0" {...iconProps} />}
            {isTerminal && (
              <>
                <Search className="w-3.5 h-3.5 flex-shrink-0 md:hidden" {...iconProps} />
                <span className="hidden md:inline font-mono">/{t.find.replace(/\.\.\.$/, '')}</span>
              </>
            )}
            {!isTerminal && <span className="hidden md:inline">{t.find}</span>}
            {!isPaper && (
              <kbd
                className={`hidden lg:inline text-[10px] font-mono px-1.5 py-0.5 ${
                  isTerminal ? 'rounded-none border border-outline-variant' : isMono ? 'rounded-[2px]' : 'rounded-[3px]'
                } bg-surface-container-highest text-on-surface-muted`}
              >
                {isTerminal ? '^K' : 'Ctrl K'}
              </kbd>
            )}
          </button>
        </div>

        {/* Paper: Overflow Menu (⋯) for Save As, Font Size, Width (< lg fallback) */}
        {isPaper && (
          <div className="relative" ref={overflowRef}>
            <button
              type="button"
              onClick={() => setOverflowOpen((prev) => !prev)}
              title={t.moreActions}
              aria-label={t.moreActions}
              aria-expanded={overflowOpen}
              className={`h-7 w-7 inline-flex items-center justify-center rounded-md transition-colors ${
                overflowOpen
                  ? 'bg-surface-container-highest text-on-surface'
                  : 'text-on-surface-muted hover:text-on-surface hover:bg-surface-variant'
              }`}
            >
              <MoreHorizontal className="w-4 h-4" {...iconProps} />
            </button>

            {overflowOpen && (
              <div className="absolute right-0 mt-1.5 w-56 rounded-lg border border-outline-variant bg-surface-container shadow-lg p-2.5 space-y-2.5 z-50">
                <button
                  type="button"
                  disabled={!hasActiveDocument}
                  onClick={() => {
                    onSaveAsFile();
                    setOverflowOpen(false);
                  }}
                  className="w-full h-7 flex items-center gap-2 px-2 rounded text-xs text-on-surface-variant hover:text-on-surface hover:bg-surface-variant disabled:opacity-40 disabled:pointer-events-none transition-colors"
                >
                  <SaveAll className="w-3.5 h-3.5" {...iconProps} />
                  <span>{t.saveAs}</span>
                </button>

                <div className="pt-2 border-t border-outline-variant/80 flex items-center justify-between px-1">
                  <span className="text-[11px] font-mono text-on-surface-muted">
                    {t.fontSizeLabel}
                  </span>
                  <div className="flex items-center gap-1 font-mono text-[11px]">
                    <button
                      type="button"
                      onClick={onDecreaseFont}
                      className="h-6 px-1.5 rounded bg-surface-dim border border-outline-variant text-on-surface-variant hover:text-on-surface"
                    >
                      A-
                    </button>
                    <span className="tabular-nums text-on-surface-muted w-10 text-center">
                      {fontSize}px
                    </span>
                    <button
                      type="button"
                      onClick={onIncreaseFont}
                      className="h-6 px-1.5 rounded bg-surface-dim border border-outline-variant text-on-surface-variant hover:text-on-surface"
                    >
                      A+
                    </button>
                  </div>
                </div>

                {viewMode === 'preview' && (
                  <div className="pt-2 border-t border-outline-variant/80">
                    <button
                      type="button"
                      onClick={() => {
                        onChangeWidthMode(widthMode === 'standard' ? 'wide' : 'standard');
                        setOverflowOpen(false);
                      }}
                      className="w-full h-7 flex items-center justify-between px-2 rounded text-xs text-on-surface-variant hover:text-on-surface hover:bg-surface-variant transition-colors"
                    >
                      <span className="inline-flex items-center gap-2">
                        {widthMode === 'wide' ? (
                          <Minimize2 className="w-3.5 h-3.5" {...iconProps} />
                        ) : (
                          <Maximize2 className="w-3.5 h-3.5" {...iconProps} />
                        )}
                        <span>{widthMode === 'wide' ? t.wideWidth : t.standardWidth}</span>
                      </span>
                      <span className="text-[10px] font-mono text-on-surface-muted">
                        {widthMode === 'wide' ? '100%' : '680px'}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Quick Dark / Light Theme Toggle (Circular Ripple Origin) */}
        <div
          className={
            isSwiss || isTerminal
              ? 'h-full flex items-center px-2 border-l border-outline-variant'
              : 'flex items-center'
          }
        >
          <button
            type="button"
            data-theme-toggle="true"
            onClick={(e) => onToggleTheme(e)}
            title={t.toggleThemeTitle}
            aria-label={t.toggleThemeTitle}
            className={`h-7 w-7 inline-flex items-center justify-center whitespace-nowrap ${radiusCls} transition-colors ${
              isPaper
                ? 'text-on-surface-muted hover:text-on-surface hover:bg-surface-variant'
                : isSwiss || isTerminal
                  ? 'text-on-surface-muted hover:text-on-surface hover:bg-surface-container'
                  : 'bg-surface-dim border border-outline-variant text-on-surface-muted hover:text-on-surface hover:bg-surface-variant'
            }`}
          >
            {theme === 'dark' ? (
              <Sun className="w-3.5 h-3.5" {...iconProps} />
            ) : (
              <Moon className="w-3.5 h-3.5" {...iconProps} />
            )}
          </button>
        </div>

        {/* Settings Popover (5 Styles + Dark/Light + Width + Font Size + Language) */}
        <div
          className={`relative ${
            isSwiss || isTerminal
              ? 'h-full flex items-center px-2 border-l border-outline-variant'
              : 'flex items-center'
          }`}
          ref={settingsRef}
        >
          <button
            type="button"
            data-settings-trigger="true"
            onClick={() => setSettingsOpen((prev) => !prev)}
            title={t.settingsTitle}
            aria-expanded={settingsOpen}
            aria-label={t.settings}
            className={`h-7 inline-flex items-center justify-center gap-1.5 whitespace-nowrap ${radiusCls} text-xs transition-colors ${
              isSwiss || isTerminal
                ? `w-7 lg:w-auto lg:px-2.5 ${
                    settingsOpen
                      ? 'bg-surface-container-highest text-on-surface'
                      : 'text-on-surface-muted hover:text-on-surface hover:bg-surface-container'
                  }`
                : isPaper
                  ? `w-7 ${
                      settingsOpen
                        ? 'bg-surface-container-highest text-on-surface'
                        : 'text-on-surface-muted hover:text-on-surface hover:bg-surface-variant'
                    }`
                  : `px-2 border ${
                      settingsOpen
                        ? 'bg-surface-container-highest border-accent/60 text-on-surface'
                        : 'bg-surface-dim border-outline-variant text-on-surface-muted hover:text-on-surface hover:bg-surface-variant'
                    }`
            }`}
          >
            <Settings className="w-3.5 h-3.5 flex-shrink-0" {...iconProps} />
            {!isPaper && <span className="hidden lg:inline">{t.settings}</span>}
          </button>

          {settingsOpen && (
            <div
              className={`absolute right-0 top-full mt-1.5 w-72 max-h-[calc(100dvh-56px)] overflow-y-auto border border-outline bg-surface-container p-3 space-y-3 z-50 ${popoverRadiusCls}`}
            >
              {/* 5 Interface Style Presets (No A/B/C codes) */}
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-on-surface-muted">
                  <Palette className="w-3 h-3" {...iconProps} />
                  <span>{t.stylePreset}</span>
                </div>
                <div className="flex flex-col gap-1">
                  {STYLE_OPTIONS.map((opt) => {
                    const isSelected = stylePreset === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        data-style-option={opt.id}
                        onClick={() => onChangeStylePreset(opt.id)}
                        className={`w-full flex items-start justify-between gap-2 px-2.5 py-1.5 text-left border transition-colors ${radiusCls} ${
                          isSelected
                            ? 'bg-surface-container-highest border-accent/60 text-on-surface'
                            : 'border-transparent text-on-surface-variant hover:text-on-surface hover:bg-surface-variant/70'
                        }`}
                      >
                        <span className="flex items-start gap-2.5 min-w-0">
                          <span
                            className={`mt-0.5 w-4 h-4 ${
                              isTerminal ? 'rounded-none' : 'rounded-[3px]'
                            } border border-outline/60 flex-shrink-0 overflow-hidden grid grid-cols-2`}
                            aria-hidden="true"
                          >
                            <span style={{ background: opt.bgSwatch }} />
                            <span style={{ background: opt.accentSwatch }} />
                          </span>
                          <span className="min-w-0">
                            <span className="flex items-center gap-1.5 text-xs font-medium text-on-surface">
                              <span className="truncate">{t[opt.labelKey]}</span>
                              {opt.isDefault && (
                                <span
                                  className={`text-[10px] font-mono px-1 py-0.2 ${
                                    isTerminal ? 'rounded-none' : 'rounded-[3px]'
                                  } bg-accent-tint text-accent`}
                                >
                                  {t.styleDefaultBadge}
                                </span>
                              )}
                            </span>
                            <span className="block text-[11px] text-on-surface-muted mt-0.5 leading-snug">
                              {t[opt.descKey]}
                            </span>
                          </span>
                        </span>
                        {isSelected && (
                          <Check className="w-3.5 h-3.5 text-accent flex-shrink-0 mt-0.5" {...iconProps} />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Appearance Mode (Dark / Light with Circular Ripple) */}
              <div className="space-y-1.5 pt-2.5 border-t border-outline-variant">
                <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-on-surface-muted">
                  {theme === 'dark' ? (
                    <Moon className="w-3 h-3" {...iconProps} />
                  ) : (
                    <Sun className="w-3 h-3" {...iconProps} />
                  )}
                  <span>{t.themeMode}</span>
                </div>
                <div className={`grid grid-cols-2 gap-1 p-0.5 bg-surface-dim border border-outline-variant ${radiusCls}`}>
                  <button
                    type="button"
                    onClick={(e) => onChangeTheme('dark', e)}
                    className={`h-7 inline-flex items-center justify-center gap-1.5 text-xs font-medium transition-colors ${radiusCls} ${
                      theme === 'dark'
                        ? 'bg-surface-container-highest text-on-surface'
                        : 'text-on-surface-muted hover:text-on-surface'
                    }`}
                  >
                    <Moon className="w-3 h-3" {...iconProps} />
                    <span>{t.darkMode}</span>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => onChangeTheme('light', e)}
                    className={`h-7 inline-flex items-center justify-center gap-1.5 text-xs font-medium transition-colors ${radiusCls} ${
                      theme === 'light'
                        ? 'bg-surface-container-highest text-on-surface'
                        : 'text-on-surface-muted hover:text-on-surface'
                    }`}
                  >
                    <Sun className="w-3 h-3" {...iconProps} />
                    <span>{t.lightMode}</span>
                  </button>
                </div>
              </div>

              {/* Page Width Mode (always reachable on < lg across all 5 styles) */}
              {viewMode === 'preview' && (
                <div className="space-y-1.5 pt-2.5 border-t border-outline-variant">
                  <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-on-surface-muted">
                    <Maximize2 className="w-3 h-3" {...iconProps} />
                    <span>{t.widthLabel}</span>
                  </div>
                  <div className={`grid grid-cols-2 gap-1 p-0.5 bg-surface-dim border border-outline-variant ${radiusCls}`}>
                    <button
                      type="button"
                      onClick={() => onChangeWidthMode('standard')}
                      className={`h-7 inline-flex items-center justify-center gap-1.5 text-xs font-medium transition-colors ${radiusCls} ${
                        widthMode === 'standard'
                          ? 'bg-surface-container-highest text-on-surface'
                          : 'text-on-surface-muted hover:text-on-surface'
                      }`}
                    >
                      <span>{t.standardWidth}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeWidthMode('wide')}
                      className={`h-7 inline-flex items-center justify-center gap-1.5 text-xs font-medium transition-colors ${radiusCls} ${
                        widthMode === 'wide'
                          ? 'bg-surface-container-highest text-on-surface'
                          : 'text-on-surface-muted hover:text-on-surface'
                      }`}
                    >
                      <span>{t.wideWidth}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Font Size Control inside Settings (always reachable at 760px) */}
              <div className="pt-2.5 border-t border-outline-variant flex items-center justify-between">
                <span className="text-[11px] font-mono uppercase tracking-wider text-on-surface-muted">
                  {t.fontSizeLabel}
                </span>
                <div className="flex items-center gap-1 font-mono text-[11px]">
                  <button
                    type="button"
                    onClick={onDecreaseFont}
                    className={`h-7 px-2 border border-outline-variant bg-surface-dim text-on-surface-variant hover:text-on-surface hover:bg-surface-variant ${radiusCls}`}
                    title={t.decreaseFont}
                  >
                    A-
                  </button>
                  <span className="tabular-nums text-on-surface-muted w-11 text-center">
                    {fontSize}px
                  </span>
                  <button
                    type="button"
                    onClick={onIncreaseFont}
                    className={`h-7 px-2 border border-outline-variant bg-surface-dim text-on-surface-variant hover:text-on-surface hover:bg-surface-variant ${radiusCls}`}
                    title={t.increaseFont}
                  >
                    A+
                  </button>
                </div>
              </div>

              {/* Language Setting */}
              <div className="space-y-1.5 pt-2.5 border-t border-outline-variant">
                <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-on-surface-muted">
                  <Globe className="w-3 h-3" {...iconProps} />
                  <span>{t.language}</span>
                </div>
                <div className={`grid grid-cols-2 gap-1 p-0.5 bg-surface-dim border border-outline-variant ${radiusCls}`}>
                  <button
                    type="button"
                    onClick={() => onChangeLocale('zh-TW')}
                    className={`h-7 text-xs font-medium transition-colors ${radiusCls} ${
                      locale === 'zh-TW'
                        ? 'bg-surface-container-highest text-on-surface'
                        : 'text-on-surface-muted hover:text-on-surface'
                    }`}
                  >
                    {t.langZh}
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeLocale('en')}
                    className={`h-7 text-xs font-medium transition-colors ${radiusCls} ${
                      locale === 'en'
                        ? 'bg-surface-container-highest text-on-surface'
                        : 'text-on-surface-muted hover:text-on-surface'
                    }`}
                  >
                    {t.langEn}
                  </button>
                </div>
              </div>

              {/* Version + Update Check (prompt-only: confirm opens the releases page) */}
              <div className="space-y-1.5 pt-2.5 border-t border-outline-variant">
                <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-on-surface-muted">
                  <RefreshCw className="w-3 h-3" {...iconProps} />
                  <span>{t.checkUpdate}</span>
                </div>
                <div className="flex items-center justify-between gap-2 px-0.5">
                  <span className="text-xs font-mono text-on-surface-variant tabular-nums">
                    {t.settingsVersionLabel} · v{__APP_VERSION__}
                  </span>
                  <button
                    type="button"
                    onClick={onCheckUpdate}
                    disabled={updateCheckStatus === 'checking'}
                    className={`h-7 px-2 border border-outline-variant bg-surface-dim text-xs text-on-surface-variant hover:text-on-surface hover:bg-surface-variant disabled:opacity-40 disabled:pointer-events-none transition-colors ${radiusCls}`}
                  >
                    {t.checkUpdate}
                  </button>
                </div>
                {(updateCheckStatus === 'checking' ||
                  updateCheckStatus === 'no-update' ||
                  updateCheckStatus === 'error' ||
                  updateCheckStatus === 'offline') && (
                  <p className="text-[11px] text-on-surface-muted px-0.5">
                    {updateCheckStatus === 'checking' && t.updateChecking}
                    {updateCheckStatus === 'no-update' && t.updateUpToDate}
                    {updateCheckStatus === 'error' && t.updateFailed}
                    {updateCheckStatus === 'offline' && t.updateOffline}
                  </p>
                )}
                {updateCheckStatus === 'available' && availableUpdateVersion && (
                  <div className="flex items-center justify-between gap-2 px-0.5">
                    <span className="text-[11px] font-mono text-accent truncate">
                      {t.updateAvailableTitle(availableUpdateVersion)}
                    </span>
                    <button
                      type="button"
                      onClick={onCheckUpdate}
                      className="h-6 px-1.5 rounded bg-surface-dim border border-outline-variant text-[11px] text-on-surface-variant hover:text-on-surface"
                    >
                      {t.updateRetry}
                    </button>
                  </div>
                )}
              </div>

              {/* Reset Sample Documents */}
              <div className="pt-2 border-t border-outline-variant">
                <button
                  type="button"
                  onClick={() => {
                    onResetSamples();
                    setSettingsOpen(false);
                  }}
                  title={t.resetSamplesTitle}
                  className={`w-full h-7 flex items-center justify-center gap-1.5 border border-outline-variant bg-surface-dim hover:bg-surface-variant text-xs text-on-surface-variant hover:text-on-surface transition-colors ${radiusCls}`}
                >
                  <RotateCcw className="w-3.5 h-3.5" {...iconProps} />
                  <span>{t.resetSamples}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
