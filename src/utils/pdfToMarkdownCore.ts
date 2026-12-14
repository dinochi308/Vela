/**
 * Pure layout-to-Markdown converter for extracted PDF page geometry.
 * Runtime-free (no DOM or pdfjs dependency) so it can be thoroughly unit tested
 * in Node and reused identically across desktop and web.
 */

export type PdfConversionErrorCode =
  | 'PASSWORD_REQUIRED'
  | 'CORRUPTED_PDF'
  | 'NO_TEXT_LAYER'
  | 'UNKNOWN_ERROR';

export class PdfConversionError extends Error {
  readonly code: PdfConversionErrorCode;

  constructor(code: PdfConversionErrorCode, message?: string) {
    super(message ?? code);
    this.name = 'PdfConversionError';
    this.code = code;
  }
}

export interface PdfTextSpan {
  readonly str: string;
  /** Left X coordinate in PDF points (origin at bottom-left or top-left; we normalize with yFromTop). */
  readonly x: number;
  /** Y coordinate measured downward from top of page (0 = top edge). */
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly fontSize: number;
  readonly fontName?: string;
  readonly isBold?: boolean;
  readonly isItalic?: boolean;
  readonly isMonospace?: boolean;
  readonly hasEOL?: boolean;
}

export interface PdfLinkAnnotation {
  readonly url: string;
  /** Bounding box in top-down page coordinates: [xMin, yMin, xMax, yMax]. */
  readonly rect: readonly [number, number, number, number];
}

export interface PdfPageData {
  readonly pageNumber: number;
  readonly width: number;
  readonly height: number;
  readonly spans: readonly PdfTextSpan[];
  readonly links?: readonly PdfLinkAnnotation[];
}

export interface PdfConversionResult {
  readonly markdown: string;
  readonly pageCount: number;
  readonly nonEmptyPageCount: number;
}

interface TextLine {
  readonly spans: PdfTextSpan[];
  readonly y: number;
  readonly xMin: number;
  readonly xMax: number;
  readonly fontSize: number;
  readonly height: number;
  readonly isBold: boolean;
  readonly isMonospace: boolean;
  readonly text: string;
  readonly markdownText: string;
}

const CJK_CHAR_RE =
  /[\u2E80-\u2EFF\u3000-\u303F\u3040-\u309F\u30A0-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFFEF]/;

const MONOSPACE_FONT_RE =
  /(?:courier|consolas|menlo|monaco|mono|fixed|code|inconsolata|ubuntu\s*mono|dejavu\s*sans\s*mono|liberation\s*mono|fira\s*code|jetbrains|hack|ocr)/i;

const BOLD_FONT_RE = /(?:bold|black|heavy|semibold|demibold|\bbd\b)/i;
const ITALIC_FONT_RE = /(?:italic|oblique|\bit\b)/i;

const UNORDERED_BULLET_RE = /^([•●○◦▪▫■□‣⁃–—\-\*])\s+(.+)$/;
const ORDERED_LIST_RE = /^(\d{1,3})[.)]\s+(.+)$/;
const STANDALONE_PAGE_NUM_RE =
  /^(?:[-–—\s]*\d{1,4}[-–—\s]*|page\s+\d+(?:\s*(?:of|\/)\s*\d+)?|第\s*\d+\s*頁(?:\s*[\/共]\s*\d+\s*頁?)?|\d+\s*\/\s*\d+)$/i;

export function isMonospaceFontName(fontName: string | undefined, fontFamily?: string): boolean {
  const combined = `${fontName ?? ''} ${fontFamily ?? ''}`;
  return MONOSPACE_FONT_RE.test(combined);
}

export function isBoldFontName(fontName: string | undefined): boolean {
  return Boolean(fontName && BOLD_FONT_RE.test(fontName));
}

export function isItalicFontName(fontName: string | undefined): boolean {
  return Boolean(fontName && ITALIC_FONT_RE.test(fontName));
}

function isSafeLinkUrl(url: string): boolean {
  const lower = url.trim().toLowerCase();
  return lower.startsWith('http://') || lower.startsWith('https://') || lower.startsWith('mailto:');
}

function normalizeHeaderFooterKey(text: string): string {
  return text
    .trim()
    .replace(/\d+/g, '#')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function endsWithCjk(text: string): boolean {
  const trimmed = text.trimEnd();
  if (!trimmed) return false;
  return CJK_CHAR_RE.test(trimmed[trimmed.length - 1]);
}

function startsWithCjk(text: string): boolean {
  const trimmed = text.trimStart();
  if (!trimmed) return false;
  return CJK_CHAR_RE.test(trimmed[0]);
}

/**
 * Join two adjacent spans on the same horizontal line without inserting
 * artificial spaces inside CJK words.
 */
function joinHorizontalSpans(prevText: string, nextText: string, gap: number, fontSize: number): string {
  if (!prevText) return nextText;
  if (!nextText) return prevText;

  if (/\s$/.test(prevText) || /^\s/.test(nextText)) {
    return `${prevText}${nextText}`;
  }

  const cjkBoundary = endsWithCjk(prevText) && startsWithCjk(nextText);
  if (cjkBoundary) {
    // Only insert a space between CJK spans if there is a wide deliberate gap
    return gap > fontSize * 0.75 ? `${prevText} ${nextText}` : `${prevText}${nextText}`;
  }

  // Punctuation that shouldn't have a leading space
  if (/^[,.;:!?)\]}'"%，。；：！？、）》」』】]/.test(nextText)) {
    return gap > fontSize * 0.65 ? `${prevText} ${nextText}` : `${prevText}${nextText}`;
  }

  // Opening punctuation that shouldn't have a trailing space
  if (/[(\[{'"（《「『【]$/.test(prevText)) {
    return gap > fontSize * 0.65 ? `${prevText} ${nextText}` : `${prevText}${nextText}`;
  }

  return gap > fontSize * 0.16 ? `${prevText} ${nextText}` : `${prevText}${nextText}`;
}

function findMatchingLink(
  span: PdfTextSpan,
  links: readonly PdfLinkAnnotation[]
): string | null {
  if (!links.length) return null;
  const cx = span.x + Math.max(span.width, 1) * 0.5;
  const cy = span.y + Math.max(span.height, span.fontSize) * 0.5;
  for (const link of links) {
    if (!isSafeLinkUrl(link.url)) continue;
    const [x1, y1, x2, y2] = link.rect;
    const pad = 2;
    if (cx >= x1 - pad && cx <= x2 + pad && cy >= y1 - pad && cy <= y2 + pad) {
      return link.url.trim();
    }
  }
  return null;
}

function escapeMarkdownLinkText(text: string): string {
  return text.replace(/\[/g, '\\[').replace(/\]/g, '\\]');
}

function buildLineFromSpans(
  rawSpans: PdfTextSpan[],
  links: readonly PdfLinkAnnotation[]
): TextLine {
  const spans = [...rawSpans].sort((a, b) => a.x - b.x);
  let plain = '';
  let md = '';
  let activeLinkUrl: string | null = null;
  let activeLinkBuf = '';

  const flushLink = () => {
    if (!activeLinkUrl) return;
    const label = activeLinkBuf.trim();
    if (label) {
      if (label === activeLinkUrl) {
        md += `<${activeLinkUrl}>`;
      } else {
        md += `[${escapeMarkdownLinkText(label)}](${activeLinkUrl})`;
      }
    }
    activeLinkUrl = null;
    activeLinkBuf = '';
  };

  let weightedFontSize = 0;
  let totalChars = 0;
  let boldChars = 0;
  let monoChars = 0;
  let xMin = Infinity;
  let xMax = -Infinity;
  let ySum = 0;
  let maxHeight = 0;

  let prevSpan: PdfTextSpan | null = null;

  for (const span of spans) {
    const text = span.str;
    if (!text) continue;
    const nonSpaceLen = text.replace(/\s+/g, '').length;
    const gap = prevSpan ? span.x - (prevSpan.x + prevSpan.width) : 0;
    const refFontSize = prevSpan ? Math.max(prevSpan.fontSize, span.fontSize) : span.fontSize;

    plain = prevSpan ? joinHorizontalSpans(plain, text, gap, refFontSize) : text;

    const spanLink = nonSpaceLen > 0 ? findMatchingLink(span, links) : null;
    if (spanLink && spanLink === activeLinkUrl) {
      activeLinkBuf = joinHorizontalSpans(activeLinkBuf, text, gap, refFontSize);
    } else {
      flushLink();
      if (spanLink) {
        if (md && prevSpan) {
          const joined = joinHorizontalSpans(md, 'X', gap, refFontSize);
          if (joined.endsWith(' X')) {
            md += ' ';
          }
        }
        activeLinkUrl = spanLink;
        activeLinkBuf = text;
      } else {
        md = prevSpan ? joinHorizontalSpans(md, text, gap, refFontSize) : text;
      }
    }

    if (nonSpaceLen > 0) {
      weightedFontSize += span.fontSize * nonSpaceLen;
      totalChars += nonSpaceLen;
      if (span.isBold) boldChars += nonSpaceLen;
      if (span.isMonospace) monoChars += nonSpaceLen;
    }

    xMin = Math.min(xMin, span.x);
    xMax = Math.max(xMax, span.x + span.width);
    ySum += span.y;
    maxHeight = Math.max(maxHeight, span.height || span.fontSize);
    prevSpan = span;
  }

  flushLink();

  const avgFontSize = totalChars > 0 ? weightedFontSize / totalChars : spans[0]?.fontSize ?? 12;
  return {
    spans,
    y: spans.length > 0 ? ySum / spans.length : 0,
    xMin: Number.isFinite(xMin) ? xMin : 0,
    xMax: Number.isFinite(xMax) ? xMax : 0,
    fontSize: avgFontSize,
    height: maxHeight || avgFontSize,
    isBold: totalChars > 0 && boldChars / totalChars >= 0.75,
    isMonospace: totalChars > 0 && monoChars / totalChars >= 0.7,
    text: plain.trim(),
    markdownText: md.trim(),
  };
}

/**
 * Group spans in a single column/region into visual lines sorted top-to-bottom.
 */
function groupSpansIntoLines(
  spans: readonly PdfTextSpan[],
  links: readonly PdfLinkAnnotation[]
): TextLine[] {
  const nonEmpty = spans.filter((s) => s.str.length > 0);
  if (nonEmpty.length === 0) return [];

  const sorted = [...nonEmpty].sort((a, b) => {
    const dy = a.y - b.y;
    if (Math.abs(dy) > Math.min(a.fontSize, b.fontSize) * 0.45) {
      return dy;
    }
    return a.x - b.x;
  });

  const groups: { y: number; fontSize: number; spans: PdfTextSpan[] }[] = [];

  for (const span of sorted) {
    let matched: { y: number; fontSize: number; spans: PdfTextSpan[] } | null = null;
    for (let i = groups.length - 1; i >= 0; i -= 1) {
      const g = groups[i];
      const tol = Math.max(g.fontSize, span.fontSize) * 0.48;
      if (Math.abs(span.y - g.y) <= tol) {
        matched = g;
        break;
      }
      if (span.y - g.y > tol * 3) {
        break;
      }
    }
    if (matched) {
      matched.spans.push(span);
      matched.y =
        (matched.y * (matched.spans.length - 1) + span.y) / matched.spans.length;
    } else {
      groups.push({ y: span.y, fontSize: span.fontSize, spans: [span] });
    }
  }

  groups.sort((a, b) => a.y - b.y);
  return groups
    .map((g) => buildLineFromSpans(g.spans, links))
    .filter((l) => l.text.length > 0);
}

/**
 * Detect whether a page has a clear two-column layout and partition spans into
 * ordered reading regions: [topFullWidth, leftCol, rightCol, bottomFullWidth].
 */
function partitionPageRegions(page: PdfPageData): PdfTextSpan[][] {
  const spans = page.spans.filter((s) => s.str.trim().length > 0);
  if (spans.length < 12 || page.width <= 0) {
    return [spans];
  }

  // Search for a vertical gutter between 38% and 62% of page width
  const searchStart = page.width * 0.38;
  const searchEnd = page.width * 0.62;
  const step = Math.max(4, page.width * 0.01);

  let bestGutterX = -1;
  let bestScore = -1;

  for (let gx = searchStart; gx <= searchEnd; gx += step) {
    let leftCount = 0;
    let rightCount = 0;
    let crossingCount = 0;

    for (const s of spans) {
      const sLeft = s.x;
      const sRight = s.x + s.width;
      if (sRight <= gx - 3) {
        leftCount += 1;
      } else if (sLeft >= gx + 3) {
        rightCount += 1;
      } else {
        crossingCount += 1;
      }
    }

    if (leftCount >= 6 && rightCount >= 6 && crossingCount <= Math.max(3, spans.length * 0.12)) {
      const balance = Math.min(leftCount, rightCount) / Math.max(leftCount, rightCount);
      const score = balance * (leftCount + rightCount) - crossingCount * 4;
      if (score > bestScore) {
        bestScore = score;
        bestGutterX = gx;
      }
    }
  }

  if (bestGutterX < 0) {
    return [spans];
  }

  // Separate full-width top/bottom bands (items that cross the gutter) from the two-column core
  const leftSpans: PdfTextSpan[] = [];
  const rightSpans: PdfTextSpan[] = [];
  const crossingSpans: PdfTextSpan[] = [];

  for (const s of spans) {
    const sRight = s.x + s.width;
    if (sRight <= bestGutterX - 3) {
      leftSpans.push(s);
    } else if (s.x >= bestGutterX + 3) {
      rightSpans.push(s);
    } else {
      crossingSpans.push(s);
    }
  }

  // Ensure both columns actually overlap vertically (not just a left-aligned top and right-aligned bottom)
  const leftMinY = Math.min(...leftSpans.map((s) => s.y));
  const leftMaxY = Math.max(...leftSpans.map((s) => s.y));
  const rightMinY = Math.min(...rightSpans.map((s) => s.y));
  const rightMaxY = Math.max(...rightSpans.map((s) => s.y));

  const overlapStart = Math.max(leftMinY, rightMinY);
  const overlapEnd = Math.min(leftMaxY, rightMaxY);
  const totalVerticalSpan = Math.max(leftMaxY, rightMaxY) - Math.min(leftMinY, rightMinY);
  if (totalVerticalSpan <= 0 || overlapEnd - overlapStart < totalVerticalSpan * 0.25) {
    return [spans];
  }

  // Ensure this isn't actually a 2-column table (where left & right items are short single-cell tokens on identical Y lines)
  const leftLines = groupSpansIntoLines(leftSpans, []);
  const rightLines = groupSpansIntoLines(rightSpans, []);
  const avgLeftLen =
    leftLines.reduce((sum, l) => sum + l.text.length, 0) / Math.max(1, leftLines.length);
  const avgRightLen =
    rightLines.reduce((sum, l) => sum + l.text.length, 0) / Math.max(1, rightLines.length);

  // Prose columns usually have multi-word lines; very short aligned rows are more likely tables
  if (avgLeftLen < 14 && avgRightLen < 14) {
    return [spans];
  }

  const colTop = Math.min(leftMinY, rightMinY);
  const colBottom = Math.max(leftMaxY, rightMaxY);

  const topBand: PdfTextSpan[] = [];
  const bottomBand: PdfTextSpan[] = [];

  for (const s of crossingSpans) {
    if (s.y <= colTop + 8) {
      topBand.push(s);
    } else if (s.y >= colBottom - 8) {
      bottomBand.push(s);
    } else {
      // Mid-page crossing span — attach to whichever side it starts on
      if (s.x < bestGutterX) {
        leftSpans.push(s);
      } else {
        rightSpans.push(s);
      }
    }
  }

  // Any left/right spans strictly above topBand's bottom also belong to topBand
  const regions: PdfTextSpan[][] = [];
  if (topBand.length > 0) regions.push(topBand);
  regions.push(leftSpans);
  regions.push(rightSpans);
  if (bottomBand.length > 0) regions.push(bottomBand);
  return regions;
}

/**
 * Compute the document-wide dominant body font size (weighted by character count),
 * excluding margin headers/footers when main-body spans are present.
 */
function computeBodyFontSize(pages: readonly PdfPageData[]): number {
  const bodyBuckets = new Map<number, number>();
  const allBuckets = new Map<number, number>();

  for (const page of pages) {
    const hasHeight = page.height > 0;
    for (const span of page.spans) {
      const len = span.str.replace(/\s+/g, '').length;
      if (len === 0 || span.fontSize <= 0) continue;
      const bucket = Math.round(span.fontSize * 2) / 2; // 0.5pt precision
      allBuckets.set(bucket, (allBuckets.get(bucket) ?? 0) + len);
      const inMargin = hasHeight && (span.y <= page.height * 0.09 || span.y >= page.height * 0.9);
      if (!inMargin) {
        bodyBuckets.set(bucket, (bodyBuckets.get(bucket) ?? 0) + len);
      }
    }
  }

  const buckets = bodyBuckets.size > 0 ? bodyBuckets : allBuckets;
  let bestSize = 12;
  let bestCount = -1;
  for (const [size, count] of buckets.entries()) {
    if (count > bestCount) {
      bestCount = count;
      bestSize = size;
    }
  }
  return bestSize;
}

/**
 * Detect repeating header/footer keys across multi-page documents.
 */
function detectRepeatingHeadersFooters(pages: readonly PdfPageData[]): Set<string> {
  const repeating = new Set<string>();
  if (pages.length < 3) return repeating;

  const topCounts = new Map<string, number>();
  const bottomCounts = new Map<string, number>();

  for (const page of pages) {
    if (page.height <= 0) continue;
    const lines = groupSpansIntoLines(page.spans, []);
    const seenTop = new Set<string>();
    const seenBottom = new Set<string>();

    for (const line of lines) {
      const key = normalizeHeaderFooterKey(line.text);
      if (!key || key.length > 100) continue;
      if (line.y <= page.height * 0.09) {
        seenTop.add(key);
      } else if (line.y >= page.height * 0.9) {
        seenBottom.add(key);
      }
    }

    for (const k of seenTop) topCounts.set(k, (topCounts.get(k) ?? 0) + 1);
    for (const k of seenBottom) bottomCounts.set(k, (bottomCounts.get(k) ?? 0) + 1);
  }

  const threshold = Math.ceil(pages.length * 0.6);
  for (const [key, count] of topCounts.entries()) {
    if (count >= threshold) repeating.add(key);
  }
  for (const [key, count] of bottomCounts.entries()) {
    if (count >= threshold) repeating.add(key);
  }

  return repeating;
}

interface TableCell {
  readonly xStart: number;
  readonly xEnd: number;
  readonly text: string;
}

/**
 * Split a line into horizontal cells if spans have wide column gaps.
 */
function splitLineIntoCells(line: TextLine, links: readonly PdfLinkAnnotation[]): TableCell[] {
  if (line.spans.length < 2) return [];
  const gapThreshold = Math.max(14, line.fontSize * 1.45);
  const groups: PdfTextSpan[][] = [[line.spans[0]]];

  for (let i = 1; i < line.spans.length; i += 1) {
    const prev = line.spans[i - 1];
    const curr = line.spans[i];
    const gap = curr.x - (prev.x + prev.width);
    if (gap >= gapThreshold) {
      groups.push([curr]);
    } else {
      groups[groups.length - 1].push(curr);
    }
  }

  if (groups.length < 2) return [];

  return groups
    .map((spans) => {
      const built = buildLineFromSpans(spans, links);
      return {
        xStart: built.xMin,
        xEnd: built.xMax,
        text: built.markdownText,
      };
    })
    .filter((c) => c.text.length > 0);
}

function escapeTableCell(text: string): string {
  return text.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim();
}

/**
 * Attempt to consume a GFM table starting at `startIndex`.
 * Returns `{ markdown, nextIndex }` if a valid table (>= 2 rows, >= 2 aligned columns)
 * is found, otherwise `null`.
 */
function tryConsumeTable(
  lines: readonly TextLine[],
  startIndex: number,
  links: readonly PdfLinkAnnotation[]
): { markdown: string; nextIndex: number } | null {
  const firstCells = splitLineIntoCells(lines[startIndex], links);
  if (firstCells.length < 2 || firstCells.length > 12) return null;

  const rows: TableCell[][] = [firstCells];
  let idx = startIndex + 1;

  while (idx < lines.length) {
    const prevLine = lines[idx - 1];
    const currLine = lines[idx];
    const verticalGap = currLine.y - prevLine.y;
    if (verticalGap > Math.max(prevLine.height, currLine.height) * 2.6) {
      break;
    }
    const cells = splitLineIntoCells(currLine, links);
    if (cells.length < 2 || cells.length > 12) {
      break;
    }
    rows.push(cells);
    idx += 1;
  }

  if (rows.length < 2) return null;

  // Build column X-anchors by clustering cell xStart positions across all rows
  const allStarts = rows.flatMap((r) => r.map((c) => c.xStart)).sort((a, b) => a - b);
  const colTol = Math.max(18, lines[startIndex].fontSize * 1.8);
  const anchors: number[] = [];

  for (const x of allStarts) {
    if (anchors.length === 0 || x - anchors[anchors.length - 1] > colTol) {
      anchors.push(x);
    }
  }

  if (anchors.length < 2 || anchors.length > 12) return null;

  // Map each row's cells onto the nearest column anchor
  const grid: string[][] = [];
  let alignedCells = 0;
  let totalCells = 0;

  for (const row of rows) {
    const mapped = new Array<string>(anchors.length).fill('');
    for (const cell of row) {
      totalCells += 1;
      let bestCol = 0;
      let bestDist = Infinity;
      for (let c = 0; c < anchors.length; c += 1) {
        const dist = Math.abs(cell.xStart - anchors[c]);
        if (dist < bestDist) {
          bestDist = dist;
          bestCol = c;
        }
      }
      if (bestDist <= colTol * 1.75) {
        alignedCells += 1;
      }
      mapped[bestCol] = mapped[bestCol]
        ? `${mapped[bestCol]} ${cell.text}`
        : cell.text;
    }
    grid.push(mapped);
  }

  // Require strong column alignment so random spaced text falls back cleanly
  if (totalCells === 0 || alignedCells / totalCells < 0.75) {
    return null;
  }

  const header = `| ${grid[0].map(escapeTableCell).join(' | ')} |`;
  const separator = `| ${anchors.map(() => '---').join(' | ')} |`;
  const body = grid
    .slice(1)
    .map((row) => `| ${row.map(escapeTableCell).join(' | ')} |`);

  return {
    markdown: [header, separator, ...body].join('\n'),
    nextIndex: idx,
  };
}

function classifyHeadingLevel(
  line: TextLine,
  bodyFontSize: number,
  prevGap: number | null,
  nextGap: number | null
): 1 | 2 | 3 | null {
  const text = line.text;
  if (!text || text.length > 140) return null;
  if (UNORDERED_BULLET_RE.test(text)) return null;

  const ratio = line.fontSize / Math.max(bodyFontSize, 1);

  // Allow numbered section headings like "1. Overview" when font size is clearly larger than body
  if (ORDERED_LIST_RE.test(text) && ratio < 1.15) return null;

  if (ratio >= 1.55) return 1;
  if (ratio >= 1.28) return 2;
  if (ratio >= 1.12 && !/[。！？.!?]$/.test(text)) return 3;

  // Bold standalone short heading with slightly larger size or clear vertical separation
  if (
    line.isBold &&
    ratio >= 1.02 &&
    text.length <= 80 &&
    !/[。！？.!?]$/.test(text) &&
    ((prevGap !== null && prevGap >= line.height * 1.4) ||
      (nextGap !== null && nextGap >= line.height * 1.25) ||
      prevGap === null)
  ) {
    return 3;
  }

  return null;
}

function joinWrappedLines(prev: string, next: string): string {
  const a = prev.trimEnd();
  const b = next.trimStart();
  if (!a) return b;
  if (!b) return a;

  // De-hyphenate wrapped English words: "develop-" + "ment" -> "development"
  if (/[A-Za-z]-$/.test(a) && /^[a-z]/.test(b)) {
    return `${a.slice(0, -1)}${b}`;
  }

  // CJK continuation: no space
  if (endsWithCjk(a) && startsWithCjk(b)) {
    return `${a}${b}`;
  }

  return `${a} ${b}`;
}

function convertRegionLinesToMarkdown(
  lines: readonly TextLine[],
  bodyFontSize: number,
  links: readonly PdfLinkAnnotation[]
): string {
  if (lines.length === 0) return '';

  const blocks: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // 1. Fenced code block (consecutive monospace lines)
    if (line.isMonospace) {
      const codeLines: TextLine[] = [];
      let j = i;
      while (j < lines.length) {
        const curr = lines[j];
        if (!curr.isMonospace) break;
        if (j > i && curr.y - lines[j - 1].y > curr.height * 2.8) break;
        codeLines.push(curr);
        j += 1;
      }
      if (codeLines.length >= 2 || codeLines[0].text.length >= 16) {
        const baseX = Math.min(...codeLines.map((l) => l.xMin));
        const charWidth = Math.max(4, codeLines[0].fontSize * 0.6);
        const formatted = codeLines.map((l) => {
          const indentSpaces = Math.max(0, Math.round((l.xMin - baseX) / charWidth));
          return `${' '.repeat(Math.min(indentSpaces, 24))}${l.text}`;
        });
        blocks.push(`\`\`\`\n${formatted.join('\n')}\n\`\`\``);
        i = j;
        continue;
      }
    }

    // 2. GFM Table
    const tableResult = tryConsumeTable(lines, i, links);
    if (tableResult) {
      blocks.push(tableResult.markdown);
      i = tableResult.nextIndex;
      continue;
    }

    // 3. Heading
    const prevGap = i > 0 ? line.y - lines[i - 1].y : null;
    const nextGap = i + 1 < lines.length ? lines[i + 1].y - line.y : null;
    const headingLevel = classifyHeadingLevel(line, bodyFontSize, prevGap, nextGap);
    if (headingLevel !== null) {
      // Merge immediate multi-line wrapped heading of the same font size
      let headingText = line.markdownText;
      let j = i + 1;
      while (j < lines.length) {
        const nextLine = lines[j];
        const gap = nextLine.y - lines[j - 1].y;
        if (
          Math.abs(nextLine.fontSize - line.fontSize) <= 0.6 &&
          gap <= line.height * 1.45 &&
          headingText.length + nextLine.text.length <= 160 &&
          !UNORDERED_BULLET_RE.test(nextLine.text) &&
          !ORDERED_LIST_RE.test(nextLine.text)
        ) {
          headingText = joinWrappedLines(headingText, nextLine.markdownText);
          j += 1;
        } else {
          break;
        }
      }
      blocks.push(`${'#'.repeat(headingLevel)} ${headingText}`);
      i = j;
      continue;
    }

    // 4. List (unordered or ordered)
    const unorderedMatch = line.markdownText.match(UNORDERED_BULLET_RE);
    const orderedMatch = line.markdownText.match(ORDERED_LIST_RE);
    if (unorderedMatch || orderedMatch) {
      const listItems: string[] = [];
      const baseListX = line.xMin;
      let j = i;

      while (j < lines.length) {
        const curr = lines[j];
        const uMatch = curr.markdownText.match(UNORDERED_BULLET_RE);
        const oMatch = curr.markdownText.match(ORDERED_LIST_RE);

        if (uMatch || oMatch) {
          const indentLevel = curr.xMin - baseListX > curr.fontSize * 1.2 ? 1 : 0;
          const indent = '  '.repeat(indentLevel);
          const itemPrefix = uMatch ? '-' : `${oMatch![1]}.`;
          const itemBody = uMatch ? uMatch[2].trim() : oMatch![2].trim();
          listItems.push(`${indent}${itemPrefix} ${itemBody}`);
          j += 1;
          continue;
        }

        // Wrapped continuation line for the current list item
        if (
          listItems.length > 0 &&
          !curr.isMonospace &&
          curr.y - lines[j - 1].y <= Math.max(curr.height, lines[j - 1].height) * 1.55 &&
          curr.xMin >= baseListX - curr.fontSize * 0.5 &&
          classifyHeadingLevel(curr, bodyFontSize, curr.y - lines[j - 1].y, null) === null &&
          !tryConsumeTable(lines, j, links)
        ) {
          listItems[listItems.length - 1] = joinWrappedLines(
            listItems[listItems.length - 1],
            curr.markdownText
          );
          j += 1;
          continue;
        }

        break;
      }

      blocks.push(listItems.join('\n'));
      i = j;
      continue;
    }

    // 5. Body paragraph (merge consecutive wrapped lines)
    let para = line.markdownText;
    let j = i + 1;
    while (j < lines.length) {
      const prev = lines[j - 1];
      const curr = lines[j];
      const vGap = curr.y - prev.y;
      const lineStep = Math.max(prev.height, curr.height, bodyFontSize);

      if (vGap > lineStep * 1.65) break;
      if (curr.isMonospace) break;
      if (UNORDERED_BULLET_RE.test(curr.text) || ORDERED_LIST_RE.test(curr.text)) break;
      if (tryConsumeTable(lines, j, links)) break;

      const currNextGap = j + 1 < lines.length ? lines[j + 1].y - curr.y : null;
      if (classifyHeadingLevel(curr, bodyFontSize, vGap, currNextGap) !== null) break;

      // Paragraph indent on new line when previous line ended with sentence punctuation
      if (
        curr.xMin - prev.xMin > bodyFontSize * 1.5 &&
        /[。！？.!?]$/.test(prev.text)
      ) {
        break;
      }

      para = joinWrappedLines(para, curr.markdownText);
      j += 1;
    }

    blocks.push(para);
    i = j;
  }

  return blocks.join('\n\n');
}

/**
 * Convert extracted PDF pages into clean GFM Markdown.
 * Throws `PdfConversionError('NO_TEXT_LAYER')` if no extractable text exists.
 */
export function convertPdfPagesToMarkdown(pages: readonly PdfPageData[]): PdfConversionResult {
  const totalChars = pages.reduce(
    (sum, p) =>
      sum + p.spans.reduce((s, span) => s + span.str.replace(/\s+/g, '').length, 0),
    0
  );

  if (pages.length === 0 || totalChars === 0) {
    throw new PdfConversionError(
      'NO_TEXT_LAYER',
      'No extractable text found in PDF (possibly a scanned image PDF).'
    );
  }

  const bodyFontSize = computeBodyFontSize(pages);
  const repeatingHF = detectRepeatingHeadersFooters(pages);
  const pageMarkdowns: string[] = [];

  for (const page of pages) {
    const links = page.links ?? [];
    const regions = partitionPageRegions(page);
    const regionOutputs: string[] = [];

    for (const regionSpans of regions) {
      let lines = groupSpansIntoLines(regionSpans, links);

      // Strip repeating headers/footers and standalone margin page numbers
      if (page.height > 0) {
        lines = lines.filter((line) => {
          const inMargin = line.y <= page.height * 0.09 || line.y >= page.height * 0.9;
          if (!inMargin) return true;
          if (pages.length >= 2 && STANDALONE_PAGE_NUM_RE.test(line.text)) {
            return false;
          }
          if (repeatingHF.has(normalizeHeaderFooterKey(line.text))) {
            return false;
          }
          return true;
        });
      }

      const regionMd = convertRegionLinesToMarkdown(lines, bodyFontSize, links);
      if (regionMd.trim()) {
        regionOutputs.push(regionMd.trim());
      }
    }

    const pageMd = regionOutputs.join('\n\n').trim();
    if (pageMd) {
      pageMarkdowns.push(pageMd);
    }
  }

  if (pageMarkdowns.length === 0) {
    throw new PdfConversionError(
      'NO_TEXT_LAYER',
      'No extractable text remained after processing PDF.'
    );
  }

  const markdown = `${pageMarkdowns
    .join('\n\n---\n\n')
    .replace(/[\u2F00-\u2FD5]/g, (ch) => ch.normalize('NFKC'))
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()}\n`;

  return {
    markdown,
    pageCount: pages.length,
    nonEmptyPageCount: pageMarkdowns.length,
  };
}
