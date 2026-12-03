import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import type { Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeHighlight from 'rehype-highlight';
import { Hash } from 'lucide-react';
import { slugifyHeading } from '../hooks/useOutline';
import type { StylePreset, Translations } from '../i18n/translations';
import type { DocumentStats, MarkdownDocument, WidthMode } from '../types/document';
import {
  adjustRangeForSegment,
  applyEmptyDocDraft,
  applySegmentCheckboxToggle,
  createImeGuardState,
  createRehypeTopLevelBlockLines,
  imeBlurCommit,
  imeCompositionEnd,
  imeCompositionStart,
  imeValueChange,
  preparePreviewMarkdown,
  replaceLineRange,
  resolveCancelEdit,
  shouldIgnoreEditorKeyDown,
  shouldIgnorePreviewClick,
  splitDocumentAroundRange,
  syncCancelBaseline,
  toggleTaskListCheckboxAtLine,
} from '../utils/previewEdit';
import type {
  CancelBaseline,
  ImeGuardState,
  LineRange,
  PendingCheckboxToggle,
} from '../utils/previewEdit';
import { CodeBlock } from './CodeBlock';
import { EditableTableBlock } from './EditableTable';
import { StyledTable } from './StyledTable';

export interface MarkdownViewerProps {
  readonly document: MarkdownDocument;
  readonly widthMode: WidthMode;
  readonly fontSize: number;
  readonly stylePreset: StylePreset;
  readonly stats?: DocumentStats;
  readonly editable?: boolean;
  readonly onUpdateContent?: (nextContent: string, options?: { isDirty?: boolean }) => void;
  readonly scrollContainerRef?: React.RefObject<HTMLDivElement>;
  readonly onScrollRatio?: (ratio: number) => void;
  readonly findQuery?: string;
  readonly activeFindIndex?: number;
  readonly onFindCountChange?: (count: number) => void;
  readonly t: Translations;
}

interface InlineEditSession {
  readonly sessionId: number;
  readonly docId: string;
  readonly anchorRange: LineRange;
  readonly anchorContent: string;
  readonly cancelBaseline: CancelBaseline;
  readonly beforeMarkdown: string;
  readonly afterMarkdown: string;
  readonly draftText: string;
  readonly isEmptyDoc: boolean;
}

interface PendingSwitchTarget {
  readonly rawRange: LineRange;
  readonly segment: 'before' | 'after';
}

interface BlockDataAttributes {
  'data-block-start'?: number;
  'data-block-end'?: number;
}

function extractBlockAttrs(
  props: Record<string, unknown>,
  isEditable: boolean
): { dataAttrs: BlockDataAttributes; editClass: string } {
  if (!isEditable) {
    return { dataAttrs: {}, editClass: '' };
  }
  const rawStart = props['data-block-start'];
  const rawEnd = props['data-block-end'];
  if (rawStart != null && rawEnd != null) {
    const start = Number(rawStart);
    const end = Number(rawEnd);
    if (Number.isFinite(start) && Number.isFinite(end)) {
      return {
        dataAttrs: { 'data-block-start': start, 'data-block-end': end },
        editClass: 'md-editable-block',
      };
    }
  }
  return { dataAttrs: {}, editClass: '' };
}

function extractNodeText(node: React.ReactNode): string {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extractNodeText).join('');
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    return extractNodeText(node.props.children);
  }
  return '';
}

function unwrapFindMarks(root: HTMLElement): void {
  const marks = root.querySelectorAll('mark.md-find-match');
  marks.forEach((mark) => {
    const parent = mark.parentNode;
    if (!parent) return;
    parent.replaceChild(window.document.createTextNode(mark.textContent ?? ''), mark);
    parent.normalize();
  });
}

function scrollMarkIntoView(mark: HTMLElement): void {
  mark.scrollIntoView({
    behavior: 'smooth',
    block: 'center',
    inline: 'nearest',
  });
}

function buildMarkdownComponents(
  t: Translations,
  stylePreset: StylePreset,
  isEditable: boolean,
  headingState: { counts: Map<string, number>; idx: number; h1Rendered?: boolean },
  docMeta?: { readonly name: string; readonly stats?: DocumentStats },
  onToggleTaskCheckbox?: (lineIndex: number) => void,
  onTaskCheckboxMouseDown?: (lineIndex: number) => void,
  tableEdit?: {
    readonly getBlockTextFor: (range: LineRange) => string;
    readonly onApply: (range: LineRange, nextBlockText: string) => void;
  }
): Components {
  const isSwiss = stylePreset === 'swiss';
  const isStudio = stylePreset === 'studio';
  const isPaper = stylePreset === 'paper';
  const isMono = stylePreset === 'mono';
  const isTerminal = stylePreset === 'terminal';

  const mediaRadiusCls = isTerminal
    ? 'rounded-none'
    : isMono
      ? 'rounded-[2px]'
      : isSwiss
        ? 'rounded-[4px]'
        : 'rounded-md';

  const nextHeadingId = (children: React.ReactNode): string => {
    headingState.idx += 1;
    const text = extractNodeText(children).trim();
    const base = slugifyHeading(text) || `section-${headingState.idx}`;
    const seen = headingState.counts.get(base) ?? 0;
    headingState.counts.set(base, seen + 1);
    return seen === 0 ? base : `${base}-${seen}`;
  };

  return {
    h1: ({ children, ...props }) => {
      const id = nextHeadingId(children);
      const { dataAttrs, editClass } = extractBlockAttrs(props as Record<string, unknown>, isEditable);
      const showPaperMeta = isPaper && !headingState.h1Rendered && Boolean(docMeta);
      headingState.h1Rendered = true;

      if (isPaper) {
        return (
          <div className="mt-1 mb-5">
            <h1
              id={id}
              {...dataAttrs}
              className={`scroll-mt-6 text-[29px] font-headline font-semibold tracking-tight text-heading-1 leading-snug ${editClass}`}
            >
              {children}
            </h1>
            {showPaperMeta && docMeta && (
              <div
                data-no-preview-edit="true"
                className="mt-2 flex flex-wrap items-center gap-2 text-xs font-mono text-on-surface-muted select-none"
              >
                <span>{docMeta.name}</span>
                {docMeta.stats && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{t.docMetaWords(docMeta.stats.wordCount)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{t.docMetaTables(docMeta.stats.tableCount)}</span>
                  </>
                )}
              </div>
            )}
          </div>
        );
      }

      if (isTerminal) {
        return (
          <h1
            id={id}
            {...dataAttrs}
            className={`scroll-mt-6 text-[1.6em] font-mono font-bold tracking-tight text-heading-1 terminal-glow mt-1 mb-5 pb-3 border-b-[3px] border-double border-outline leading-tight ${editClass}`}
          >
            <span className="mr-2 select-none" aria-hidden="true">
              #
            </span>
            {children}
          </h1>
        );
      }

      return (
        <h1
          id={id}
          {...dataAttrs}
          className={`scroll-mt-6 text-[1.75em] font-headline font-semibold tracking-tight text-heading-1 mt-1 mb-5 pb-3 border-b border-outline-variant leading-tight ${editClass}`}
        >
          {children}
        </h1>
      );
    },
    h2: ({ children, ...props }) => {
      const id = nextHeadingId(children);
      const { dataAttrs, editClass } = extractBlockAttrs(props as Record<string, unknown>, isEditable);
      return (
        <h2
          id={id}
          {...dataAttrs}
          className={`group scroll-mt-6 text-[1.28em] font-headline font-semibold tracking-tight text-heading-2 mt-9 mb-3 flex items-center gap-2 ${editClass}`}
        >
          {isTerminal && (
            <span className="text-accent font-mono select-none" aria-hidden="true">
              ##
            </span>
          )}
          <span>{children}</span>
          <a
            href={`#${id}`}
            aria-label="Link to section"
            className="opacity-0 group-hover:opacity-100 text-on-surface-muted hover:text-accent transition-opacity"
          >
            <Hash className="w-4 h-4" strokeWidth={1.5} />
          </a>
        </h2>
      );
    },
    h3: ({ children, ...props }) => {
      const id = nextHeadingId(children);
      const { dataAttrs, editClass } = extractBlockAttrs(props as Record<string, unknown>, isEditable);
      return (
        <h3
          id={id}
          {...dataAttrs}
          className={`scroll-mt-6 text-[1.08em] font-headline font-semibold text-heading-3 mt-6 mb-2 ${editClass}`}
        >
          {isTerminal && (
            <span className="text-accent/80 font-mono mr-1.5 select-none" aria-hidden="true">
              ###
            </span>
          )}
          {children}
        </h3>
      );
    },
    h4: ({ children, ...props }) => {
      const { dataAttrs, editClass } = extractBlockAttrs(props as Record<string, unknown>, isEditable);
      return (
        <h4
          {...dataAttrs}
          className={`text-[1em] font-headline font-semibold text-heading-3 mt-5 mb-2 ${editClass}`}
        >
          {children}
        </h4>
      );
    },
    h5: ({ children, ...props }) => {
      const { dataAttrs, editClass } = extractBlockAttrs(props as Record<string, unknown>, isEditable);
      return (
        <h5
          {...dataAttrs}
          className={`text-[0.95em] font-headline font-semibold text-on-surface-variant mt-4 mb-1.5 ${editClass}`}
        >
          {children}
        </h5>
      );
    },
    h6: ({ children, ...props }) => {
      const { dataAttrs, editClass } = extractBlockAttrs(props as Record<string, unknown>, isEditable);
      return (
        <h6
          {...dataAttrs}
          className={`text-[0.9em] font-headline font-semibold text-on-surface-muted mt-4 mb-1.5 ${editClass}`}
        >
          {children}
        </h6>
      );
    },
    p: ({ children, ...props }) => {
      const { dataAttrs, editClass } = extractBlockAttrs(props as Record<string, unknown>, isEditable);
      const leadingCls = isPaper
        ? 'leading-[1.82] my-4'
        : isTerminal
          ? 'leading-[1.78] my-3.5'
          : isStudio || isMono
            ? 'leading-[1.76] my-3.5'
            : 'leading-[1.74] my-3.5';
      return (
        <p {...dataAttrs} className={`${leadingCls} text-on-surface-variant ${editClass}`}>
          {children}
        </p>
      );
    },
    strong: ({ children }) => (
      <strong className="font-semibold text-on-surface">{children}</strong>
    ),
    a: ({ href, children }) => (
      <a
        href={href}
        target={href?.startsWith('#') ? undefined : '_blank'}
        rel={href?.startsWith('#') ? undefined : 'noreferrer'}
        className="text-accent underline decoration-accent/40 underline-offset-4 hover:text-accent-hover hover:decoration-accent transition-colors"
      >
        {children}
      </a>
    ),
    blockquote: ({ children, ...props }) => {
      const { dataAttrs, editClass } = extractBlockAttrs(props as Record<string, unknown>, isEditable);
      // Terminal: Dashed bordered retro TTY advisory box + > ADVISORY: label
      if (isTerminal) {
        return (
          <blockquote
            {...dataAttrs}
            className={`my-5 rounded-none bg-surface-container-low border border-dashed border-outline px-4 py-3 ${editClass}`}
          >
            <div className="text-[11px] font-mono font-semibold text-accent uppercase tracking-wider mb-1 select-none">
              &gt; ADVISORY:
            </div>
            <div className="[&>p]:my-1 [&>p]:text-[0.95em] [&>p]:text-on-surface-variant [&>p]:max-w-none">
              {children}
            </div>
          </blockquote>
        );
      }
      // Swiss: Square full 1px bordered callout box + Advisory header, zero left accent stripe
      if (isSwiss) {
        return (
          <blockquote
            {...dataAttrs}
            className={`my-5 rounded-[4px] bg-surface-container-low border border-outline-variant px-4 py-3 ${editClass}`}
          >
            <div className="text-[11px] font-mono uppercase tracking-wider text-accent mb-1 select-none">
              Advisory
            </div>
            <div className="[&>p]:my-1 [&>p]:text-[0.95em] [&>p]:text-on-surface-variant [&>p]:max-w-none">
              {children}
            </div>
          </blockquote>
        );
      }
      // Studio: Borderless 2px ice cyan left hairline
      if (isStudio) {
        return (
          <blockquote
            {...dataAttrs}
            className={`my-5 border-l-2 border-accent pl-4 py-0.5 ${editClass}`}
          >
            <div className="[&>p]:my-1 [&>p]:text-[0.96em] [&>p]:text-on-surface-variant">
              {children}
            </div>
          </blockquote>
        );
      }
      // Mono: Borderless 2px high-contrast monochrome left solid rule
      if (isMono) {
        return (
          <blockquote
            {...dataAttrs}
            className={`my-5 border-l-2 border-on-surface pl-4 py-0.5 ${editClass}`}
          >
            <div className="[&>p]:my-1 [&>p]:text-[0.96em] [&>p]:text-on-surface-variant">
              {children}
            </div>
          </blockquote>
        );
      }
      // Paper: Borderless quiet 2px hairline
      return (
        <blockquote
          {...dataAttrs}
          className={`my-6 border-l-2 border-outline pl-4 py-0.5 ${editClass}`}
        >
          <div className="[&>p]:my-1 [&>p]:text-[0.96em] [&>p]:text-on-surface-variant">
            {children}
          </div>
        </blockquote>
      );
    },
    table: ({ children, ...props }) => {
      const { dataAttrs, editClass } = extractBlockAttrs(props as Record<string, unknown>, isEditable);
      const rangeStart = dataAttrs['data-block-start'];
      const rangeEnd = dataAttrs['data-block-end'];
      if (editClass && tableEdit && rangeStart != null && rangeEnd != null) {
        const range: LineRange = { startLine: rangeStart, endLine: rangeEnd };
        return (
          <EditableTableBlock
            key={`${rangeStart}-${rangeEnd}`}
            getBlockText={() => tableEdit.getBlockTextFor(range)}
            onApply={(nextBlockText) => tableEdit.onApply(range, nextBlockText)}
            stylePreset={stylePreset}
            renderTable={(cells) => (
              <StyledTable stylePreset={stylePreset} t={t} editableCells={cells}>
                {children}
              </StyledTable>
            )}
            t={t}
          />
        );
      }
      if (editClass) {
        return (
          <div {...dataAttrs} className={editClass}>
            <StyledTable stylePreset={stylePreset} t={t}>
              {children}
            </StyledTable>
          </div>
        );
      }
      return (
        <StyledTable stylePreset={stylePreset} t={t}>
          {children}
        </StyledTable>
      );
    },
    pre: ({ children, ...props }) => {
      const { dataAttrs, editClass } = extractBlockAttrs(props as Record<string, unknown>, isEditable);
      if (editClass) {
        return (
          <div {...dataAttrs} className={editClass}>
            {children}
          </div>
        );
      }
      return <>{children}</>;
    },
    code: ({ className, children, ...rest }) => {
      const isBlock = Boolean(className) || String(children).includes('\n');
      if (isBlock) {
        return (
          <CodeBlock className={className} stylePreset={stylePreset} t={t}>
            {children}
          </CodeBlock>
        );
      }
      return (
        <code {...rest} className="vela-inline-code">
          {children}
        </code>
      );
    },
    ul: ({ children, className, ...props }) => {
      const isTaskList = className?.includes('contains-task-list');
      const { dataAttrs, editClass } = extractBlockAttrs(props as Record<string, unknown>, isEditable);
      return (
        <ul
          {...dataAttrs}
          className={`${
            isTaskList
              ? isSwiss
                ? 'my-4 space-y-2 rounded-[4px] border border-outline-variant bg-surface-container-low p-3.5 list-none'
                : 'my-4 space-y-2 list-none pl-0.5'
              : 'my-3.5 pl-5 space-y-1.5 list-disc marker:text-on-surface-muted text-on-surface-variant'
          } ${editClass}`}
        >
          {children}
        </ul>
      );
    },
    ol: ({ children, ...props }) => {
      const { dataAttrs, editClass } = extractBlockAttrs(props as Record<string, unknown>, isEditable);
      return (
        <ol
          {...dataAttrs}
          className={`my-3.5 pl-5 space-y-1.5 list-decimal marker:text-on-surface-muted marker:font-mono text-on-surface-variant ${editClass}`}
        >
          {children}
        </ol>
      );
    },
    li: ({ children, className }) => {
      const isTask = className?.includes('task-list-item');
      if (isTask) {
        return (
          <li className="flex items-start gap-2.5 text-[0.95em] text-on-surface-variant py-0.5">
            {children}
          </li>
        );
      }
      return <li className="leading-relaxed">{children}</li>;
    },
    input: ({ type, checked, ...props }) => {
      if (type === 'checkbox') {
        const rawTaskLine = (props as Record<string, unknown>)['data-task-line'];
        const taskLine =
          rawTaskLine != null && Number.isFinite(Number(rawTaskLine))
            ? Number(rawTaskLine)
            : null;
        const canToggle = Boolean(isEditable && onToggleTaskCheckbox && taskLine !== null);
        return (
          <input
            type="checkbox"
            checked={Boolean(checked)}
            readOnly={!canToggle}
            onMouseDown={(e) => {
              e.stopPropagation();
              if (canToggle && taskLine !== null && e.button === 0) {
                onTaskCheckboxMouseDown?.(taskLine);
              }
            }}
            onClick={(e) => e.stopPropagation()}
            onChange={
              canToggle && taskLine !== null
                ? (e) => {
                    e.stopPropagation();
                    onToggleTaskCheckbox?.(taskLine);
                  }
                : undefined
            }
            className={`vela-task-checkbox ${canToggle ? 'cursor-pointer' : ''}`}
          />
        );
      }
      return null;
    },
    hr: ({ ...props }) => {
      const { dataAttrs, editClass } = extractBlockAttrs(props as Record<string, unknown>, isEditable);
      if (editClass) {
        return (
          <div {...dataAttrs} className={`py-2 ${editClass}`}>
            <hr className="my-5 border-outline-variant" />
          </div>
        );
      }
      return <hr className="my-7 border-outline-variant" />;
    },
    img: ({ src, alt }) => (
      <figure className="my-5">
        <img
          src={src}
          alt={alt ?? ''}
          className={`max-w-full border border-outline-variant ${mediaRadiusCls}`}
        />
        {alt && (
          <figcaption className="mt-2 text-center text-xs font-mono text-on-surface-muted">
            {alt}
          </figcaption>
        )}
      </figure>
    ),
  };
}

function renderPreparedSegment(
  markdown: string,
  options: {
    readonly allowFrontmatter: boolean;
    readonly baseLineOffset: number;
    readonly isEditable: boolean;
    readonly stylePreset: StylePreset;
    readonly docMeta?: { readonly name: string; readonly stats?: DocumentStats };
    readonly t: Translations;
    readonly headingState: { counts: Map<string, number>; idx: number; h1Rendered?: boolean };
    readonly onToggleTaskCheckbox?: (lineIndex: number) => void;
    readonly onTaskCheckboxMouseDown?: (lineIndex: number) => void;
    readonly tableEdit?: {
      readonly getBlockTextFor: (range: LineRange) => string;
      readonly onApply: (range: LineRange, nextBlockText: string) => void;
    };
  }
): React.ReactNode {
  if (!markdown) return null;

  const prepared = preparePreviewMarkdown(markdown, {
    allowFrontmatter: options.allowFrontmatter,
    baseLineOffset: options.baseLineOffset,
  });

  const components = buildMarkdownComponents(
    options.t,
    options.stylePreset,
    options.isEditable,
    options.headingState,
    options.docMeta,
    options.onToggleTaskCheckbox,
    options.onTaskCheckboxMouseDown,
    options.tableEdit
  );

  const segmentRehypePlugins = options.isEditable
    ? [rehypeHighlight, createRehypeTopLevelBlockLines(prepared.bodyLineOffset)]
    : [rehypeHighlight];

  return (
    <>
      {prepared.frontmatter !== null && (
        <pre
          data-frontmatter="true"
          data-no-preview-edit="true"
          className={`mb-5 border border-outline-variant bg-surface-container-low px-4 py-3 text-xs font-mono text-on-surface-variant overflow-x-auto select-text ${
            options.stylePreset === 'terminal'
              ? 'rounded-none'
              : options.stylePreset === 'mono'
                ? 'rounded-[2px]'
                : options.stylePreset === 'swiss'
                  ? 'rounded-[4px]'
                  : 'rounded-md'
          }`}
        >
          {prepared.frontmatter}
        </pre>
      )}
      {prepared.body.length > 0 && (
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          rehypePlugins={segmentRehypePlugins}
          components={components}
        >
          {prepared.body}
        </ReactMarkdown>
      )}
    </>
  );
}

interface InlineBlockEditorProps {
  readonly value: string;
  readonly fontSize: number;
  readonly onChange: (value: string) => void;
  readonly onCommit: () => void;
  readonly onCancel: () => void;
  readonly t: Translations;
}

function InlineBlockEditor({
  value,
  fontSize,
  onChange,
  onCommit,
  onCancel,
  t,
}: InlineBlockEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [localValue, setLocalValue] = useState<string>(value);
  const imeStateRef = useRef<ImeGuardState>(createImeGuardState(value));

  const syncHeight = useCallback(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const minHeight = Math.max(44, Math.round(fontSize * 2.4));
    el.style.height = `${Math.max(el.scrollHeight, minHeight)}px`;
  }, [fontSize]);

  // Initial mount-only focus & caret placement so fontSize changes never reset selection.
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.focus();
    const endPos = el.value.length;
    el.setSelectionRange(endPos, endPos);
  }, []);

  // Keep textarea height synced on content or fontSize changes without touching caret/selection.
  useEffect(() => {
    syncHeight();
  }, [localValue, syncHeight]);

  // Keep local state aligned if value prop changes externally while not composing.
  useEffect(() => {
    if (!imeStateRef.current.composing && value !== imeStateRef.current.lastCommittedValue) {
      imeStateRef.current = createImeGuardState(value);
      setLocalValue(value);
    }
  }, [value]);

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const nextValue = e.target.value;
    setLocalValue(nextValue);
    const res = imeValueChange(imeStateRef.current, nextValue);
    imeStateRef.current = res.state;
    if (res.shouldEmit) {
      onChange(nextValue);
    }
  };

  const handleCompositionStart = () => {
    imeStateRef.current = imeCompositionStart(imeStateRef.current);
  };

  const handleCompositionEnd = (e: React.CompositionEvent<HTMLTextAreaElement>) => {
    const finalValue = e.currentTarget.value;
    setLocalValue(finalValue);
    const res = imeCompositionEnd(imeStateRef.current, finalValue);
    imeStateRef.current = res.state;
    if (res.shouldEmit) {
      onChange(finalValue);
    }
  };

  const flushAndCommit = (currentValue: string) => {
    const res = imeBlurCommit(imeStateRef.current, currentValue);
    imeStateRef.current = res.state;
    if (res.shouldEmit) {
      onChange(currentValue);
    }
    if (res.shouldCommit) {
      onCommit();
    }
  };

  const handleBlur = (e: React.FocusEvent<HTMLTextAreaElement>) => {
    flushAndCommit(e.currentTarget.value);
  };

  const handleDoneClick = () => {
    flushAndCommit(textareaRef.current?.value ?? localValue);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (
      shouldIgnoreEditorKeyDown(imeStateRef.current, {
        isComposing: e.nativeEvent.isComposing,
        keyCode: e.keyCode,
      })
    ) {
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onCancel();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      flushAndCommit(e.currentTarget.value);
    }
  };

  return (
    <div
      data-no-preview-edit="true"
      className="my-3 rounded-lg border-2 border-accent/75 bg-surface-container-low shadow-sm overflow-hidden"
    >
      <textarea
        ref={textareaRef}
        value={localValue}
        onChange={handleChange}
        onCompositionStart={handleCompositionStart}
        onCompositionEnd={handleCompositionEnd}
        onKeyDown={handleKeyDown}
        onBlur={handleBlur}
        spellCheck={false}
        placeholder={t.inlineEditPlaceholder}
        aria-label={t.inlineEditBlockTitle}
        style={{ fontSize: `${Math.max(12, fontSize - 1)}px` }}
        className="w-full block resize-none overflow-hidden bg-transparent text-on-surface font-mono leading-[1.65] px-3.5 py-2.5 focus:outline-none placeholder:text-outline/70"
      />
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 bg-surface-container border-t border-outline-variant/80 text-[11px] font-mono text-on-surface-variant">
        <span className="truncate">{t.inlineEditHint}</span>
        <div className="flex items-center gap-1.5 flex-shrink-0">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onCancel}
            className="px-2 py-0.5 rounded bg-surface-container-high hover:bg-surface-variant text-on-surface-variant hover:text-on-surface transition-colors"
          >
            {t.inlineEditCancel}
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleDoneClick}
            className="px-2 py-0.5 rounded bg-accent hover:bg-accent-hover text-accent-foreground font-medium transition-colors"
          >
            {t.inlineEditDone}
          </button>
        </div>
      </div>
    </div>
  );
}

export function MarkdownViewer({
  document: doc,
  widthMode,
  fontSize,
  stylePreset,
  stats,
  editable = false,
  onUpdateContent,
  scrollContainerRef,
  onScrollRatio,
  findQuery = '',
  activeFindIndex = 0,
  onFindCountChange,
  t,
}: MarkdownViewerProps) {
  const articleRef = useRef<HTMLElement>(null);
  const onFindCountChangeRef = useRef(onFindCountChange);
  onFindCountChangeRef.current = onFindCountChange;

  const [session, setSession] = useState<InlineEditSession | null>(null);
  const sessionRef = useRef<InlineEditSession | null>(null);
  sessionRef.current = session;
  const sessionCounterRef = useRef<number>(0);
  const closingRef = useRef<boolean>(false);
  const pendingSwitchTargetRef = useRef<PendingSwitchTarget | null>(null);
  const pendingCheckboxToggleRef = useRef<PendingCheckboxToggle | null>(null);

  const latestDocContentRef = useRef<string>(doc.content);
  latestDocContentRef.current = doc.content;
  const latestDocDirtyRef = useRef<boolean>(Boolean(doc.isDirty));
  latestDocDirtyRef.current = Boolean(doc.isDirty);

  const isEditingActive = Boolean(editable && session && session.docId === doc.id);

  // Cleanly end inline editing when switching tabs or leaving editable Preview mode
  useEffect(() => {
    if (session && (session.docId !== doc.id || !editable)) {
      closingRef.current = true;
      pendingSwitchTargetRef.current = null;
      pendingCheckboxToggleRef.current = null;
      setSession(null);
    }
  }, [doc.id, editable, session]);

  // Synchronize Escape-cancel baseline whenever an external save (Ctrl+S / Save As)
  // clears doc.isDirty mid-edit so subsequent Esc never restores stale dirty state.
  useEffect(() => {
    if (!session || session.docId !== doc.id) return;
    const nextBaseline = syncCancelBaseline(
      session.cancelBaseline,
      doc.content,
      Boolean(doc.isDirty)
    );
    if (nextBaseline !== session.cancelBaseline) {
      setSession((prev) =>
        prev && prev.sessionId === session.sessionId
          ? { ...prev, cancelBaseline: nextBaseline }
          : prev
      );
    }
  }, [doc.isDirty, doc.id, doc.content, session]);

  const startEditSession = useCallback(
    (
      range: LineRange,
      isEmptyDoc: boolean,
      overrides?: { readonly contentOverride?: string; readonly isDirtyOverride?: boolean }
    ) => {
      if (!editable || !onUpdateContent) return;
      const baseContent = overrides?.contentOverride ?? latestDocContentRef.current;
      const baseDirty = overrides?.isDirtyOverride ?? latestDocDirtyRef.current;
      closingRef.current = false;
      pendingSwitchTargetRef.current = null;
      pendingCheckboxToggleRef.current = null;
      const split = splitDocumentAroundRange(baseContent, range);
      const initialText = isEmptyDoc ? baseContent.replace(/\r\n/g, '\n') : split.blockText;
      sessionCounterRef.current += 1;
      setSession({
        sessionId: sessionCounterRef.current,
        docId: doc.id,
        anchorRange: split.range,
        anchorContent: baseContent,
        cancelBaseline: {
          content: baseContent,
          isDirty: baseDirty,
        },
        beforeMarkdown: isEmptyDoc ? '' : split.before,
        afterMarkdown: isEmptyDoc ? '' : split.after,
        draftText: initialText,
        isEmptyDoc,
      });
    },
    [editable, onUpdateContent, doc.id]
  );

  const handleDraftChange = useCallback(
    (nextDraft: string) => {
      if (!session || session.docId !== doc.id || !onUpdateContent) return;
      setSession((prev) => (prev ? { ...prev, draftText: nextDraft } : null));
      const nextContent = session.isEmptyDoc
        ? applyEmptyDocDraft(session.anchorContent, nextDraft)
        : replaceLineRange(session.anchorContent, session.anchorRange, nextDraft);
      if (nextContent !== latestDocContentRef.current) {
        latestDocContentRef.current = nextContent;
        latestDocDirtyRef.current = true;
        onUpdateContent(nextContent, { isDirty: true });
      }
    },
    [session, doc.id, onUpdateContent]
  );

  const handleCommitEdit = useCallback(() => {
    if (closingRef.current) return;

    const pendingCheckbox = pendingCheckboxToggleRef.current;
    pendingCheckboxToggleRef.current = null;

    const pendingSwitch = pendingSwitchTargetRef.current;
    pendingSwitchTargetRef.current = null;

    const activeSession = sessionRef.current;

    if (pendingCheckbox && activeSession && activeSession.docId === doc.id && onUpdateContent) {
      const currentContent = latestDocContentRef.current;
      const nextContent = applySegmentCheckboxToggle(
        activeSession.anchorContent,
        currentContent,
        pendingCheckbox
      );
      if (nextContent !== currentContent) {
        latestDocContentRef.current = nextContent;
        latestDocDirtyRef.current = true;
        onUpdateContent(nextContent, { isDirty: true });
      }
      closingRef.current = true;
      setSession(null);
      return;
    }

    if (pendingSwitch && activeSession && activeSession.docId === doc.id) {
      const currentContent = latestDocContentRef.current;
      const targetRange = adjustRangeForSegment(
        pendingSwitch.rawRange,
        pendingSwitch.segment,
        activeSession.anchorContent,
        currentContent
      );
      startEditSession(targetRange, false, {
        contentOverride: currentContent,
        isDirtyOverride: latestDocDirtyRef.current,
      });
      return;
    }

    closingRef.current = true;
    setSession(null);
  }, [doc.id, onUpdateContent, startEditSession]);

  const handleCancelEdit = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    pendingSwitchTargetRef.current = null;
    pendingCheckboxToggleRef.current = null;
    if (session && session.docId === doc.id && onUpdateContent) {
      const restored = resolveCancelEdit(session.cancelBaseline, latestDocContentRef.current);
      if (restored) {
        latestDocContentRef.current = restored.content;
        latestDocDirtyRef.current = restored.isDirty;
        onUpdateContent(restored.content, { isDirty: restored.isDirty });
      }
    }
    setSession(null);
  }, [session, doc.id, onUpdateContent]);

  const handleTaskCheckboxMouseDown = useCallback(
    (lineIndex: number, segment: 'before' | 'after') => {
      pendingSwitchTargetRef.current = null;
      pendingCheckboxToggleRef.current = { rawLineIndex: lineIndex, segment };
    },
    []
  );

  const handleToggleTaskCheckbox = useCallback(
    (lineIndex: number, segment?: 'before' | 'after') => {
      if (!editable || !onUpdateContent) return;
      const currentContent = latestDocContentRef.current;

      if (segment) {
        const activeSession = sessionRef.current;
        if (closingRef.current || !activeSession || activeSession.docId !== doc.id) {
          return;
        }
        pendingSwitchTargetRef.current = null;
        pendingCheckboxToggleRef.current = null;
        const nextContent = applySegmentCheckboxToggle(
          activeSession.anchorContent,
          currentContent,
          { rawLineIndex: lineIndex, segment }
        );
        if (nextContent !== currentContent) {
          latestDocContentRef.current = nextContent;
          latestDocDirtyRef.current = true;
          onUpdateContent(nextContent, { isDirty: true });
        }
        closingRef.current = true;
        setSession(null);
        return;
      }

      const nextContent = toggleTaskListCheckboxAtLine(currentContent, lineIndex);
      if (nextContent !== currentContent) {
        latestDocContentRef.current = nextContent;
        latestDocDirtyRef.current = true;
        onUpdateContent(nextContent, { isDirty: true });
      }
    },
    [editable, onUpdateContent, doc.id]
  );

  const handleArticleMouseDown = useCallback(
    (e: React.MouseEvent<HTMLElement>) => {
      if (!isEditingActive || !session) return;
      pendingCheckboxToggleRef.current = null;

      const rawTarget = e.target as Node | null;
      const targetEl =
        rawTarget instanceof HTMLElement
          ? rawTarget
          : rawTarget?.parentElement ?? null;

      if (
        shouldIgnorePreviewClick({
          target: targetEl,
          selectedText: '',
          button: e.button,
          metaKey: e.metaKey,
          ctrlKey: e.ctrlKey,
          shiftKey: e.shiftKey,
          altKey: e.altKey,
        })
      ) {
        pendingSwitchTargetRef.current = null;
        return;
      }

      const blockEl = targetEl?.closest<HTMLElement>('[data-block-start][data-block-end]');
      if (!blockEl) {
        pendingSwitchTargetRef.current = null;
        return;
      }

      const startLine = Number(blockEl.dataset.blockStart);
      const endLine = Number(blockEl.dataset.blockEnd);
      if (Number.isFinite(startLine) && Number.isFinite(endLine)) {
        const segment: 'before' | 'after' = blockEl.closest('[data-preview-segment="after"]')
          ? 'after'
          : 'before';
        pendingSwitchTargetRef.current = {
          rawRange: { startLine, endLine },
          segment,
        };
      } else {
        pendingSwitchTargetRef.current = null;
      }
    },
    [isEditingActive, session]
  );

  const handlePreviewClick = useCallback(
    (e: React.MouseEvent<HTMLElement>) => {
      if (!editable || !onUpdateContent) return;

      // If editing is active and a pending switch target wasn't consumed by blur
      // (e.g., textarea was already unfocused), commit & switch now.
      if (isEditingActive) {
        if (pendingSwitchTargetRef.current) {
          handleCommitEdit();
        }
        return;
      }

      const rawTarget = e.target as Node | null;
      const targetEl =
        rawTarget instanceof HTMLElement
          ? rawTarget
          : rawTarget?.parentElement ?? null;

      const selectedText = window.getSelection?.()?.toString() ?? '';
      if (
        shouldIgnorePreviewClick({
          target: targetEl,
          selectedText,
          button: e.button,
          metaKey: e.metaKey,
          ctrlKey: e.ctrlKey,
          shiftKey: e.shiftKey,
          altKey: e.altKey,
        })
      ) {
        return;
      }

      const blockEl = targetEl?.closest<HTMLElement>('[data-block-start][data-block-end]');

      if (blockEl) {
        const startLine = Number(blockEl.dataset.blockStart);
        const endLine = Number(blockEl.dataset.blockEnd);
        if (Number.isFinite(startLine) && Number.isFinite(endLine)) {
          startEditSession({ startLine, endLine }, false);
          return;
        }
      }

      if (doc.content.trim().length === 0) {
        startEditSession({ startLine: 0, endLine: 0 }, true);
      }
    },
    [editable, onUpdateContent, isEditingActive, handleCommitEdit, doc.content, startEditSession]
  );

  const docMeta = useMemo(
    () => ({ name: doc.name, stats }),
    [doc.name, stats]
  );

  // Source-synced table editing: parse → mutate → serialize → replace the
  // table's exact line range. Reads/writes go through the live-content refs,
  // so edits compose with Ctrl+S, Save As and the dirty flag.
  const tableEdit = useMemo(() => {
    if (!editable || !onUpdateContent) return undefined;
    return {
      getBlockTextFor: (range: LineRange): string =>
        splitDocumentAroundRange(latestDocContentRef.current, range).blockText,
      onApply: (range: LineRange, nextBlockText: string): void => {
        const current = latestDocContentRef.current;
        const next = replaceLineRange(current, range, nextBlockText);
        if (next !== current) {
          latestDocContentRef.current = next;
          latestDocDirtyRef.current = true;
          onUpdateContent(next, { isDirty: true });
        }
      },
    };
  }, [editable, onUpdateContent]);

  // Only memoize full-document Markdown when NOT actively editing so typing in
  // InlineBlockEditor never rebuilds ReactMarkdown or retriggers FindBar DOM scans.
  const nonEditingContent = isEditingActive ? null : doc.content;
  const renderedMarkdown = useMemo(() => {
    if (nonEditingContent === null) return null;
    const headingState = { counts: new Map<string, number>(), idx: 0, h1Rendered: false };
    return renderPreparedSegment(nonEditingContent, {
      allowFrontmatter: true,
      baseLineOffset: 0,
      isEditable: editable,
      stylePreset,
      docMeta,
      t,
      headingState,
      tableEdit,
      onToggleTaskCheckbox: editable
        ? (lineIndex) => handleToggleTaskCheckbox(lineIndex)
        : undefined,
    });
  }, [nonEditingContent, editable, stylePreset, docMeta, t, handleToggleTaskCheckbox, tableEdit]);

  // Memoize surrounding segments while inline editing so typing never re-renders
  // unrelated blocks, while preserving data-block-* attributes for single-click switching.
  const renderedSurrounding = useMemo(() => {
    if (!isEditingActive || !session) return null;
    const headingState = { counts: new Map<string, number>(), idx: 0, h1Rendered: false };

    return {
      before: session.beforeMarkdown ? (
        <div data-preview-segment="before">
          {renderPreparedSegment(session.beforeMarkdown, {
            allowFrontmatter: true,
            baseLineOffset: 0,
            isEditable: true,
            stylePreset,
            docMeta,
            t,
            headingState,
            onTaskCheckboxMouseDown: (lineIndex) =>
              handleTaskCheckboxMouseDown(lineIndex, 'before'),
            onToggleTaskCheckbox: (lineIndex) => handleToggleTaskCheckbox(lineIndex, 'before'),
          })}
        </div>
      ) : null,
      after: session.afterMarkdown ? (
        <div data-preview-segment="after">
          {renderPreparedSegment(session.afterMarkdown, {
            allowFrontmatter: false,
            baseLineOffset: session.anchorRange.endLine + 1,
            isEditable: true,
            stylePreset,
            docMeta,
            t,
            headingState,
            onTaskCheckboxMouseDown: (lineIndex) =>
              handleTaskCheckboxMouseDown(lineIndex, 'after'),
            onToggleTaskCheckbox: (lineIndex) => handleToggleTaskCheckbox(lineIndex, 'after'),
          })}
        </div>
      ) : null,
    };
  }, [
    isEditingActive,
    session?.sessionId,
    session?.beforeMarkdown,
    session?.afterMarkdown,
    session?.anchorRange.endLine,
    stylePreset,
    docMeta,
    t,
    handleTaskCheckboxMouseDown,
    handleToggleTaskCheckbox,
  ]);

  // 1. Apply DOM highlights whenever findQuery or rendered content changes,
  //    and immediately jump to the first match.
  useEffect(() => {
    const root = articleRef.current;
    if (!root) return;

    unwrapFindMarks(root);

    const needle = findQuery.trim();
    if (!needle) {
      onFindCountChangeRef.current?.(0);
      return;
    }

    const lowerNeedle = needle.toLowerCase();
    const walker = window.document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const textNodes: Text[] = [];

    let current = walker.nextNode();
    while (current) {
      const parentEl = current.parentElement;
      if (
        parentEl &&
        !parentEl.closest('button, textarea') &&
        current.nodeValue &&
        current.nodeValue.toLowerCase().includes(lowerNeedle)
      ) {
        textNodes.push(current as Text);
      }
      current = walker.nextNode();
    }

    const createdMarks: HTMLElement[] = [];
    for (const textNode of textNodes) {
      const text = textNode.nodeValue ?? '';
      const lower = text.toLowerCase();
      let startIndex = 0;
      let matchPos = lower.indexOf(lowerNeedle, startIndex);
      if (matchPos === -1) continue;

      const frag = window.document.createDocumentFragment();
      while (matchPos !== -1) {
        if (matchPos > startIndex) {
          frag.appendChild(window.document.createTextNode(text.slice(startIndex, matchPos)));
        }
        const mark = window.document.createElement('mark');
        mark.className = 'md-find-match';
        mark.textContent = text.slice(matchPos, matchPos + needle.length);
        frag.appendChild(mark);
        createdMarks.push(mark);

        startIndex = matchPos + needle.length;
        matchPos = lower.indexOf(lowerNeedle, startIndex);
      }
      if (startIndex < text.length) {
        frag.appendChild(window.document.createTextNode(text.slice(startIndex)));
      }
      textNode.parentNode?.replaceChild(frag, textNode);
    }

    onFindCountChangeRef.current?.(createdMarks.length);

    if (createdMarks.length > 0) {
      const first = createdMarks[0];
      first.classList.add('md-find-active');
      requestAnimationFrame(() => scrollMarkIntoView(first));
    }

    return () => {
      if (articleRef.current) {
        unwrapFindMarks(articleRef.current);
      }
    };
  }, [findQuery, renderedMarkdown, isEditingActive]);

  // 2. Jump smoothly to active match when user presses Enter / Prev / Next
  useEffect(() => {
    const root = articleRef.current;
    if (!root || !findQuery.trim()) return;

    const marks = Array.from(root.querySelectorAll<HTMLElement>('mark.md-find-match'));
    if (marks.length === 0) return;

    marks.forEach((m) => m.classList.remove('md-find-active'));
    const safeIdx = ((activeFindIndex % marks.length) + marks.length) % marks.length;
    const target = marks[safeIdx];
    target.classList.add('md-find-active');
    requestAnimationFrame(() => scrollMarkIntoView(target));
  }, [activeFindIndex, findQuery]);

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    if (!onScrollRatio) return;
    const el = e.currentTarget;
    const max = el.scrollHeight - el.clientHeight;
    if (max > 0) {
      onScrollRatio(el.scrollTop / max);
    }
  };

  const isSwiss = stylePreset === 'swiss';
  const isPaper = stylePreset === 'paper';
  const isTerminal = stylePreset === 'terminal';

  const containerWidthClass =
    widthMode === 'wide'
      ? 'max-w-none mx-auto'
      : isSwiss
        ? 'max-w-[880px] mx-auto'
        : isPaper
          ? 'max-w-[680px] mx-auto paper-prose-standard nordic-prose-standard'
          : isTerminal
            ? 'max-w-[820px] mx-auto'
            : 'max-w-[780px] mx-auto';
  const isEmptyDoc = doc.content.trim().length === 0;

  return (
    <div
      ref={scrollContainerRef}
      onScroll={handleScroll}
      onClick={isEmptyDoc ? handlePreviewClick : undefined}
      className={`flex-1 h-full overflow-y-auto py-8 bg-surface min-w-0 ${
        widthMode === 'wide'
          ? 'px-6 sm:px-10 lg:px-14'
          : isSwiss
            ? 'px-6 sm:px-10 lg:px-12'
            : 'px-6 sm:px-10'
      }`}
    >
      <article
        ref={articleRef}
        onMouseDown={handleArticleMouseDown}
        onClick={(e) => {
          if (isEmptyDoc) {
            e.stopPropagation();
          }
          handlePreviewClick(e);
        }}
        className={`w-full ${containerWidthClass} pb-16 ${isEmptyDoc ? 'min-h-full' : ''}`}
        style={{ fontSize: `${fontSize}px` }}
      >
        {isEditingActive && session ? (
          <>
            {renderedSurrounding?.before}
            <InlineBlockEditor
              key={session.sessionId}
              value={session.draftText}
              fontSize={fontSize}
              onChange={handleDraftChange}
              onCommit={handleCommitEdit}
              onCancel={handleCancelEdit}
              t={t}
            />
            {renderedSurrounding?.after}
          </>
        ) : isEmptyDoc && editable ? (
          <div className="md-editable-block px-3 py-4 text-sm text-on-surface-muted italic select-none">
            {t.inlineEditEmptyPrompt}
          </div>
        ) : (
          renderedMarkdown
        )}
      </article>
    </div>
  );
}
