import { useEffect, useRef, useState } from 'react';
import { Plus, X } from 'lucide-react';
import type { StylePreset, Translations } from '../i18n/translations';
import type { MarkdownDocument } from '../types/document';
import {
  beginTabRenameGuard,
  consumeTabRenameBlurCommit,
  createTabRenameGuard,
  getTabDisplayName,
  getTabTooltip,
  markTabRenameHandled,
  MAX_TAB_DISPLAY_NAME_LENGTH,
  resolveTabRenameKeyAction,
  type TabRenameGuard,
} from '../utils/tabRename';
import { getDropSide, resolveKeyboardReorder } from '../utils/tabReorder';

export interface TabBarProps {
  readonly documents: readonly MarkdownDocument[];
  readonly activeId: string;
  readonly stylePreset: StylePreset;
  readonly onSelectTab: (id: string) => void;
  readonly onRenameTab: (id: string, nextDisplayName: string) => void;
  readonly onCloseTab: (id: string) => void;
  readonly onNewTab: () => void;
  readonly onReorderTab: (sourceId: string, targetId: string, placeBefore: boolean) => void;
  readonly t: Translations;
}

export function TabBar({
  documents,
  activeId,
  stylePreset,
  onSelectTab,
  onRenameTab,
  onCloseTab,
  onNewTab,
  onReorderTab,
  t,
}: TabBarProps) {
  const isSwiss = stylePreset === 'swiss';
  const isStudio = stylePreset === 'studio';
  const isPaper = stylePreset === 'paper';
  const isMono = stylePreset === 'mono';
  const isTerminal = stylePreset === 'terminal';

  const [editingTabId, setEditingTabId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState<string>('');

  // Tab drag-to-reorder state. The ref is the source of truth during native
  // drag events (state updates may not be flushed between dragstart and the
  // first dragover); the state copy drives the drop indicator.
  const draggingIdRef = useRef<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{ id: string; side: 'before' | 'after' } | null>(
    null
  );

  const clearDragState = () => {
    draggingIdRef.current = null;
    setDropTarget(null);
  };

  const inputRef = useRef<HTMLInputElement>(null);
  const renameGuardRef = useRef<TabRenameGuard>(createTabRenameGuard());

  // Auto-focus and select all text only when entering edit mode for a tab
  useEffect(() => {
    if (!editingTabId) return;
    const el = inputRef.current;
    if (!el) return;
    el.focus();
    el.select();
  }, [editingTabId]);

  // Cleanly exit edit mode if the tab being edited is closed externally
  useEffect(() => {
    if (editingTabId && !documents.some((doc) => doc.id === editingTabId)) {
      beginTabRenameGuard(renameGuardRef.current);
      setEditingTabId(null);
      setDraftName('');
    }
  }, [editingTabId, documents]);

  // Paper: Auto-hide TabBar when there are no open tabs
  if (isPaper && documents.length === 0) {
    return null;
  }

  const startEditing = (doc: MarkdownDocument) => {
    beginTabRenameGuard(renameGuardRef.current);
    setDraftName(getTabDisplayName(doc));
    setEditingTabId(doc.id);
  };

  const commitRename = (id: string, value: string) => {
    markTabRenameHandled(renameGuardRef.current);
    setEditingTabId(null);
    setDraftName('');
    onRenameTab(id, value);
  };

  const cancelRename = () => {
    markTabRenameHandled(renameGuardRef.current);
    setEditingTabId(null);
    setDraftName('');
  };

  const handleCloseTab = (id: string) => {
    if (editingTabId === id) {
      cancelRename();
    }
    onCloseTab(id);
  };

  const inputRadiusCls = isTerminal
    ? 'rounded-none'
    : isMono
      ? 'rounded-[2px]'
      : 'rounded-[3px]';

  const renderTabLabel = (
    doc: MarkdownDocument,
    isEditing: boolean,
    displayName: string
  ) => {
    if (isEditing) {
      return (
        <input
          ref={inputRef}
          type="text"
          value={draftName}
          maxLength={MAX_TAB_DISPLAY_NAME_LENGTH}
          data-tab-rename-input=""
          aria-label={t.renameTabInputLabel}
          draggable={false}
          onChange={(e) => setDraftName(e.target.value)}
          onCompositionStart={() => {
            renameGuardRef.current.isComposing = true;
          }}
          onCompositionEnd={() => {
            renameGuardRef.current.isComposing = false;
          }}
          onKeyDown={(e) => {
            e.stopPropagation();
            const action = resolveTabRenameKeyAction(renameGuardRef.current.isComposing, {
              key: e.key,
              isComposing: e.nativeEvent.isComposing,
              keyCode: e.keyCode,
            });
            if (action === 'commit') {
              e.preventDefault();
              commitRename(doc.id, e.currentTarget.value);
            } else if (action === 'cancel') {
              e.preventDefault();
              cancelRename();
            }
          }}
          onBlur={(e) => {
            if (!consumeTabRenameBlurCommit(renameGuardRef.current)) {
              return;
            }
            const finalValue = e.currentTarget.value;
            setEditingTabId(null);
            setDraftName('');
            onRenameTab(doc.id, finalValue);
          }}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          onDragStart={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          className={`w-28 min-w-[72px] max-w-[150px] bg-surface-container text-on-surface text-[12px] font-mono px-1 py-0.5 border border-accent focus:outline-none select-text ${inputRadiusCls}`}
        />
      );
    }

    return (
      <span
        className="truncate text-[12px]"
        onDoubleClick={(e) => {
          e.stopPropagation();
          startEditing(doc);
        }}
      >
        {displayName}
      </span>
    );
  };

  const getTabInteractionProps = (doc: MarkdownDocument, isEditing: boolean) => ({
    role: 'tab' as const,
    'aria-selected': doc.id === activeId,
    tabIndex: 0,
    draggable: !isEditing,
    title: getTabTooltip(doc, t.renameTabHint),
    onClick: () => {
      if (!isEditing) {
        onSelectTab(doc.id);
      }
    },
    onMouseDown: (e: React.MouseEvent<HTMLDivElement>) => {
      if (e.button === 1) {
        e.preventDefault();
      }
    },
    onAuxClick: (e: React.MouseEvent<HTMLDivElement>) => {
      if (e.button === 1) {
        e.preventDefault();
        e.stopPropagation();
        handleCloseTab(doc.id);
      }
    },
    onKeyDown: (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (isEditing) return;
      // Keyboard alternative to dragging: Alt+Left/Right moves the tab one slot.
      if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        const plan = resolveKeyboardReorder(
          documents,
          doc.id,
          e.key === 'ArrowLeft' ? 'left' : 'right'
        );
        if (plan) {
          e.preventDefault();
          e.stopPropagation();
          onReorderTab(doc.id, plan.targetId, plan.placeBefore);
        }
        return;
      }
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onSelectTab(doc.id);
      }
    },
    onDragStart: (e: React.DragEvent<HTMLDivElement>) => {
      if (isEditing) {
        e.preventDefault();
        return;
      }
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', doc.id);
      draggingIdRef.current = doc.id;
    },
    onDragOver: (e: React.DragEvent<HTMLDivElement>) => {
      // Only react to our own internal tab drags: OS file drags keep the
      // App-level drop-to-open behavior untouched.
      if (draggingIdRef.current === null || draggingIdRef.current === doc.id) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      setDropTarget({
        id: doc.id,
        side: getDropSide(e.clientX, e.currentTarget.getBoundingClientRect()),
      });
    },
    onDragLeave: (e: React.DragEvent<HTMLDivElement>) => {
      const next = e.relatedTarget as Node | null;
      if (next && e.currentTarget.contains(next)) return;
      if (draggingIdRef.current !== null) {
        setDropTarget(null);
      }
    },
    onDrop: (e: React.DragEvent<HTMLDivElement>) => {
      const sourceId = draggingIdRef.current;
      if (sourceId === null || sourceId === doc.id) {
        clearDragState();
        return;
      }
      e.preventDefault();
      const side = getDropSide(e.clientX, e.currentTarget.getBoundingClientRect());
      clearDragState();
      onReorderTab(sourceId, doc.id, side === 'before');
    },
    onDragEnd: () => {
      clearDragState();
    },
  });

  return (
    <div
      className={`h-[34px] flex-shrink-0 border-b border-outline-variant flex items-end overflow-x-auto overflow-y-visible no-scrollbar select-none ${
        isSwiss || isTerminal
          ? 'bg-surface-dim px-0 gap-0'
          : isPaper
            ? 'bg-surface px-4 gap-4'
            : 'bg-surface-dim px-2 gap-0'
      }`}
      role="tablist"
      aria-label="Open Markdown files"
    >
      {documents.map((doc, idx) => {
        const isActive = doc.id === activeId;
        const isEditing = doc.id === editingTabId;
        const displayName = getTabDisplayName(doc);
        const nextDoc = documents[idx + 1];
        const isNextActive = nextDoc?.id === activeId;
        const tabInteractionProps = getTabInteractionProps(doc, isEditing);
        const dropIndicatorBefore =
          dropTarget?.id === doc.id && dropTarget.side === 'before' ? (
            <span
              className="absolute -left-px top-0 bottom-0 w-[2px] bg-accent z-20"
              aria-hidden="true"
            />
          ) : null;
        const dropIndicatorAfter =
          dropTarget?.id === doc.id && dropTarget.side === 'after' ? (
            <span
              className="absolute -right-px top-0 bottom-0 w-[2px] bg-accent z-20"
              aria-hidden="true"
            />
          ) : null;

        if (isTerminal) {
          return (
            <div
              key={doc.id}
              {...tabInteractionProps}
              className={`group relative flex items-center gap-1.5 h-[34px] px-3 border-r border-outline-variant text-xs font-mono cursor-pointer transition-colors flex-shrink-0 max-w-[240px] ${
                isActive
                  ? '-mb-px h-[35px] bg-surface text-on-surface font-medium'
                  : 'bg-surface-dim text-on-surface-muted hover:bg-surface-container-low hover:text-on-surface'
              }`}
            >
              {isActive && (
                <span className="absolute left-0 right-0 top-0 h-[2px] bg-accent" />
              )}
              {isActive && (
                <span className="text-accent font-semibold select-none" aria-hidden="true">
                  &gt;
                </span>
              )}
              {renderTabLabel(doc, isEditing, displayName)}
              {doc.isDirty && (
                <span
                  className="text-accent font-semibold text-[11px] flex-shrink-0"
                  title={t.unsavedLabel}
                  aria-label={t.unsavedLabel}
                >
                  *
                </span>
              )}
              {dropIndicatorBefore}
              {dropIndicatorAfter}
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                }}
                onDoubleClick={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  handleCloseTab(doc.id);
                }}
                aria-label={`${t.closeTabPrefix} ${displayName}`}
                className={`px-0.5 text-[11px] font-mono hover:text-on-surface transition-opacity ${
                  isActive
                    ? 'opacity-80 hover:opacity-100 text-on-surface-muted'
                    : 'opacity-0 group-hover:opacity-80 hover:!opacity-100 text-on-surface-muted'
                }`}
              >
                [x]
              </button>
            </div>
          );
        }

        if (isSwiss) {
          return (
            <div
              key={doc.id}
              {...tabInteractionProps}
              className={`group relative flex items-center gap-2 h-[34px] px-3 border-r border-outline-variant text-xs font-mono cursor-pointer transition-colors flex-shrink-0 max-w-[220px] ${
                isActive
                  ? '-mb-px h-[35px] bg-surface text-on-surface font-medium'
                  : 'bg-surface-dim text-on-surface-muted hover:bg-surface-container-low hover:text-on-surface'
              }`}
            >
              {isActive && (
                <span
                  className="w-[6px] h-[6px] rounded-[1px] bg-accent flex-shrink-0"
                  aria-hidden="true"
                />
              )}
              {renderTabLabel(doc, isEditing, displayName)}
              {doc.isDirty && (
                <span
                  className="w-1.5 h-1.5 rounded-[1px] bg-accent/80 flex-shrink-0"
                  title={t.unsavedLabel}
                  aria-label={t.unsavedLabel}
                />
              )}
              {dropIndicatorBefore}
              {dropIndicatorAfter}
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                }}
                onDoubleClick={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  handleCloseTab(doc.id);
                }}
                aria-label={`${t.closeTabPrefix} ${displayName}`}
                className={`p-0.5 rounded-[3px] hover:bg-surface-container-highest transition-opacity ${
                  isActive
                    ? 'opacity-75 hover:opacity-100 text-on-surface-muted'
                    : 'opacity-0 group-hover:opacity-75 hover:!opacity-100 text-on-surface-muted'
                }`}
              >
                <X className="w-3 h-3" strokeWidth={1.5} />
              </button>
            </div>
          );
        }

        if (isPaper) {
          return (
            <div
              key={doc.id}
              {...tabInteractionProps}
              className={`group relative flex items-center gap-1.5 h-[34px] px-0.5 text-xs font-mono cursor-pointer transition-colors flex-shrink-0 max-w-[220px] ${
                isActive
                  ? 'text-on-surface font-medium'
                  : 'text-on-surface-muted hover:text-on-surface'
              }`}
            >
              {isActive && (
                <span className="absolute left-0 right-0 -bottom-px h-[2px] bg-accent" />
              )}
              {renderTabLabel(doc, isEditing, displayName)}
              {doc.isDirty && (
                <span
                  className="w-1.5 h-1.5 rounded-full bg-accent flex-shrink-0"
                  title={t.unsavedLabel}
                  aria-label={t.unsavedLabel}
                />
              )}
              {dropIndicatorBefore}
              {dropIndicatorAfter}
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                }}
                onDoubleClick={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  handleCloseTab(doc.id);
                }}
                aria-label={`${t.closeTabPrefix} ${displayName}`}
                className={`p-0.5 rounded hover:bg-surface-container-high transition-opacity ${
                  isActive
                    ? 'opacity-75 hover:opacity-100 text-on-surface-muted'
                    : 'opacity-0 group-hover:opacity-75 hover:!opacity-100 text-on-surface-muted'
                }`}
              >
                <X className="w-3 h-3" strokeWidth={1.5} />
              </button>
            </div>
          );
        }

        // Studio & Mono: Seamless -mb-px active tab + top rule + short divider between inactive tabs
        const tabRadiusCls = isMono ? 'rounded-t-[2px]' : 'rounded-t-[6px]';
        const topRuleCls = isMono ? 'h-[2px] rounded-t-[2px]' : 'h-[1.5px] rounded-t-[6px]';

        return (
          <div key={doc.id} className="flex items-end flex-shrink-0">
            <div
              {...tabInteractionProps}
              className={`group relative flex items-center gap-2 px-3 text-xs font-mono cursor-pointer transition-colors flex-shrink-0 max-w-[220px] ${
                isActive
                  ? `-mb-px h-[31px] bg-surface border-t border-x border-outline-variant ${tabRadiusCls} text-on-surface font-medium z-10`
                  : `h-[30px] bg-transparent border-t border-x border-transparent text-on-surface-muted hover:bg-surface-container-low/70 hover:text-on-surface ${tabRadiusCls}`
              }`}
            >
              {isActive && (
                <span className={`absolute left-0 right-0 -top-px bg-accent ${topRuleCls}`} />
              )}
              {renderTabLabel(doc, isEditing, displayName)}
              {doc.isDirty && (
                <span
                  className={`w-1.5 h-1.5 bg-accent flex-shrink-0 ${
                    isMono ? 'rounded-[1px]' : 'rounded-full'
                  }`}
                  title={t.unsavedLabel}
                  aria-label={t.unsavedLabel}
                />
              )}
              {dropIndicatorBefore}
              {dropIndicatorAfter}
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                }}
                onDoubleClick={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  handleCloseTab(doc.id);
                }}
                aria-label={`${t.closeTabPrefix} ${displayName}`}
                className={`p-0.5 ${
                  isMono ? 'rounded-[2px]' : 'rounded'
                } hover:bg-surface-container-highest transition-opacity ${
                  isActive
                    ? 'opacity-75 hover:opacity-100 text-on-surface-muted'
                    : 'opacity-0 group-hover:opacity-75 hover:!opacity-100 text-on-surface-muted'
                }`}
              >
                <X className="w-3 h-3" strokeWidth={1.5} />
              </button>
            </div>
            {(isStudio || isMono) && !isActive && !isNextActive && idx < documents.length - 1 && (
              <span
                className="h-3.5 w-px bg-outline-variant self-center mb-0.5 flex-shrink-0"
                aria-hidden="true"
              />
            )}
          </div>
        );
      })}

      <button
        type="button"
        onClick={onNewTab}
        title={t.newTabTitle}
        aria-label={t.newTab}
        className={`flex items-center justify-center text-on-surface-muted hover:text-on-surface transition-colors flex-shrink-0 ${
          isSwiss || isTerminal
            ? 'h-[34px] w-[34px] border-r border-outline-variant hover:bg-surface-container-low'
            : isPaper
              ? 'h-6 w-6 mb-1 rounded hover:bg-surface-container-high'
              : `h-6 w-6 mb-1 ml-1 ${isMono ? 'rounded-[2px]' : 'rounded'} hover:bg-surface-container`
        }`}
      >
        <Plus className="w-3.5 h-3.5" strokeWidth={1.5} />
      </button>
    </div>
  );
}
