import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  convertPdfPagesToMarkdown,
  isBoldFontName,
  isMonospaceFontName,
  PdfConversionError,
  type PdfPageData,
  type PdfTextSpan,
} from '../src/utils/pdfToMarkdownCore.ts';
import {
  isPdfFileName,
  pdfToMarkdownFileName,
  resolveUniqueMarkdownName,
  resolveUniqueMarkdownPath,
} from '../src/utils/pdfOutputName.ts';
import { classifyPdfJsError, convertPdfBytesToMarkdown } from '../src/utils/pdfConverter.ts';
import { TRANSLATIONS } from '../src/i18n/translations.ts';

function span(
  str: string,
  x: number,
  y: number,
  opts: Partial<PdfTextSpan> = {}
): PdfTextSpan {
  const fontSize = opts.fontSize ?? 12;
  return {
    str,
    x,
    y,
    width: opts.width ?? str.length * fontSize * 0.55,
    height: opts.height ?? fontSize,
    fontSize,
    fontName: opts.fontName,
    isBold: opts.isBold,
    isItalic: opts.isItalic,
    isMonospace: opts.isMonospace,
    hasEOL: opts.hasEOL,
  };
}

test('convertPdfPagesToMarkdown reconstructs heading hierarchy, paragraphs, and hyphenation', () => {
  const page: PdfPageData = {
    pageNumber: 1,
    width: 600,
    height: 800,
    spans: [
      span('Quarterly Architecture Report', 50, 60, { fontSize: 22, isBold: true }),
      span('1. Overview', 50, 110, { fontSize: 16, isBold: true }),
      span('This document describes the develop-', 50, 140, { fontSize: 12 }),
      span('ment roadmap for the next quarter.', 50, 156, { fontSize: 12 }),
      span('1.1 Details', 50, 195, { fontSize: 14, isBold: true }),
      span('All assets are bundled locally.', 50, 220, { fontSize: 12 }),
    ],
  };

  const result = convertPdfPagesToMarkdown([page]);
  assert.equal(result.pageCount, 1);
  assert.equal(result.nonEmptyPageCount, 1);
  assert.match(result.markdown, /^# Quarterly Architecture Report/m);
  assert.match(result.markdown, /^## 1\. Overview/m);
  assert.match(result.markdown, /describes the development roadmap/);
  assert.match(result.markdown, /^### 1\.1 Details/m);
});

test('convertPdfPagesToMarkdown joins Traditional/Simplified Chinese without spurious spaces', () => {
  const page: PdfPageData = {
    pageNumber: 1,
    width: 600,
    height: 800,
    spans: [
      span('系統架構說明', 50, 60, { fontSize: 20, isBold: true }),
      span('本系統', 50, 110, { fontSize: 12, width: 36 }),
      span('完全離線運作，', 87, 110, { fontSize: 12, width: 84 }),
      span('不會上傳任何資料。', 172, 110, { fontSize: 12, width: 108 }),
      span('支援繁體中文與简体中文混合排版，', 50, 128, { fontSize: 12, width: 192 }),
      span('確保閱讀流暢無亂碼。', 50, 146, { fontSize: 12, width: 120 }),
    ],
  };

  const { markdown } = convertPdfPagesToMarkdown([page]);
  assert.match(markdown, /^# 系統架構說明/m);
  assert.ok(markdown.includes('本系統完全離線運作，不會上傳任何資料。'));
  assert.ok(markdown.includes('支援繁體中文與简体中文混合排版，確保閱讀流暢無亂碼。'));
});

test('convertPdfPagesToMarkdown converts lists, fenced code blocks, links, and GFM tables', () => {
  const page: PdfPageData = {
    pageNumber: 1,
    width: 600,
    height: 800,
    spans: [
      span('• First bullet item', 50, 60),
      span('that wraps onto a second line.', 62, 76),
      span('• Second bullet item', 50, 94),
      span('  • Nested bullet', 75, 112),
      // Code block
      span('const total = 42;', 50, 160, { isMonospace: true, fontName: 'Courier' }),
      span('  return total;', 66, 176, { isMonospace: true, fontName: 'Courier' }),
      // GFM Table (3 columns, 3 rows)
      span('Metric', 50, 230, { width: 45 }),
      span('Q1 | Est', 200, 230, { width: 55 }),
      span('Q2', 360, 230, { width: 30 }),
      span('Revenue', 50, 250, { width: 50 }),
      span('120', 200, 250, { width: 30 }),
      span('145', 360, 250, { width: 30 }),
      span('Users', 50, 270, { width: 40 }),
      span('8,400', 200, 270, { width: 40 }),
      span('11,200', 360, 270, { width: 45 }),
      // Link paragraph
      span('Visit ', 50, 330, { width: 32 }),
      span('Vela Docs', 85, 330, { width: 65 }),
      span(' or ignore ', 152, 330, { width: 55 }),
      span('bad link', 210, 330, { width: 50 }),
    ],
    links: [
      { url: 'https://example.com/vela', rect: [83, 328, 152, 344] },
      { url: 'javascript:alert(1)', rect: [208, 328, 262, 344] },
    ],
  };

  const { markdown } = convertPdfPagesToMarkdown([page]);
  assert.ok(markdown.includes('- First bullet item that wraps onto a second line.'));
  assert.ok(markdown.includes('- Second bullet item'));
  assert.ok(markdown.includes('  - Nested bullet'));
  assert.ok(markdown.includes('```\nconst total = 42;\n  return total;\n```'));
  assert.ok(markdown.includes('| Metric | Q1 \\| Est | Q2 |'));
  assert.ok(markdown.includes('| --- | --- | --- |'));
  assert.ok(markdown.includes('| Revenue | 120 | 145 |'));
  assert.ok(markdown.includes('[Vela Docs](https://example.com/vela)'));
  assert.ok(!markdown.includes('javascript:alert(1)'));
});

test('convertPdfPagesToMarkdown preserves two-column reading order (left before right)', () => {
  const spans: PdfTextSpan[] = [
    // Full-width title crossing the middle gutter
    span('Two-Column Research Paper Title Spanning Center', 100, 50, {
      fontSize: 18,
      width: 400,
      isBold: true,
    }),
  ];

  // Left column (x=40..250)
  for (let i = 0; i < 7; i += 1) {
    spans.push(
      span(`Left column sentence number ${i + 1} with enough words.`, 40, 120 + i * 20, {
        width: 210,
      })
    );
  }
  // Right column (x=330..540)
  for (let i = 0; i < 7; i += 1) {
    spans.push(
      span(`Right column sentence number ${i + 1} with enough words.`, 330, 120 + i * 20, {
        width: 210,
      })
    );
  }

  const { markdown } = convertPdfPagesToMarkdown([
    { pageNumber: 1, width: 600, height: 800, spans },
  ]);

  const titlePos = markdown.indexOf('Two-Column Research Paper Title');
  const leftEndPos = markdown.indexOf('Left column sentence number 7');
  const rightStartPos = markdown.indexOf('Right column sentence number 1');

  assert.ok(titlePos >= 0, 'title present');
  assert.ok(leftEndPos > titlePos, 'left column follows title');
  assert.ok(rightStartPos > leftEndPos, 'right column follows entire left column');
});

test('convertPdfPagesToMarkdown strips repeating headers/footers and separates pages with ---', () => {
  const makePage = (n: number): PdfPageData => ({
    pageNumber: n,
    width: 600,
    height: 800,
    spans: [
      span('Confidential Annual Report', 50, 30, { fontSize: 10 }),
      span(`Body content on page ${n}.`, 50, 200, { fontSize: 12 }),
      span(`Page ${n} of 3`, 260, 760, { fontSize: 10 }),
    ],
  });

  const { markdown, pageCount, nonEmptyPageCount } = convertPdfPagesToMarkdown([
    makePage(1),
    makePage(2),
    makePage(3),
  ]);

  assert.equal(pageCount, 3);
  assert.equal(nonEmptyPageCount, 3);
  assert.ok(!markdown.includes('Confidential Annual Report'));
  assert.ok(!markdown.includes('Page 1 of 3'));
  assert.equal(
    markdown.trim(),
    'Body content on page 1.\n\n---\n\nBody content on page 2.\n\n---\n\nBody content on page 3.'
  );
});

test('convertPdfPagesToMarkdown throws NO_TEXT_LAYER for scanned/empty PDFs', () => {
  assert.throws(
    () => convertPdfPagesToMarkdown([{ pageNumber: 1, width: 600, height: 800, spans: [] }]),
    (err: unknown) => err instanceof PdfConversionError && err.code === 'NO_TEXT_LAYER'
  );
});

test('classifyPdfJsError and convertPdfBytesToMarkdown handle password and corrupted PDFs', async () => {
  const pwdErr = classifyPdfJsError({ name: 'PasswordException', message: 'No password given' });
  assert.equal(pwdErr.code, 'PASSWORD_REQUIRED');

  const corruptErr = classifyPdfJsError({ name: 'InvalidPDFException', message: 'Invalid PDF structure' });
  assert.equal(corruptErr.code, 'CORRUPTED_PDF');

  const unknownErr = classifyPdfJsError(new Error('unexpected failure'));
  assert.equal(unknownErr.code, 'UNKNOWN_ERROR');

  // Feed clearly corrupted bytes into the real pdfjs-dist parser
  const garbage = new TextEncoder().encode('not a real pdf file at all');
  await assert.rejects(
    () => convertPdfBytesToMarkdown(garbage),
    (err: unknown) => err instanceof PdfConversionError && err.code === 'CORRUPTED_PDF'
  );
});

test('font helpers detect monospace and bold font names', () => {
  assert.equal(isMonospaceFontName('BCDEEE+CourierNewPSMT'), true);
  assert.equal(isMonospaceFontName('g_d0_f2', 'monospace'), true);
  assert.equal(isMonospaceFontName('NotoSansTC-Regular', 'sans-serif'), false);
  assert.equal(isBoldFontName('NotoSansTC-Bold'), true);
  assert.equal(isBoldFontName('Arial-Regular'), false);
});

test('pdfOutputName handles anti-overwrite numbering for names and paths', () => {
  assert.equal(isPdfFileName('report.pdf'), true);
  assert.equal(isPdfFileName('REPORT.PDF'), true);
  assert.equal(isPdfFileName('notes.md'), false);
  assert.equal(pdfToMarkdownFileName('Quarterly Report.PDF'), 'Quarterly Report.md');

  assert.equal(resolveUniqueMarkdownName('doc.pdf', []), 'doc.md');
  assert.equal(resolveUniqueMarkdownName('doc.pdf', ['doc.md']), 'doc (1).md');
  assert.equal(
    resolveUniqueMarkdownName('doc.pdf', ['DOC.MD', 'doc (1).md', 'doc (2).md'], true),
    'doc (3).md'
  );

  const existing = new Set(['C:\\docs\\spec.md', 'C:\\docs\\spec (1).md']);
  assert.equal(
    resolveUniqueMarkdownPath('C:\\docs\\spec.pdf', (p) => existing.has(p)),
    'C:\\docs\\spec (2).md'
  );
});

test('i18n exposes bilingual PDF messages and updated drop hints, and converter uses no CDN', () => {
  for (const locale of ['zh-TW', 'en'] as const) {
    const t = TRANSLATIONS[locale];
    assert.ok(t.dropHint.toLowerCase().includes('.pdf'), `${locale} dropHint mentions .pdf`);
    assert.ok(
      t.dropOverlayTitle.toLowerCase().includes('.pdf'),
      `${locale} dropOverlayTitle mentions .pdf`
    );
    assert.ok(t.pdfConvertingStart('a.pdf').includes('a.pdf'));
    assert.ok(t.pdfConvertingProgress('a.pdf', 2, 10).includes('2/10'));
    assert.ok(t.pdfConvertedSaved('a.md').includes('a.md'));
    assert.ok(t.pdfConvertedTabOnly('a.md').includes('a.md'));
    assert.ok(t.pdfConvertedBatch(2, 1).includes('2'));
    assert.ok(t.pdfErrorNoText('scan.pdf').includes('scan.pdf'));
    assert.ok(t.pdfErrorPassword('enc.pdf').includes('enc.pdf'));
    assert.ok(t.pdfErrorCorrupted('bad.pdf').includes('bad.pdf'));
    assert.ok(t.pdfErrorGeneric('err.pdf', 'io').includes('err.pdf'));
  }

  assert.ok(
    TRANSLATIONS['zh-TW'].pdfErrorNoText('scan.pdf').includes('此 PDF 沒有可擷取文字'),
    'zh-TW no-text error includes required wording'
  );

  // Offline invariant: no external CDN URLs in pdfConverter.ts or vite.config.ts
  const converterSrc = fs.readFileSync(path.resolve('src/utils/pdfConverter.ts'), 'utf8');
  const viteSrc = fs.readFileSync(path.resolve('vite.config.ts'), 'utf8');
  for (const [label, src] of [
    ['pdfConverter.ts', converterSrc],
    ['vite.config.ts', viteSrc],
  ]) {
    assert.equal(
      /(?:cdnjs|unpkg|jsdelivr|http:\/\/|https:\/\/)/i.test(src),
      false,
      `${label} must not reference external CDN URLs`
    );
  }
});
