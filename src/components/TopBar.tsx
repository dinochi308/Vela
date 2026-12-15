import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Columns2,
  Eye,
  FileCode2,
  FilePlus2,
  FolderOpen,
  Globe,
  Lightbulb,
  Maximize2,
  Minimize2,
  Moon,
  Palette,
  RefreshCw,
  Replace,
  RotateCcw,
  Save,
  SaveAll,
  Search,
  Settings,
  Star,
  Sun,
} from 'lucide-react';
import type { ThemeTransitionEvent } from '../hooks/usePreferences';
import type { Locale, StylePreset, ThemeMode, Translations } from '../i18n/translations';
import type { ViewMode, WidthMode } from '../types/document';
import type { UpdateCheckStatus, UpdateErrorCode } from '../utils/updateCheck';
import { VelaLogo } from './VelaLogo';
import { VelaLogoChristmas } from './VelaLogoChristmas';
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
  readonly updateCheckStatus: UpdateCheckStatus;
  readonly updateCheckErrorCode?: UpdateErrorCode | null;
  readonly availableUpdateVersion: string | null;
  readonly onCheckUpdate: () => void;
  readonly onStartUpdate: () => void;
  readonly t: Translations;
}

const STYLE_OPTIONS: ReadonlyArray<{
  readonly id: StylePreset;
  readonly bgSwatch: string;
  readonly accentSwatch: string;
  readonly labelKey:
    | 'styleStudio'
    | 'stylePaper'
    | 'styleMono'
    | 'styleTerminal'
    | 'styleChristmas';
  readonly descKey:
    | 'styleStudioDesc'
    | 'stylePaperDesc'
    | 'styleMonoDesc'
    | 'styleTerminalDesc'
    | 'styleChristmasDesc';
  readonly isDefault?: boolean;
}> = [
  {
    id: 'studio',
    bgSwatch: '#111316',
    accentSwatch: '#38BDF8',
    labelKey: 'styleStudio',
    descKey: 'styleStudioDesc',
    isDefault: true,
  },
  {
    id: 'paper',
    bgSwatch: '#FAF9F6',
    accentSwatch: '#A0522D',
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
  {
    id: 'christmas',
    bgSwatch: '#B3282D',
    accentSwatch: '#2F6B3C',
    labelKey: 'styleChristmas',
    descKey: 'styleChristmasDesc',
  },
];

/* v5 unified layout baseline (Terminal structure shared by all styles).
   Style branches below are limited to: radius token, color tokens,
   font/decoration (terminal wordmark & brackets),
   and copy styling — no structural divergence. */
const BAR_CLS =
  'flex-shrink-0 bg-surface-container-low border-b border-outline-variant flex items-center justify-between select-none z-30 h-[42px] px-0';
const SECTION_CLS = 'h-full flex items-center px-2 border-r border-outline-variant flex-shrink-0';
const RIGHT_SECTION_CLS =
  'h-full flex items-center px-2 border-l border-outline-variant flex-shrink-0';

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
  updateCheckStatus,
  updateCheckErrorCode,
  availableUpdateVersion,
  onCheckUpdate,
  onStartUpdate,
  t,
}: TopBarProps) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const settingsRef = useRef<HTMLDivElement>(null);

  // Flags kept for per-style decoration / tokens only (not structure)
  const isStudio = stylePreset === 'studio';
  const isPaper = stylePreset === 'paper';
  const isMono = stylePreset === 'mono';
  const isTerminal = stylePreset === 'terminal';
  const isChristmas = stylePreset === 'christmas';

  useEffect(() => {
    if (!settingsOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (settingsRef.current && !settingsRef.current.contains(target)) {
        setSettingsOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSettingsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [settingsOpen]);

  const radiusCls = isTerminal
    ? 'rounded-none'
    : isMono
      ? 'rounded-[2px]'
      : isChristmas
        ? 'rounded-[4px]'
        : 'rounded-md';

  const popoverRadiusCls = isTerminal
    ? 'rounded-none'
    : isMono
      ? 'rounded-[2px]'
      : isChristmas
        ? 'rounded-[4px]'
        : 'rounded-lg shadow-xl';

  // Studio pill look retained as appearance-only on right-side tools
  const pillCls = isStudio ? 'border border-outline-variant bg-surface-dim' : '';

  const saveQuietCls =
    hasActiveDocument && !isActiveDirty
      ? 'opacity-45 hover:bg-transparent hover:text-on-surface-variant'
      : 'hover:text-on-surface hover:bg-surface-variant';

  const iconProps = { strokeWidth: 1.5 };

  const viewModeOptions = [
    { id: 'preview', label: t.preview, Icon: Eye },
    { id: 'split', label: t.split, Icon: Columns2 },
    { id: 'raw', label: t.raw, Icon: FileCode2 },
  ] as const;

  const compactActionCls = 'w-7 2xl:w-auto 2xl:px-2.5';

  return (
    <header className={BAR_CLS}>
      {/* Left Section: Brand + File Actions + View Mode + Font Size */}
      <div className="flex items-center min-w-0 h-full">
        {/* Brand Anchor — clicking opens the project's GitHub page */}
        <button
          type="button"
          onClick={() => openProjectPage(VELA_GITHUB_URL)}
          title={t.openGithubTitle}
          aria-label={t.openGithubTitle}
          className="flex items-center gap-2 flex-shrink-0 h-full px-3 border-r border-outline-variant text-left cursor-pointer transition-colors hover:bg-surface-variant focus:outline-none focus-visible:ring-1 focus-visible:ring-accent"
        >
          <span
            className={`inline-flex items-center justify-center p-0.5 border border-outline/40 bg-surface-dim ${radiusCls}`}
          >
            {isChristmas ? (
              <VelaLogoChristmas
                className="vela-brand-logo w-[20px] h-[20px] flex-shrink-0"
                decorative
              />
            ) : (
              <VelaLogo
                className="vela-brand-logo w-[20px] h-[20px] flex-shrink-0"
                decorative
              />
            )}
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
              className={`hidden sm:inline whitespace-nowrap text-xs font-headline font-semibold text-on-surface tracking-wide`}
            >
              {t.appName}
            </span>
          )}
        </button>

        {/* File Actions Group */}
        <div className="flex items-center flex-shrink-0 h-full px-2 gap-1 border-r border-outline-variant">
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
            className={`h-7 inline-flex items-center justify-center gap-1.5 px-2 whitespace-nowrap ${radiusCls} text-xs text-on-surface-variant hover:text-on-surface hover:bg-surface-variant transition-colors ${compactActionCls}`}
            title={t.newTabTitle}
            aria-label={t.newTab}
          >
            <FilePlus2 className="w-3.5 h-3.5 flex-shrink-0" {...iconProps} />
            <span className="hidden 2xl:inline">{isTerminal ? `+${t.newTab}` : t.newTab}</span>
          </button>

          {/* Save */}
          <button
            type="button"
            onClick={onSaveFile}
            disabled={!hasActiveDocument}
            className={`h-7 inline-flex items-center justify-center gap-1.5 px-2 whitespace-nowrap ${radiusCls} text-xs text-on-surface-variant disabled:opacity-35 disabled:pointer-events-none transition-colors ${saveQuietCls} ${compactActionCls}`}
            title={t.saveTitle}
            aria-label={t.save}
          >
            <Save className="w-3.5 h-3.5 flex-shrink-0" {...iconProps} />
            <span className="hidden 2xl:inline">{t.save}</span>
          </button>

          {/* Replace (plain-text find & replace for the active document) */}
          <button
            type="button"
            onClick={onOpenReplace}
            disabled={!hasActiveDocument}
            className={`h-7 inline-flex items-center justify-center gap-1.5 px-2 whitespace-nowrap ${radiusCls} text-xs text-on-surface-variant hover:text-on-surface hover:bg-surface-variant disabled:opacity-35 disabled:pointer-events-none transition-colors ${compactActionCls}`}
            title={t.replaceTitle}
            aria-label={t.replaceTitle}
          >
            <Replace className="w-3.5 h-3.5 flex-shrink-0" {...iconProps} />
            <span className="hidden 2xl:inline">{t.replaceTitle}</span>
          </button>

          {/* Save As (unified on the bar for all styles in v5) */}
          <button
            type="button"
            onClick={onSaveAsFile}
            disabled={!hasActiveDocument}
            className={`h-7 inline-flex items-center justify-center gap-1.5 px-2 whitespace-nowrap ${radiusCls} text-xs text-on-surface-variant hover:text-on-surface hover:bg-surface-variant disabled:opacity-35 disabled:pointer-events-none transition-colors ${compactActionCls}`}
            title={t.saveAsTitle}
            aria-label={t.saveAs}
          >
            <SaveAll className="w-3.5 h-3.5 flex-shrink-0" {...iconProps} />
            <span className="hidden 2xl:inline">{t.saveAs}</span>
          </button>
        </div>

        {/* View Mode Switcher */}
        <div className={SECTION_CLS}>
          {viewModeOptions.map(({ id, label, Icon }) => {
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
                  <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-accent" />
                )}
              </button>
            );
          })}
        </div>

        {/* Font Size Controls (wide screens; always reachable in Settings) */}
        <div className="hidden xl:flex h-full items-center px-2 border-r border-outline-variant gap-0.5 flex-shrink-0 font-mono text-[11px]">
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
      </div>

      {/* Right Section: Width Toggle, Quick Find, Theme Toggle, Settings */}
      <div className="flex items-center flex-shrink-0 h-full">
        {/* Width Mode Toggle — shown on >= lg in preview mode */}
        {viewMode === 'preview' && (
          <div className="hidden lg:flex h-full items-center px-2 border-l border-outline-variant">
            <button
              type="button"
              data-width-toggle="true"
              onClick={() =>
                onChangeWidthMode(widthMode === 'standard' ? 'wide' : 'standard')
              }
              className={`h-7 inline-flex items-center gap-1.5 px-2 whitespace-nowrap ${radiusCls} border text-[11px] font-mono transition-colors ${
                widthMode === 'wide'
                  ? 'bg-accent-tint border-accent/50 text-accent'
                  : isTerminal
                    ? 'border-outline-variant text-on-surface-variant hover:text-on-surface hover:border-outline'
                    : `${pillCls} border-outline-variant text-on-surface-muted hover:text-on-surface hover:bg-surface-container`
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
        <div className={RIGHT_SECTION_CLS}>
          <button
            type="button"
            onClick={onOpenQuickFind}
            className={`h-7 inline-flex items-center justify-center gap-2 whitespace-nowrap ${radiusCls} text-xs transition-colors w-7 md:w-auto md:px-2.5 ${
              isTerminal
                ? 'text-on-surface-muted hover:text-on-surface hover:bg-surface-container'
                : `${pillCls} text-on-surface-muted hover:text-on-surface hover:bg-surface-container`
            }`}
            title={t.findTitle}
            aria-label={t.find}
          >
            {isTerminal ? (
              <>
                <Search className="w-3.5 h-3.5 flex-shrink-0 md:hidden" {...iconProps} />
                <span className="hidden md:inline font-mono">/{t.find.replace(/\.\.\.$/, '')}</span>
              </>
            ) : (
              <>
                <Search className="w-3.5 h-3.5 flex-shrink-0" {...iconProps} />
                <span className="hidden md:inline">{t.find}</span>
              </>
            )}
            <kbd
              className={`hidden lg:inline text-[10px] font-mono px-1.5 py-0.5 ${
                isTerminal ? 'rounded-none border border-outline-variant' : isMono ? 'rounded-[2px]' : 'rounded-[3px]'
              } bg-surface-container-highest text-on-surface-muted`}
            >
              {isTerminal ? '^K' : 'Ctrl K'}
            </kbd>
          </button>
        </div>

        {/* Quick Dark / Light Theme Toggle */}
        <div className={RIGHT_SECTION_CLS}>
          <button
            type="button"
            data-theme-toggle="true"
            onClick={(e) => onToggleTheme(e)}
            title={t.toggleThemeTitle}
            aria-label={t.toggleThemeTitle}
            className={`h-7 w-7 inline-flex items-center justify-center whitespace-nowrap ${radiusCls} transition-colors ${
              isTerminal
                ? 'text-on-surface-muted hover:text-on-surface hover:bg-surface-container'
                : `${pillCls} text-on-surface-muted hover:text-on-surface hover:bg-surface-container`
            }`}
          >
            {theme === 'dark' ? (
              <Moon className="w-3.5 h-3.5" {...iconProps} />
            ) : isChristmas ? (
              <Star className="w-3.5 h-3.5" {...iconProps} />
            ) : isPaper ? (
              <Lightbulb className="w-3.5 h-3.5" {...iconProps} />
            ) : (
              <Sun className="w-3.5 h-3.5" {...iconProps} />
            )}
          </button>
        </div>

        {/* Settings Popover (6 Styles + Dark/Light + Width + Font Size + Language) */}
        <div
          className={`relative ${RIGHT_SECTION_CLS}`}
          ref={settingsRef}
        >
          <button
            type="button"
            data-settings-trigger="true"
            onClick={() => setSettingsOpen((prev) => !prev)}
            title={t.settingsTitle}
            aria-expanded={settingsOpen}
            aria-label={t.settings}
            className={`h-7 inline-flex items-center justify-center gap-1.5 whitespace-nowrap ${radiusCls} text-xs transition-colors w-7 lg:w-auto lg:px-2.5 ${
              settingsOpen
                ? isStudio
                  ? 'bg-surface-container-highest border border-outline-variant text-on-surface'
                  : 'bg-surface-container-highest text-on-surface'
                : isTerminal
                  ? 'text-on-surface-muted hover:text-on-surface hover:bg-surface-container'
                  : `${pillCls} text-on-surface-muted hover:text-on-surface hover:bg-surface-container`
            }`}
          >
            <Settings className="w-3.5 h-3.5 flex-shrink-0" {...iconProps} />
            <span className="hidden lg:inline">{t.settings}</span>
          </button>

          {settingsOpen && (
            <div
              className={`absolute right-0 top-full mt-1.5 w-80 max-w-[calc(100vw-1rem)] max-h-[calc(100dvh-56px)] overflow-y-auto border border-outline bg-surface-container p-3 space-y-3 z-50 ${popoverRadiusCls}`}
            >
              {/* Interface Style Presets (No A/B/C codes) */}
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
                                  className={`text-[10px] font-mono px-1 py-0.2 whitespace-nowrap flex-shrink-0 ${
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

              {/* Appearance Mode (Dark / Light) */}
              <div className="space-y-1.5 pt-2.5 border-t border-outline-variant">
                <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-on-surface-muted">
                  {theme === 'dark' ? (
                    <Moon className="w-3 h-3" {...iconProps} />
                  ) : isChristmas ? (
                    <Star className="w-3 h-3" {...iconProps} />
                  ) : isPaper ? (
                    <Lightbulb className="w-3 h-3" {...iconProps} />
                  ) : (
                    <Sun className="w-3 h-3" {...iconProps} />
                  )}
                  <span>{t.themeMode}</span>
                </div>
                <div className={`grid grid-cols-2 gap-1 p-0.5 bg-surface-dim border border-outline-variant ${radiusCls}`}>
                  <button
                    type="button"
                    onClick={(e) => onChangeTheme('dark', e)}
                    className={`h-7 px-2 min-w-0 whitespace-nowrap inline-flex items-center justify-center gap-1.5 text-xs font-medium transition-colors ${radiusCls} ${
                      theme === 'dark'
                        ? 'bg-surface-container-highest text-on-surface'
                        : 'text-on-surface-muted hover:text-on-surface'
                    }`}
                  >
                    <Moon className="w-3 h-3 flex-shrink-0" {...iconProps} />
                    <span className="truncate">{t.darkMode}</span>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => onChangeTheme('light', e)}
                    className={`h-7 px-2 min-w-0 whitespace-nowrap inline-flex items-center justify-center gap-1.5 text-xs font-medium transition-colors ${radiusCls} ${
                      theme === 'light'
                        ? 'bg-surface-container-highest text-on-surface'
                        : 'text-on-surface-muted hover:text-on-surface'
                    }`}
                  >
                    <Sun className="w-3 h-3 flex-shrink-0" {...iconProps} />
                    <span className="truncate">{t.lightMode}</span>
                  </button>
                </div>
              </div>

              {/* Page Width Mode (always reachable on < lg across all styles) */}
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
                      className={`h-7 px-2 min-w-0 whitespace-nowrap inline-flex items-center justify-center gap-1.5 text-xs font-medium transition-colors ${radiusCls} ${
                        widthMode === 'standard'
                          ? 'bg-surface-container-highest text-on-surface'
                          : 'text-on-surface-muted hover:text-on-surface'
                      }`}
                    >
                      <span className="truncate">{t.standardWidth}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeWidthMode('wide')}
                      className={`h-7 px-2 min-w-0 whitespace-nowrap inline-flex items-center justify-center gap-1.5 text-xs font-medium transition-colors ${radiusCls} ${
                        widthMode === 'wide'
                          ? 'bg-surface-container-highest text-on-surface'
                          : 'text-on-surface-muted hover:text-on-surface'
                      }`}
                    >
                      <span className="truncate">{t.wideWidth}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Font Size Control inside Settings (always reachable at 760px) */}
              <div className="pt-2.5 border-t border-outline-variant flex items-center justify-between gap-2">
                <span className="text-[11px] font-mono uppercase tracking-wider text-on-surface-muted whitespace-nowrap">
                  {t.fontSizeLabel}
                </span>
                <div className="flex items-center gap-1 font-mono text-[11px] flex-shrink-0">
                  <button
                    type="button"
                    onClick={onDecreaseFont}
                    className={`h-7 px-2 whitespace-nowrap border border-outline-variant bg-surface-dim text-on-surface-variant hover:text-on-surface hover:bg-surface-variant ${radiusCls}`}
                    title={t.decreaseFont}
                  >
                    A-
                  </button>
                  <span className="tabular-nums text-on-surface-muted w-11 text-center whitespace-nowrap">
                    {fontSize}px
                  </span>
                  <button
                    type="button"
                    onClick={onIncreaseFont}
                    className={`h-7 px-2 whitespace-nowrap border border-outline-variant bg-surface-dim text-on-surface-variant hover:text-on-surface hover:bg-surface-variant ${radiusCls}`}
                    title={t.increaseFont}
                  >
                    A+
                  </button>
                </div>
              </div>

              {/* Language Setting */}
              <div className="space-y-1.5 pt-2.5 border-t border-outline-variant">
                <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-on-surface-muted">
                  <Globe className="w-3 h-3 flex-shrink-0" {...iconProps} />
                  <span>{t.language}</span>
                </div>
                <div className={`grid grid-cols-2 gap-1 p-0.5 bg-surface-dim border border-outline-variant ${radiusCls}`}>
                  <button
                    type="button"
                    onClick={() => onChangeLocale('zh-TW')}
                    className={`h-7 px-2 min-w-0 whitespace-nowrap truncate text-xs font-medium transition-colors ${radiusCls} ${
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
                    className={`h-7 px-2 min-w-0 whitespace-nowrap truncate text-xs font-medium transition-colors ${radiusCls} ${
                      locale === 'en'
                        ? 'bg-surface-container-highest text-on-surface'
                        : 'text-on-surface-muted hover:text-on-surface'
                    }`}
                  >
                    {t.langEn}
                  </button>
                </div>
              </div>

              {/* Version + In-App Update Check */}
              <div className="space-y-1.5 pt-2.5 border-t border-outline-variant">
                <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-on-surface-muted">
                  <RefreshCw className="w-3 h-3 flex-shrink-0" {...iconProps} />
                  <span>{t.checkUpdate}</span>
                </div>
                <div className="flex items-center justify-between gap-2 px-0.5">
                  <span
                    className="text-xs font-mono text-on-surface-variant tabular-nums min-w-0 truncate"
                    title={`${t.settingsVersionLabel} · v${__APP_VERSION__}`}
                  >
                    {t.settingsVersionLabel} · v{__APP_VERSION__}
                  </span>
                  <button
                    type="button"
                    onClick={onCheckUpdate}
                    disabled={
                      updateCheckStatus === 'checking' ||
                      updateCheckStatus === 'downloading' ||
                      updateCheckStatus === 'verifying' ||
                      updateCheckStatus === 'saving' ||
                      updateCheckStatus === 'applying' ||
                      updateCheckStatus === 'restarting'
                    }
                    className={`h-7 px-2.5 flex-shrink-0 whitespace-nowrap border border-outline-variant bg-surface-dim text-xs text-on-surface-variant hover:text-on-surface hover:bg-surface-variant disabled:opacity-40 disabled:pointer-events-none transition-colors ${radiusCls}`}
                  >
                    {t.checkUpdate}
                  </button>
                </div>
                {(updateCheckStatus === 'checking' ||
                  updateCheckStatus === 'no-update' ||
                  updateCheckStatus === 'error' ||
                  updateCheckStatus === 'offline') && (
                  <p className="text-[11px] text-on-surface-muted px-0.5 leading-snug">
                    {updateCheckStatus === 'checking' && t.updateChecking}
                    {updateCheckStatus === 'no-update' && t.updateUpToDate}
                    {updateCheckStatus === 'error' &&
                      (updateCheckErrorCode === 'signature-invalid'
                        ? t.updateErrorSignature
                        : t.updateFailed)}
                    {updateCheckStatus === 'offline' && t.updateOffline}
                  </p>
                )}
                {updateCheckStatus === 'available' && availableUpdateVersion && (
                  <div className="flex items-center justify-between gap-2 px-0.5">
                    <span
                      className="text-[11px] font-mono text-accent min-w-0 truncate"
                      title={t.updateAvailableTitle(availableUpdateVersion)}
                    >
                      {t.updateAvailableTitle(availableUpdateVersion)}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setSettingsOpen(false);
                        onStartUpdate();
                      }}
                      className={`h-6 px-2 flex-shrink-0 whitespace-nowrap bg-accent hover:bg-accent-hover text-accent-foreground text-[11px] font-medium transition-colors ${radiusCls}`}
                    >
                      {t.updateConfirm}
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
                  className={`w-full h-7 px-2.5 whitespace-nowrap flex items-center justify-center gap-1.5 border border-outline-variant bg-surface-dim hover:bg-surface-variant text-xs text-on-surface-variant hover:text-on-surface transition-colors ${radiusCls}`}
                >
                  <RotateCcw className="w-3.5 h-3.5 flex-shrink-0" {...iconProps} />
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
