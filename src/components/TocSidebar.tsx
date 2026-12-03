import { useEffect, useRef, useState } from 'react';
import { ListTree, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import type { Translations } from '../i18n/translations';
import { buildTocTree } from '../utils/toc';
import type { TocNode } from '../utils/toc';
import type { OutlineHeading } from '../types/document';
import {
  clampTocWidth,
  TOC_DEFAULT_WIDTH,
  TOC_WIDTH_STORAGE_KEY,
} from '../utils/tocSidebarWidth';

export interface TocSidebarProps {
  readonly headings: readonly OutlineHeading[];
  readonly activeHeadingId: string | null;
  readonly collapsed: boolean;
  readonly onToggleCollapsed: () => void;
  readonly onJumpToHeading: (headingId: string) => void;
  readonly t: Translations;
}

const LEVEL_INDENT = ['pl-2.5', 'pl-5', 'pl-8'] as const;

function readStoredTocWidth(): number {
  try {
    const raw = window.localStorage.getItem(TOC_WIDTH_STORAGE_KEY);
    if (!raw) return TOC_DEFAULT_WIDTH;
    return clampTocWidth(Number.parseInt(raw, 10));
  } catch {
    return TOC_DEFAULT_WIDTH;
  }
}

function persistTocWidth(width: number): void {
  try {
    window.localStorage.setItem(TOC_WIDTH_STORAGE_KEY, String(width));
  } catch {
    // Storage unavailable (web fallback without access): width just won't persist.
  }
}

function TocItem({ node, depth, activeHeadingId, onJumpToHeading, registerItem, t }: {
  node: TocNode;
  depth: number;
  activeHeadingId: string | null;
  onJumpToHeading: (headingId: string) => void;
  registerItem: (id: string, el: HTMLButtonElement | null) => void;
  t: Translations;
}) {
  const { heading } = node;
  const isActive = heading.id === activeHeadingId;
  const indent = LEVEL_INDENT[Math.min(Math.max(depth, 0), LEVEL_INDENT.length - 1)];
  return (
    <li>
      <button
        type="button"
        ref={(el) => registerItem(heading.id, el)}
        onClick={() => onJumpToHeading(heading.id)}
        title={heading.text}
        aria-current={isActive ? 'true' : undefined}
        className={`w-full text-left text-xs leading-snug transition-colors truncate py-1 pr-2 ${indent} ${
          isActive
            ? 'text-accent font-medium'
            : 'text-on-surface-muted hover:text-on-surface'
        }`}
      >
        {heading.text}
      </button>
      {node.children.length > 0 && (
        <ul>
          {node.children.map((child) => (
            <TocItem
              key={child.heading.id}
              node={child}
              depth={depth + 1}
              activeHeadingId={activeHeadingId}
              onJumpToHeading={onJumpToHeading}
              registerItem={registerItem}
              t={t}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

export function TocSidebar({
  headings,
  activeHeadingId,
  collapsed,
  onToggleCollapsed,
  onJumpToHeading,
  t,
}: TocSidebarProps) {
  const navRef = useRef<HTMLElement>(null);
  const itemRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

  // Resizable width (drag the right edge; persisted across restarts).
  const [width, setWidth] = useState<number>(readStoredTocWidth);
  const dragRef = useRef<{ startX: number; startWidth: number } | null>(null);
  const widthRef = useRef(width);
  widthRef.current = width;

  const handleResizeStart = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragRef.current = { startX: e.clientX, startWidth: widthRef.current };
    e.currentTarget.setPointerCapture(e.pointerId);
    // Dragging must not select preview/TOC text underneath.
    document.body.style.userSelect = 'none';
  };

  const handleResizeMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    setWidth(clampTocWidth(drag.startWidth + (e.clientX - drag.startX)));
  };

  const handleResizeEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    dragRef.current = null;
    e.currentTarget.releasePointerCapture(e.pointerId);
    document.body.style.userSelect = '';
    persistTocWidth(widthRef.current);
  };

  const handleResizeReset = () => {
    setWidth(TOC_DEFAULT_WIDTH);
    persistTocWidth(TOC_DEFAULT_WIDTH);
  };

  const registerItem = (id: string, el: HTMLButtonElement | null) => {
    if (el) {
      itemRefs.current.set(id, el);
    } else {
      itemRefs.current.delete(id);
    }
  };

  // Follow-scroll: when the active heading changes (preview scroll, keyboard
  // heading selection, document switch), scroll the matching TOC entry into
  // view — but only the nav's own scrollTop, never the preview container, so
  // highlighting and scrolling cannot feed back into each other.
  useEffect(() => {
    if (collapsed || !activeHeadingId) return;
    const nav = navRef.current;
    const item = itemRefs.current.get(activeHeadingId);
    if (!nav || !item) return;
    const navRect = nav.getBoundingClientRect();
    const itemRect = item.getBoundingClientRect();
    if (itemRect.top < navRect.top) {
      nav.scrollTop += itemRect.top - navRect.top;
    } else if (itemRect.bottom > navRect.bottom) {
      nav.scrollTop += itemRect.bottom - navRect.bottom;
    }
  }, [activeHeadingId, collapsed, headings]);

  if (headings.length === 0) return null;
  const tree = buildTocTree(headings);

  // Collapsed: a slim rail that keeps the expand button reachable. Note that
  // collapsing reflows the preview and shifts heading positions vertically;
  // App re-measures the scroll offsets whenever the collapsed state changes.
  if (collapsed) {
    return (
      <div className="flex-shrink-0 w-9 h-full flex flex-col items-center border-r border-outline-variant bg-surface-container-low py-3">
        <button
          type="button"
          onClick={onToggleCollapsed}
          title={t.tocExpand}
          aria-label={t.tocExpand}
          className="p-1.5 text-on-surface-muted hover:text-on-surface hover:bg-surface-variant rounded-md transition-colors"
        >
          <PanelLeftOpen className="w-4 h-4" strokeWidth={1.5} />
        </button>
        <div className="mt-3 text-accent">
          <ListTree className="w-4 h-4" strokeWidth={1.5} />
        </div>
      </div>
    );
  }

  return (
    <div className="flex-shrink-0 relative h-full flex">
      <nav
        ref={navRef}
        aria-label={t.tocTitle}
        style={{ width }}
        className="h-full overflow-y-auto border-r border-outline-variant bg-surface-container-low py-3"
      >
        <div className="flex items-center justify-between px-2.5 pb-2">
          <span className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-widest text-on-surface-muted">
            <ListTree className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>{t.tocTitle}</span>
          </span>
          <button
            type="button"
            onClick={onToggleCollapsed}
            title={t.tocCollapse}
            aria-label={t.tocCollapse}
            className="p-1 text-on-surface-muted hover:text-on-surface hover:bg-surface-variant rounded-[3px] transition-colors"
          >
            <PanelLeftClose className="w-3.5 h-3.5" strokeWidth={1.5} />
          </button>
        </div>
        <ul>
          {tree.map((node) => (
            <TocItem
              key={node.heading.id}
              node={node}
              depth={0}
              activeHeadingId={activeHeadingId}
              onJumpToHeading={onJumpToHeading}
              registerItem={registerItem}
              t={t}
            />
          ))}
        </ul>
      </nav>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={t.tocResize}
        title={t.tocResize}
        onPointerDown={handleResizeStart}
        onPointerMove={handleResizeMove}
        onPointerUp={handleResizeEnd}
        onPointerCancel={handleResizeEnd}
        onDoubleClick={handleResizeReset}
        className="w-1.5 h-full cursor-col-resize flex-shrink-0 hover:bg-accent/40 active:bg-accent/60 transition-colors touch-none"
      />
    </div>
  );
}
