export type LineEnding = '\r\n' | '\n';

export interface LineRange {
  /** 0-based inclusive start line index */
  readonly startLine: number;
  /** 0-based inclusive end line index */
  readonly endLine: number;
}

export interface DocumentLine {
  readonly text: string;
  readonly eol: LineEnding | '';
}

export interface SplitDocumentResult {
  readonly before: string;
  readonly blockText: string;
  readonly after: string;
  readonly range: LineRange;
}

export interface FrontmatterSplitResult {
  readonly frontmatter: string | null;
  readonly frontmatterRange: LineRange | null;
  readonly body: string;
  /** 0-based line index in the source markdown where `body` begins */
  readonly bodyLineOffset: number;
  readonly totalLines: number;
}

export interface PreparedPreviewMarkdown {
  readonly frontmatter: string | null;
  readonly frontmatterRange: LineRange | null;
  readonly body: string;
  /** 0-based line offset to add to 0-based positions inside `body` */
  readonly bodyLineOffset: number;
  readonly totalLines: number;
}

export interface HastNodeLike {
  type?: string;
  tagName?: string;
  properties?: Record<string, unknown>;
  position?: {
    start?: { line?: number };
    end?: { line?: number };
  };
  children?: HastNodeLike[];
}

export interface ClickTargetLike {
  readonly tagName?: string;
  readonly closest?: (selector: string) => unknown;
  readonly isContentEditable?: boolean;
}

export interface PreviewClickCheckInput {
  readonly target: ClickTargetLike | null;
  readonly selectedText?: string;
  readonly button?: number;
  readonly metaKey?: boolean;
  readonly ctrlKey?: boolean;
  readonly shiftKey?: boolean;
  readonly altKey?: boolean;
}

export interface CancelBaseline {
  readonly content: string;
  readonly isDirty: boolean;
}

export interface PendingCheckboxToggle {
  readonly rawLineIndex: number;
  readonly segment: 'before' | 'after';
}

export interface ImeGuardState {
  readonly composing: boolean;
  readonly lastCommittedValue: string;
}

const INTERACTIVE_SELECTOR =
  'a, button, input, select, textarea, label, th, summary, img, [data-no-preview-edit="true"]';

const INTERACTIVE_TAGS = new Set([
  'A',
  'BUTTON',
  'INPUT',
  'SELECT',
  'TEXTAREA',
  'LABEL',
  'TH',
  'SUMMARY',
  'IMG',
]);

const FRONTMATTER_OPEN_RE = /^\uFEFF?---[ \t]*$/;
const FRONTMATTER_CLOSE_RE = /^(?:---|\.\.\.)[ \t]*$/;
const TASK_LIST_LINE_RE = /^([ \t]*(?:[-+*]|\d{1,9}[.)])[ \t]+\[)([ xX])(\])/;

/**
 * Detect the primary line ending style of a Markdown document.
 * Preserves CRLF when present; defaults to LF.
 */
export function detectLineEnding(markdown: string): LineEnding {
  return markdown.includes('\r\n') ? '\r\n' : '\n';
}

/**
 * Normalize newlines inside `text` to match the target line ending style.
 */
export function normalizeLineEndings(text: string, eol: LineEnding): string {
  const lf = text.replace(/\r\n/g, '\n');
  return eol === '\r\n' ? lf.replace(/\n/g, '\r\n') : lf;
}

/**
 * Apply draft text typed into an empty or whitespace-only document while
 * preserving the original document's CRLF/LF line ending style.
 */
export function applyEmptyDocDraft(originalContent: string, nextDraft: string): string {
  const docEol = detectLineEnding(originalContent);
  return normalizeLineEndings(nextDraft, docEol);
}

/**
 * Split a string into lines while preserving each line's exact original EOL.
 * A trailing newline is kept as the `eol` of the last line rather than creating
 * a phantom extra empty line.
 */
export function splitLinesPreservingEol(markdown: string): DocumentLine[] {
  if (markdown.length === 0) {
    return [];
  }

  const lines: DocumentLine[] = [];
  let lineStart = 0;

  for (let i = 0; i < markdown.length; i += 1) {
    const ch = markdown[i];
    if (ch === '\r' && markdown[i + 1] === '\n') {
      lines.push({ text: markdown.slice(lineStart, i), eol: '\r\n' });
      i += 1;
      lineStart = i + 1;
    } else if (ch === '\n') {
      lines.push({ text: markdown.slice(lineStart, i), eol: '\n' });
      lineStart = i + 1;
    }
  }

  if (lineStart < markdown.length) {
    lines.push({ text: markdown.slice(lineStart), eol: '' });
  }

  return lines;
}

function joinDocumentLines(lines: readonly DocumentLine[]): string {
  return lines.map((line) => line.text + line.eol).join('');
}

/**
 * Clamp a 0-based line range safely within the document's line bounds.
 */
export function clampLineRange(range: LineRange, lineCount: number): LineRange {
  if (lineCount <= 0) {
    return { startLine: 0, endLine: 0 };
  }
  const safeStart = Number.isFinite(range.startLine) ? Math.trunc(range.startLine) : 0;
  const safeEnd = Number.isFinite(range.endLine) ? Math.trunc(range.endLine) : safeStart;
  const startLine = Math.max(0, Math.min(safeStart, lineCount - 1));
  const endLine = Math.max(startLine, Math.min(safeEnd, lineCount - 1));
  return { startLine, endLine };
}

/**
 * Split leading YAML frontmatter (`--- ... ---` or `--- ... ...`) from a Markdown
 * document without modifying body line numbers or line endings.
 */
export function splitFrontmatter(markdown: string): FrontmatterSplitResult {
  const docLines = splitLinesPreservingEol(markdown);
  if (docLines.length === 0) {
    return {
      frontmatter: null,
      frontmatterRange: null,
      body: '',
      bodyLineOffset: 0,
      totalLines: 0,
    };
  }

  if (FRONTMATTER_OPEN_RE.test(docLines[0].text)) {
    for (let j = 1; j < docLines.length; j += 1) {
      if (FRONTMATTER_CLOSE_RE.test(docLines[j].text)) {
        const frontmatter = docLines
          .slice(0, j + 1)
          .map((l) => l.text)
          .join('\n');
        const body = joinDocumentLines(docLines.slice(j + 1));
        return {
          frontmatter,
          frontmatterRange: { startLine: 0, endLine: j },
          body,
          bodyLineOffset: j + 1,
          totalLines: docLines.length,
        };
      }
    }
  }

  return {
    frontmatter: null,
    frontmatterRange: null,
    body: markdown,
    bodyLineOffset: 0,
    totalLines: docLines.length,
  };
}

/**
 * Prepare a Markdown document or segment for preview rendering so both the live
 * renderer (`MarkdownViewer`) and tests share the exact same frontmatter handling
 * and line-offset calculation.
 */
export function preparePreviewMarkdown(
  markdown: string,
  options?: {
    readonly allowFrontmatter?: boolean;
    readonly baseLineOffset?: number;
  }
): PreparedPreviewMarkdown {
  const allowFrontmatter = options?.allowFrontmatter ?? true;
  const baseLineOffset = options?.baseLineOffset ?? 0;

  if (!allowFrontmatter) {
    const docLines = splitLinesPreservingEol(markdown);
    return {
      frontmatter: null,
      frontmatterRange: null,
      body: markdown,
      bodyLineOffset: baseLineOffset,
      totalLines: docLines.length,
    };
  }

  const split = splitFrontmatter(markdown);
  return {
    frontmatter: split.frontmatter,
    frontmatterRange: split.frontmatterRange,
    body: split.body,
    bodyLineOffset: baseLineOffset + split.bodyLineOffset,
    totalLines: split.totalLines,
  };
}

/**
 * Convert a 1-based unist/HAST position to a 0-based LineRange with an optional
 * line offset and upper line-count clamp.
 */
export function resolveEditableRange(
  oneBasedPosition: { readonly startLine: number; readonly endLine: number } | null,
  lineOffset = 0,
  maxLineCount?: number
): LineRange | null {
  if (!oneBasedPosition) {
    return null;
  }
  const rawRange: LineRange = {
    startLine: oneBasedPosition.startLine - 1 + lineOffset,
    endLine: oneBasedPosition.endLine - 1 + lineOffset,
  };
  if (typeof maxLineCount === 'number') {
    return clampLineRange(rawRange, maxLineCount);
  }
  const startLine = Math.max(0, Math.trunc(rawRange.startLine));
  const endLine = Math.max(startLine, Math.trunc(rawRange.endLine));
  return { startLine, endLine };
}

function hasClassName(node: HastNodeLike, targetClass: string): boolean {
  const cls = node.properties?.className;
  if (Array.isArray(cls)) {
    return cls.includes(targetClass);
  }
  if (typeof cls === 'string') {
    return cls.split(/\s+/).includes(targetClass);
  }
  return false;
}

function stampTaskCheckboxes(
  node: HastNodeLike,
  lineOffset: number,
  currentTaskLine: number | null
): void {
  if (!node || !Array.isArray(node.children)) return;

  let nextTaskLine = currentTaskLine;
  if (
    node.type === 'element' &&
    node.tagName === 'li' &&
    hasClassName(node, 'task-list-item') &&
    node.position?.start?.line != null
  ) {
    nextTaskLine = node.position.start.line - 1 + lineOffset;
  }

  for (const child of node.children) {
    if (
      child.type === 'element' &&
      child.tagName === 'input' &&
      child.properties?.type === 'checkbox'
    ) {
      const explicitLine =
        child.position?.start?.line != null
          ? child.position.start.line - 1 + lineOffset
          : nextTaskLine;
      if (explicitLine != null) {
        child.properties = child.properties ?? {};
        child.properties['data-task-line'] = explicitLine;
      }
      continue;
    }

    if (child.type === 'element') {
      stampTaskCheckboxes(child, lineOffset, nextTaskLine);
    }
  }
}

/**
 * Shared rehype plugin used by `MarkdownViewer` and integration tests to attach
 * exact 0-based `data-block-start` / `data-block-end` attributes to top-level
 * blocks and `data-task-line` to GFM task-list checkboxes.
 */
export function createRehypeTopLevelBlockLines(lineOffset = 0, maxLineCount?: number) {
  return function rehypeTopLevelBlockLines() {
    return (tree: HastNodeLike) => {
      if (!Array.isArray(tree.children)) return;
      for (const child of tree.children) {
        if (
          child.type === 'element' &&
          child.position?.start?.line != null &&
          child.position?.end?.line != null
        ) {
          const resolved = resolveEditableRange(
            {
              startLine: child.position.start.line,
              endLine: child.position.end.line,
            },
            lineOffset,
            maxLineCount
          );
          if (resolved) {
            child.properties = child.properties ?? {};
            child.properties['data-block-start'] = resolved.startLine;
            child.properties['data-block-end'] = resolved.endLine;
          }
        }
        if (child.type === 'element') {
          stampTaskCheckboxes(child, lineOffset, null);
        }
      }
    };
  };
}

/**
 * Split a Markdown document into `before`, `blockText` (LF-normalized for textarea),
 * and `after` around a 0-based inclusive line range.
 */
export function splitDocumentAroundRange(
  markdown: string,
  range: LineRange
): SplitDocumentResult {
  const lines = splitLinesPreservingEol(markdown);
  if (lines.length === 0) {
    return {
      before: '',
      blockText: '',
      after: '',
      range: { startLine: 0, endLine: 0 },
    };
  }

  const clamped = clampLineRange(range, lines.length);
  const before = joinDocumentLines(lines.slice(0, clamped.startLine));
  const blockText = lines
    .slice(clamped.startLine, clamped.endLine + 1)
    .map((line) => line.text)
    .join('\n');
  const after = joinDocumentLines(lines.slice(clamped.endLine + 1));

  return {
    before,
    blockText,
    after,
    range: clamped,
  };
}

/**
 * Losslessly replace a 0-based inclusive line range in `markdown` with `replacement`.
 *
 * Guarantees:
 * - Untouched lines before and after the range are preserved byte-for-byte
 *   (including YAML frontmatter, indentation, and original CRLF/LF endings).
 * - Newly introduced newlines inside `replacement` match the document's line ending style.
 * - Deleting a block (`replacement === ''`) cleanly removes the block without
 *   leaving redundant duplicate blank separator lines.
 * - Out-of-bounds ranges are safely clamped.
 */
export function replaceLineRange(
  markdown: string,
  range: LineRange,
  replacement: string
): string {
  const docEol = detectLineEnding(markdown);
  const lines = splitLinesPreservingEol(markdown);

  if (lines.length === 0) {
    return normalizeLineEndings(replacement, docEol);
  }

  const { startLine, endLine } = clampLineRange(range, lines.length);
  const beforeLines = lines.slice(0, startLine);
  const afterLines = lines.slice(endLine + 1);

  if (replacement === '') {
    if (beforeLines.length === 0 && afterLines.length === 0) {
      return '';
    }

    // Remove a single redundant blank separator line adjacent to the deleted block.
    const nextAfter = [...afterLines];
    const nextBefore = [...beforeLines];
    const beforeEndsBlank =
      nextBefore.length > 0 && nextBefore[nextBefore.length - 1].text.trim() === '';
    const afterStartsBlank =
      nextAfter.length > 0 && nextAfter[0].text.trim() === '';

    if (beforeEndsBlank && afterStartsBlank) {
      nextAfter.shift();
    } else if (nextBefore.length === 0 && afterStartsBlank) {
      nextAfter.shift();
    } else if (nextAfter.length === 0 && beforeEndsBlank) {
      nextBefore.pop();
    }

    return joinDocumentLines([...nextBefore, ...nextAfter]);
  }

  const trailingEol = lines[endLine].eol;
  const normalizedReplacement = normalizeLineEndings(replacement, docEol);
  const beforeStr = joinDocumentLines(beforeLines);
  const afterStr = joinDocumentLines(afterLines);

  return `${beforeStr}${normalizedReplacement}${trailingEol}${afterStr}`;
}

/**
 * Toggle a GFM task-list checkbox (`[ ]` <-> `[x]`) on a specific 0-based line,
 * preserving indentation, marker, content, and original line endings byte-for-byte.
 */
export function toggleTaskListCheckboxAtLine(markdown: string, lineIndex: number): string {
  if (!Number.isFinite(lineIndex) || lineIndex < 0) {
    return markdown;
  }
  const lines = splitLinesPreservingEol(markdown);
  const idx = Math.trunc(lineIndex);
  if (idx >= lines.length) {
    return markdown;
  }

  const target = lines[idx];
  const match = TASK_LIST_LINE_RE.exec(target.text);
  if (!match) {
    return markdown;
  }

  const nextMark = match[2] === ' ' ? 'x' : ' ';
  const updatedText = target.text.replace(TASK_LIST_LINE_RE, `$1${nextMark}$3`);
  if (updatedText === target.text) {
    return markdown;
  }

  const nextLines = [...lines];
  nextLines[idx] = { text: updatedText, eol: target.eol };
  return joinDocumentLines(nextLines);
}

/**
 * Translate a clicked block's line range from a memoized `before` / `after`
 * surrounding segment into the current document's live line coordinates after
 * any line-count changes made in the active inline editor.
 */
export function adjustRangeForSegment(
  range: LineRange,
  segment: 'before' | 'after',
  anchorContent: string,
  currentContent: string
): LineRange {
  const currentLineCount = splitLinesPreservingEol(currentContent).length;
  if (segment === 'before') {
    return clampLineRange(range, currentLineCount);
  }
  const anchorLineCount = splitLinesPreservingEol(anchorContent).length;
  const lineDelta = currentLineCount - anchorLineCount;
  return clampLineRange(
    {
      startLine: range.startLine + lineDelta,
      endLine: range.endLine + lineDelta,
    },
    currentLineCount
  );
}

/**
 * Resolve the exact 0-based line index of a task-list checkbox in a memoized
 * `before` / `after` surrounding segment against the live document content
 * after any line-count changes made in the active inline editor.
 * Returns `-1` when the resolved line is out of bounds.
 */
export function resolveCheckboxLineForSegment(
  rawLineIndex: number,
  segment: 'before' | 'after',
  anchorContent: string,
  currentContent: string
): number {
  if (!Number.isFinite(rawLineIndex)) {
    return -1;
  }
  const baseLine = Math.trunc(rawLineIndex);
  const currentLineCount = splitLinesPreservingEol(currentContent).length;
  const resolved =
    segment === 'before'
      ? baseLine
      : baseLine + (currentLineCount - splitLinesPreservingEol(anchorContent).length);
  if (resolved < 0 || resolved >= currentLineCount) {
    return -1;
  }
  return resolved;
}

/**
 * Apply a pending surrounding-segment checkbox toggle onto the latest committed
 * document content, preserving edits in the active block while accurately
 * offsetting `after`-segment checkboxes by the edited block's line delta.
 */
export function applySegmentCheckboxToggle(
  anchorContent: string,
  currentContent: string,
  pending: PendingCheckboxToggle
): string {
  const resolvedLine = resolveCheckboxLineForSegment(
    pending.rawLineIndex,
    pending.segment,
    anchorContent,
    currentContent
  );
  if (resolvedLine < 0) {
    return currentContent;
  }
  return toggleTaskListCheckboxAtLine(currentContent, resolvedLine);
}

/**
 * Update the Escape-cancel baseline whenever an external Save (`Ctrl+S` / Save As)
 * clears the document's `isDirty` flag mid-edit.
 */
export function syncCancelBaseline(
  baseline: CancelBaseline,
  currentContent: string,
  isDocDirty: boolean
): CancelBaseline {
  if (!isDocDirty && (baseline.isDirty || baseline.content !== currentContent)) {
    return { content: currentContent, isDirty: false };
  }
  return baseline;
}

/**
 * Compute the content and dirty flag to restore when pressing Escape in inline edit.
 * Returns `null` when the document already matches the cancel baseline.
 */
export function resolveCancelEdit(
  baseline: CancelBaseline,
  currentContent: string
): CancelBaseline | null {
  if (currentContent === baseline.content) {
    return null;
  }
  return {
    content: baseline.content,
    isDirty: baseline.isDirty,
  };
}

/**
 * IME composition lifecycle guards for `InlineBlockEditor`.
 * Prevents uncommitted composition text from mutating document content or marking
 * `isDirty`, blocks `Esc` from cancelling the editor mid-composition, and flushes
 * finalized text on `compositionend` or `blur`.
 */
export function createImeGuardState(initialValue: string): ImeGuardState {
  return {
    composing: false,
    lastCommittedValue: initialValue,
  };
}

export function imeCompositionStart(state: ImeGuardState): ImeGuardState {
  return {
    ...state,
    composing: true,
  };
}

export function imeValueChange(
  state: ImeGuardState,
  nextValue: string
): { readonly state: ImeGuardState; readonly shouldEmit: boolean } {
  if (state.composing) {
    return { state, shouldEmit: false };
  }
  const shouldEmit = nextValue !== state.lastCommittedValue;
  return {
    state: shouldEmit ? { ...state, lastCommittedValue: nextValue } : state,
    shouldEmit,
  };
}

export function imeCompositionEnd(
  state: ImeGuardState,
  finalValue: string
): { readonly state: ImeGuardState; readonly shouldEmit: boolean } {
  const shouldEmit = finalValue !== state.lastCommittedValue;
  return {
    state: {
      composing: false,
      lastCommittedValue: finalValue,
    },
    shouldEmit,
  };
}

export function imeBlurCommit(
  state: ImeGuardState,
  currentValue: string
): { readonly state: ImeGuardState; readonly shouldEmit: boolean; readonly shouldCommit: boolean } {
  const shouldEmit = currentValue !== state.lastCommittedValue;
  return {
    state: {
      composing: false,
      lastCommittedValue: currentValue,
    },
    shouldEmit,
    shouldCommit: true,
  };
}

export function shouldIgnoreEditorKeyDown(
  state: ImeGuardState,
  event: { readonly isComposing?: boolean; readonly keyCode?: number }
): boolean {
  return state.composing || Boolean(event.isComposing) || event.keyCode === 229;
}

/**
 * Guard against accidental click-to-edit activation when clicking interactive elements
 * (links, buttons, inputs, sortable table headers, images), using modifier keys,
 * or when the user has an active text selection.
 */
export function shouldIgnorePreviewClick(input: PreviewClickCheckInput): boolean {
  if (input.button !== undefined && input.button !== 0) {
    return true;
  }
  if (input.metaKey || input.ctrlKey || input.shiftKey || input.altKey) {
    return true;
  }
  if ((input.selectedText ?? '').trim().length > 0) {
    return true;
  }

  const target = input.target;
  if (!target) {
    return true;
  }
  if (target.isContentEditable) {
    return true;
  }
  if (typeof target.closest === 'function') {
    if (target.closest(INTERACTIVE_SELECTOR)) {
      return true;
    }
  } else if (target.tagName && INTERACTIVE_TAGS.has(target.tagName.toUpperCase())) {
    return true;
  }

  return false;
}
