import React, { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';

export interface RawEditorProps {
  readonly fileName: string;
  readonly content: string;
  readonly fontSize: number;
  readonly onChange: (nextContent: string) => void;
  readonly textareaRef?: React.RefObject<HTMLTextAreaElement>;
  readonly onScrollRatio?: (ratio: number) => void;
}

export function RawEditor({
  fileName,
  content,
  fontSize,
  onChange,
  textareaRef,
  onScrollRatio,
}: RawEditorProps) {
  const gutterRef = useRef<HTMLDivElement>(null);
  const mirrorRef = useRef<HTMLDivElement>(null);
  const internalTextareaRef = useRef<HTMLTextAreaElement>(null);
  const resolvedTextareaRef = textareaRef ?? internalTextareaRef;

  const lines = useMemo(() => content.split(/\r?\n/), [content]);
  const [lineHeights, setLineHeights] = useState<number[]>([]);

  // Unified minimum font size for both gutter and editor (Audit #9)
  const editorFontSize = Math.max(12, fontSize - 1);

  const measureLineHeights = useCallback(() => {
    const ta = resolvedTextareaRef.current;
    const mirror = mirrorRef.current;
    if (!ta || !mirror) return;

    const style = window.getComputedStyle(ta);
    const paddingLeft = parseFloat(style.paddingLeft) || 0;
    const paddingRight = parseFloat(style.paddingRight) || 0;
    const contentWidth = Math.max(0, ta.clientWidth - paddingLeft - paddingRight);
    if (contentWidth <= 0) return;

    mirror.style.width = `${contentWidth}px`;
    const children = mirror.children;
    const nextHeights: number[] = [];
    for (let i = 0; i < children.length; i += 1) {
      nextHeights.push((children[i] as HTMLElement).getBoundingClientRect().height);
    }
    setLineHeights(nextHeights);
  }, [resolvedTextareaRef]);

  useLayoutEffect(() => {
    measureLineHeights();
    const ta = resolvedTextareaRef.current;
    if (!ta || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measureLineHeights);
    ro.observe(ta);
    return () => ro.disconnect();
  }, [measureLineHeights, lines, editorFontSize]);

  const handleScroll = (e: React.UIEvent<HTMLTextAreaElement>) => {
    const el = e.currentTarget;
    if (gutterRef.current) {
      gutterRef.current.scrollTop = el.scrollTop;
    }
    if (onScrollRatio) {
      const max = el.scrollHeight - el.clientHeight;
      if (max > 0) {
        onScrollRatio(el.scrollTop / max);
      }
    }
  };

  return (
    <div className="relative flex-1 h-full flex bg-surface-dim min-w-0 overflow-hidden">
      {/* Hidden mirror for accurate wrapped line-height measurement */}
      <div
        ref={mirrorRef}
        aria-hidden="true"
        className="pointer-events-none invisible fixed -top-[9999px] left-0 font-mono whitespace-pre-wrap break-words"
        style={{ fontSize: `${editorFontSize}px`, lineHeight: 1.7 }}
      >
        {lines.map((line, idx) => (
          <div key={idx}>{line.length > 0 ? line : '\u00a0'}</div>
        ))}
      </div>

      {/* Synchronized line-number gutter */}
      <div
        ref={gutterRef}
        aria-hidden="true"
        className="w-12 flex-shrink-0 bg-surface-container-low border-r border-outline-variant py-4 pr-2.5 text-right font-mono text-on-surface-muted select-none overflow-hidden tabular-nums"
        style={{ fontSize: `${editorFontSize}px`, lineHeight: 1.7 }}
      >
        {lines.map((_, idx) => (
          <div
            key={idx}
            style={lineHeights[idx] ? { height: `${lineHeights[idx]}px` } : undefined}
          >
            {idx + 1}
          </div>
        ))}
      </div>

      {/* Editable Source Textarea with Soft Wrap (Audit #9) */}
      <textarea
        ref={resolvedTextareaRef}
        value={content}
        onChange={(e) => onChange(e.target.value)}
        onScroll={handleScroll}
        spellCheck={false}
        aria-label={`Raw Markdown source for ${fileName}`}
        className="flex-1 w-full h-full resize-none bg-surface-dim text-on-surface font-mono p-4 focus:outline-none selection:bg-accent/30 whitespace-pre-wrap break-words overflow-y-auto overflow-x-hidden"
        style={{ fontSize: `${editorFontSize}px`, lineHeight: 1.7 }}
      />
    </div>
  );
}
