import { useEffect, useRef } from 'react';
import { ListTree, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import type { Translations } from '../i18n/translations';
import { buildTocTree } from '../utils/toc';
import type { TocNode } from '../utils/toc';
import type { OutlineHeading } from '../types/document';

export interface TocSidebarProps {
  readonly headings: readonly OutlineHeading[];
  readonly activeHeadingId: string | null;
  readonly collapsed: boolean;
  /** Explicit sidebar width in px (resizable sidebar); falls back to the fixed default. */
  readonly width?: number;
  readonly onToggleCollapsed: () => void;
  readonly onJumpToHeading: (headingId: string) => void;
  readonly t: Translations;
}

const LEVEL_INDENT = ['pl-2.5', 'pl-5', 'pl-8'] as const;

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
  width,
  onToggleCollapsed,
  onJumpToHeading,
  t,
}: TocSidebarProps) {
  const navRef = useRef<HTMLElement>(null);
  const itemRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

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
    <nav
      ref={navRef}
      aria-label={t.tocTitle}
      style={width !== undefined ? { width } : undefined}
      className="flex-shrink-0 h-full overflow-y-auto border-r border-outline-variant bg-surface-container-low py-3"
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
  );
}
