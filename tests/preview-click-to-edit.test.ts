import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

import { TRANSLATIONS } from '../src/i18n/translations.ts';
import {
  adjustRangeForSegment,
  applyEmptyDocDraft,
  applySegmentCheckboxToggle,
  clampLineRange,
  createImeGuardState,
  createRehypeTopLevelBlockLines,
  detectLineEnding,
  imeBlurCommit,
  imeCompositionEnd,
  imeCompositionStart,
  imeValueChange,
  preparePreviewMarkdown,
  replaceLineRange,
  resolveCancelEdit,
  resolveCheckboxLineForSegment,
  resolveEditableRange,
  shouldIgnoreEditorKeyDown,
  shouldIgnorePreviewClick,
  splitDocumentAroundRange,
  splitFrontmatter,
  syncCancelBaseline,
  toggleTaskListCheckboxAtLine,
} from '../src/utils/previewEdit.ts';
import type { ClickTargetLike, LineRange } from '../src/utils/previewEdit.ts';

interface RenderedBlockMeta {
  readonly tag: string;
  readonly startLine: number;
  readonly endLine: number;
}

/**
 * Render Markdown through the EXACT same preparation + rehype positioning
 * pipeline used by `MarkdownViewer.tsx`, returning HTML and extracted block ranges.
 */
function renderWithProductionPipeline(
  markdown: string,
  options?: { readonly allowFrontmatter?: boolean; readonly baseLineOffset?: number }
): {
  readonly html: string;
  readonly frontmatter: string | null;
  readonly bodyLineOffset: number;
  readonly blocks: RenderedBlockMeta[];
  readonly taskLines: number[];
} {
  const prepared = preparePreviewMarkdown(markdown, options);
  const html = prepared.body.length
    ? renderToStaticMarkup(
        React.createElement(
          ReactMarkdown,
          {
            remarkPlugins: [remarkGfm],
            rehypePlugins: [createRehypeTopLevelBlockLines(prepared.bodyLineOffset)],
          },
          prepared.body
        )
      )
    : '';

  const blocks: RenderedBlockMeta[] = [];
  const blockRe = /<([a-z0-9]+)\b[^>]*data-block-start="(\d+)"[^>]*data-block-end="(\d+)"/gi;
  let match = blockRe.exec(html);
  while (match) {
    blocks.push({
      tag: match[1].toLowerCase(),
      startLine: Number(match[2]),
      endLine: Number(match[3]),
    });
    match = blockRe.exec(html);
  }

  const taskLines: number[] = [];
  const taskRe = /<input\b[^>]*data-task-line="(\d+)"/gi;
  let taskMatch = taskRe.exec(html);
  while (taskMatch) {
    taskLines.push(Number(taskMatch[1]));
    taskMatch = taskRe.exec(html);
  }

  return {
    html,
    frontmatter: prepared.frontmatter,
    bodyLineOffset: prepared.bodyLineOffset,
    blocks,
    taskLines,
  };
}

const SAMPLE_DOC_LF = [
  '# Main Heading',
  '',
  'First paragraph line 1',
  'First paragraph line 2',
  '',
  '- Item alpha',
  '- Item beta',
  '',
  '> Quote line 1',
  '> Quote line 2',
  '',
  '```ts',
  'const answer = 42;',
  '```',
  '',
  '| Name | Score |',
  '| :--- | ---: |',
  '| Alice | 95 |',
  '| Bob | 88 |',
  '',
].join('\n');

test('production ReactMarkdown pipeline locates heading, paragraph, list, blockquote, code block, and table with exact 0-based line ranges', () => {
  const rendered = renderWithProductionPipeline(SAMPLE_DOC_LF);

  assert.equal(rendered.frontmatter, null);
  assert.equal(rendered.bodyLineOffset, 0);
  assert.deepEqual(rendered.blocks, [
    { tag: 'h1', startLine: 0, endLine: 0 },
    { tag: 'p', startLine: 2, endLine: 3 },
    { tag: 'ul', startLine: 5, endLine: 6 },
    { tag: 'blockquote', startLine: 8, endLine: 9 },
    { tag: 'pre', startLine: 11, endLine: 13 },
    { tag: 'table', startLine: 15, endLine: 18 },
  ]);

  const heading = rendered.blocks[0];
  assert.equal(splitDocumentAroundRange(SAMPLE_DOC_LF, heading).blockText, '# Main Heading');

  const updatedHeading = replaceLineRange(SAMPLE_DOC_LF, heading, '# Updated Title');
  assert.ok(updatedHeading.startsWith('# Updated Title\n\nFirst paragraph line 1\n'));
  assert.ok(updatedHeading.endsWith('| Bob | 88 |\n'));

  const table = rendered.blocks[5];
  const updatedTable = replaceLineRange(
    SAMPLE_DOC_LF,
    table,
    '| Name | Score |\n| :--- | ---: |\n| Alice | 99 |\n| Bob | 88 |'
  );
  assert.ok(updatedTable.includes('| Alice | 99 |'));
  assert.ok(updatedTable.includes('const answer = 42;'));

  const code = rendered.blocks[4];
  const updatedCode = replaceLineRange(SAMPLE_DOC_LF, code, '```ts\nconst answer = 100;\n```');
  assert.ok(updatedCode.includes('const answer = 100;'));
  assert.ok(updatedCode.includes('> Quote line 1\n> Quote line 2'));
});

test('YAML frontmatter is separated cleanly (no <hr>/<h2> split), non-editable, and body blocks keep exact shifted 0-based line ranges with CRLF preserved', () => {
  const frontmatter = '---\r\ntitle: Quarterly Report\r\ntags: [finance, q4]\r\n---\r\n';
  const heading = '# Summary\r\n';
  const para1 = 'Original paragraph with   trailing spaces  \r\n';
  const list = '  - Indented list item 1\r\n    - Nested child\r\n';
  const doc = `${frontmatter}\r\n${heading}\r\n${para1}\r\n${list}`;

  assert.equal(detectLineEnding(doc), '\r\n');

  const rendered = renderWithProductionPipeline(doc);

  // Frontmatter must NOT be split into <hr> + Setext <h2>
  assert.equal(rendered.frontmatter, '---\ntitle: Quarterly Report\ntags: [finance, q4]\n---');
  assert.equal(rendered.bodyLineOffset, 4);
  assert.equal(rendered.html.includes('<hr'), false);
  assert.equal(rendered.html.includes('<h2'), false);
  assert.equal(rendered.html.includes('Quarterly Report'), false);

  // Body blocks must carry exact document-level 0-based line indices
  assert.deepEqual(rendered.blocks, [
    { tag: 'h1', startLine: 5, endLine: 5 },
    { tag: 'p', startLine: 7, endLine: 7 },
    { tag: 'ul', startLine: 9, endLine: 10 },
  ]);

  const paraBlock = rendered.blocks[1];
  assert.equal(
    splitDocumentAroundRange(doc, paraBlock).blockText,
    'Original paragraph with   trailing spaces  '
  );

  // Textarea emits LF; replaceLineRange must convert to CRLF and keep frontmatter byte-for-byte
  const replaced = replaceLineRange(doc, paraBlock, 'Edited line 1\nEdited line 2');
  assert.equal(
    replaced,
    `${frontmatter}\r\n${heading}\r\nEdited line 1\r\nEdited line 2\r\n\r\n${list}`
  );
  assert.equal(replaced.replace(/\r\n/g, '').includes('\n'), false);

  // Unclosed `---` at line 0 must NOT be treated as frontmatter
  const hrOnly = splitFrontmatter('---\n\nJust a horizontal rule\n');
  assert.equal(hrOnly.frontmatter, null);
  assert.equal(hrOnly.bodyLineOffset, 0);

  // Frontmatter closed with `...` is also supported
  const dotClosed = splitFrontmatter('---\nauthor: Ada\n...\n# Body\n');
  assert.equal(dotClosed.frontmatter, '---\nauthor: Ada\n...');
  assert.equal(dotClosed.bodyLineOffset, 3);
  assert.equal(dotClosed.body, '# Body\n');
});

test('task list checkboxes receive accurate shifted data-task-line, toggle losslessly, and avoid pointer-events-none', () => {
  const doc = [
    '---',
    'title: Sprint Tasks',
    '---',
    '',
    '- [ ] Unchecked item',
    '- [x] Checked item',
    '  - [X] Nested uppercase checked',
    '',
  ].join('\r\n');

  const rendered = renderWithProductionPipeline(doc);
  assert.deepEqual(rendered.taskLines, [4, 5, 6]);

  const afterCheck = toggleTaskListCheckboxAtLine(doc, 4);
  assert.ok(afterCheck.includes('- [x] Unchecked item\r\n'));
  assert.equal(afterCheck.replace(/\r\n/g, '').includes('\n'), false);

  const afterUncheck = toggleTaskListCheckboxAtLine(afterCheck, 6);
  assert.ok(afterUncheck.includes('  - [ ] Nested uppercase checked\r\n'));

  // Non-task line or out-of-bounds index is a safe no-op
  assert.equal(toggleTaskListCheckboxAtLine(doc, 1), doc);
  assert.equal(toggleTaskListCheckboxAtLine(doc, 99), doc);
  assert.equal(toggleTaskListCheckboxAtLine(doc, -1), doc);

  // Ensure MarkdownViewer checkbox does NOT use pointer-events-none
  const viewerSrc = fs
    .readFileSync(path.resolve('src/components/MarkdownViewer.tsx'), 'utf8')
    .replace(/\r\n/g, '\n');
  assert.equal(viewerSrc.includes('pointer-events-none'), false);
});

test('shouldIgnorePreviewClick blocks interactive elements (including img & input), modifier clicks (Ctrl/Meta/Shift/Alt), right-click, and active selection', () => {
  const makeTarget = (matchedSelector: string | null, tagName = 'DIV'): ClickTargetLike => ({
    tagName,
    closest: (selector: string) =>
      matchedSelector && selector.includes(matchedSelector)
        ? { tagName: matchedSelector.toUpperCase() }
        : null,
  });

  // Links, buttons, inputs (checkbox), sortable table headers, and images must NOT enter inline edit
  assert.equal(
    shouldIgnorePreviewClick({ target: makeTarget('a', 'SPAN'), selectedText: '', button: 0 }),
    true
  );
  assert.equal(
    shouldIgnorePreviewClick({ target: makeTarget('button', 'SVG'), selectedText: '', button: 0 }),
    true
  );
  assert.equal(
    shouldIgnorePreviewClick({ target: makeTarget('input', 'INPUT'), selectedText: '', button: 0 }),
    true
  );
  assert.equal(
    shouldIgnorePreviewClick({ target: makeTarget('th', 'SPAN'), selectedText: '', button: 0 }),
    true
  );
  assert.equal(
    shouldIgnorePreviewClick({ target: makeTarget('img', 'IMG'), selectedText: '', button: 0 }),
    true
  );
  assert.equal(
    shouldIgnorePreviewClick({ target: { tagName: 'IMG' }, selectedText: '', button: 0 }),
    true
  );

  // Active text selection must NOT enter inline edit
  assert.equal(
    shouldIgnorePreviewClick({
      target: makeTarget(null, 'P'),
      selectedText: 'highlighted words',
      button: 0,
    }),
    true
  );

  // Non-primary button and Ctrl/Meta/Shift/Alt modifier clicks must NOT enter inline edit
  assert.equal(
    shouldIgnorePreviewClick({ target: makeTarget(null, 'P'), selectedText: '', button: 2 }),
    true
  );
  assert.equal(
    shouldIgnorePreviewClick({
      target: makeTarget(null, 'P'),
      selectedText: '',
      button: 0,
      ctrlKey: true,
    }),
    true
  );
  assert.equal(
    shouldIgnorePreviewClick({
      target: makeTarget(null, 'P'),
      selectedText: '',
      button: 0,
      metaKey: true,
    }),
    true
  );
  assert.equal(
    shouldIgnorePreviewClick({
      target: makeTarget(null, 'P'),
      selectedText: '',
      button: 0,
      shiftKey: true,
    }),
    true
  );
  assert.equal(
    shouldIgnorePreviewClick({
      target: makeTarget(null, 'P'),
      selectedText: '',
      button: 0,
      altKey: true,
    }),
    true
  );

  // Normal left-click on plain paragraph / text with no selection SHOULD enter inline edit
  assert.equal(
    shouldIgnorePreviewClick({ target: makeTarget(null, 'P'), selectedText: '   ', button: 0 }),
    false
  );
});

test('IME composition lifecycle suppresses intermediate pinyin writes, protects Esc cancel, and coordinates compositionend with blur', () => {
  let state = createImeGuardState('Hello');
  const emitted: string[] = [];

  // 1. Start IME composition -> intermediate pinyin does NOT emit or dirty the document
  state = imeCompositionStart(state);
  assert.equal(state.composing, true);

  let step = imeValueChange(state, 'Hellonihao');
  state = step.state;
  assert.equal(step.shouldEmit, false);
  assert.equal(emitted.length, 0);

  // 2. Pressing Escape during composition must be ignored by editor keydown handler
  assert.equal(shouldIgnoreEditorKeyDown(state, { isComposing: false, keyCode: 27 }), true);

  // 3. Browser cancels composition -> compositionend restores 'Hello' -> still NOT dirty
  step = imeCompositionEnd(state, 'Hello');
  state = step.state;
  assert.equal(state.composing, false);
  assert.equal(step.shouldEmit, false);
  assert.equal(emitted.length, 0);

  // 4. New composition confirmed with Chinese text -> emits once on compositionend
  state = imeCompositionStart(state);
  step = imeValueChange(state, 'Helloㄋㄧˇ');
  state = step.state;
  assert.equal(step.shouldEmit, false);

  step = imeCompositionEnd(state, 'Hello你好');
  state = step.state;
  assert.equal(state.composing, false);
  assert.equal(step.shouldEmit, true);
  emitted.push('Hello你好');

  // 5. Subsequent blur after compositionend does not double-emit, still commits
  const blurAfterEnd = imeBlurCommit(state, 'Hello你好');
  state = blurAfterEnd.state;
  assert.equal(blurAfterEnd.shouldEmit, false);
  assert.equal(blurAfterEnd.shouldCommit, true);

  // 6. Blur occurring before compositionend flushes final text and commits cleanly
  state = imeCompositionStart(state);
  const blurMidComposition = imeBlurCommit(state, 'Hello你好世界');
  state = blurMidComposition.state;
  assert.equal(state.composing, false);
  assert.equal(blurMidComposition.shouldEmit, true);
  assert.equal(blurMidComposition.shouldCommit, true);
});

test('single-click switch between blocks adjusts after-segment ranges accurately when edited block grows, shrinks, or is deleted', () => {
  const originalDoc = ['# Title', '', 'Para 1', '', 'Para 2', ''].join('\n');
  // Editing Para 1 (line 2..2). Para 2 in `after` segment has raw range 4..4.
  const rawAfterRange: LineRange = { startLine: 4, endLine: 4 };
  const rawBeforeRange: LineRange = { startLine: 0, endLine: 0 };

  // 1. Expand Para 1 by +2 lines -> Para 2 shifts from 4..4 to 6..6
  const expandedDoc = replaceLineRange(
    originalDoc,
    { startLine: 2, endLine: 2 },
    'Para 1a\nPara 1b\nPara 1c'
  );
  const adjustedExpanded = adjustRangeForSegment(rawAfterRange, 'after', originalDoc, expandedDoc);
  assert.deepEqual(adjustedExpanded, { startLine: 6, endLine: 6 });
  assert.equal(splitDocumentAroundRange(expandedDoc, adjustedExpanded).blockText, 'Para 2');

  // 2. Delete Para 1 (also removes 1 redundant blank line, -2 lines) -> Para 2 shifts to 2..2
  const deletedDoc = replaceLineRange(originalDoc, { startLine: 2, endLine: 2 }, '');
  const adjustedDeleted = adjustRangeForSegment(rawAfterRange, 'after', originalDoc, deletedDoc);
  assert.deepEqual(adjustedDeleted, { startLine: 2, endLine: 2 });
  assert.equal(splitDocumentAroundRange(deletedDoc, adjustedDeleted).blockText, 'Para 2');

  // 3. Clicking a block in `before` segment keeps exact line index regardless of edits
  const adjustedBefore = adjustRangeForSegment(rawBeforeRange, 'before', originalDoc, expandedDoc);
  assert.deepEqual(adjustedBefore, { startLine: 0, endLine: 0 });
  assert.equal(splitDocumentAroundRange(expandedDoc, adjustedBefore).blockText, '# Title');
});

test('clicking a surrounding before/after task-list checkbox mid-edit commits edit and toggles the exact checkbox across line-count changes', () => {
  const anchorDoc = [
    '---',
    'title: Checklist Doc',
    '---',
    '',
    '- [ ] Before task 1',
    '- [x] Before task 2',
    '',
    'Middle line 1',
    'Middle line 2',
    'Middle line 3',
    '',
    '- [ ] After task 1',
    '- [x] After task 2',
    '',
  ].join('\r\n');

  // Edit the middle 3-line paragraph (lines 7..9)
  const split = splitDocumentAroundRange(anchorDoc, { startLine: 7, endLine: 9 });
  const beforeRendered = renderWithProductionPipeline(split.before, {
    allowFrontmatter: true,
    baseLineOffset: 0,
  });
  const afterRendered = renderWithProductionPipeline(split.after, {
    allowFrontmatter: false,
    baseLineOffset: split.range.endLine + 1,
  });

  assert.deepEqual(beforeRendered.taskLines, [4, 5]);
  assert.deepEqual(afterRendered.taskLines, [11, 12]);

  // 1. Clicking a `before` segment checkbox after expanding the edited block:
  //    keeps exact `before` line index, preserves the edited block, and toggles the checkbox.
  const expandedContent = replaceLineRange(
    anchorDoc,
    split.range,
    'Edited A\nEdited B\nEdited C\nEdited D\nEdited E'
  );
  assert.equal(
    resolveCheckboxLineForSegment(beforeRendered.taskLines[0], 'before', anchorDoc, expandedContent),
    4
  );
  const afterBeforeToggle = applySegmentCheckboxToggle(anchorDoc, expandedContent, {
    rawLineIndex: beforeRendered.taskLines[0],
    segment: 'before',
  });
  assert.ok(afterBeforeToggle.includes('- [x] Before task 1\r\n'));
  assert.ok(afterBeforeToggle.includes('- [x] Before task 2\r\n'));
  assert.ok(afterBeforeToggle.includes('Edited A\r\nEdited B\r\nEdited C\r\nEdited D\r\nEdited E\r\n'));
  assert.equal(afterBeforeToggle.replace(/\r\n/g, '').includes('\n'), false);

  // 2. Clicking an `after` segment checkbox after expanding the edited block (+2 lines):
  //    offsets raw line 11 -> 13 and toggles only After task 1 while keeping the edited block.
  assert.equal(
    resolveCheckboxLineForSegment(afterRendered.taskLines[0], 'after', anchorDoc, expandedContent),
    13
  );
  const afterExpandedToggle = applySegmentCheckboxToggle(anchorDoc, expandedContent, {
    rawLineIndex: afterRendered.taskLines[0],
    segment: 'after',
  });
  assert.ok(afterExpandedToggle.includes('Edited A\r\nEdited B\r\nEdited C\r\nEdited D\r\nEdited E\r\n'));
  assert.ok(afterExpandedToggle.includes('- [x] After task 1\r\n'));
  assert.ok(afterExpandedToggle.includes('- [x] After task 2\r\n'));
  assert.ok(afterExpandedToggle.includes('- [ ] Before task 1\r\n'));

  // 3. Clicking an `after` segment checkbox after shrinking the edited block (-2 lines):
  //    offsets raw line 12 -> 10 and unchecks After task 2 while keeping the shortened edit.
  const shrunkContent = replaceLineRange(anchorDoc, split.range, 'Single line edit');
  assert.equal(
    resolveCheckboxLineForSegment(afterRendered.taskLines[1], 'after', anchorDoc, shrunkContent),
    10
  );
  const afterShrunkToggle = applySegmentCheckboxToggle(anchorDoc, shrunkContent, {
    rawLineIndex: afterRendered.taskLines[1],
    segment: 'after',
  });
  assert.ok(afterShrunkToggle.includes('Single line edit\r\n'));
  assert.ok(afterShrunkToggle.includes('- [ ] After task 1\r\n'));
  assert.ok(afterShrunkToggle.includes('- [ ] After task 2\r\n'));

  // 4. Deleting the edited block (-4 lines including redundant blank separator):
  //    offsets raw line 11 -> 7 and toggles After task 1 cleanly.
  const deletedContent = replaceLineRange(anchorDoc, split.range, '');
  assert.equal(
    resolveCheckboxLineForSegment(afterRendered.taskLines[0], 'after', anchorDoc, deletedContent),
    7
  );
  const afterDeletedToggle = applySegmentCheckboxToggle(anchorDoc, deletedContent, {
    rawLineIndex: afterRendered.taskLines[0],
    segment: 'after',
  });
  assert.equal(afterDeletedToggle.includes('Middle line 1'), false);
  assert.ok(afterDeletedToggle.includes('- [x] After task 1\r\n'));

  // 5. Out-of-bounds or invalid line index safely no-ops
  assert.equal(resolveCheckboxLineForSegment(-1, 'before', anchorDoc, expandedContent), -1);
  assert.equal(resolveCheckboxLineForSegment(999, 'after', anchorDoc, expandedContent), -1);
  assert.equal(
    applySegmentCheckboxToggle(anchorDoc, expandedContent, {
      rawLineIndex: 999,
      segment: 'after',
    }),
    expandedContent
  );

  // 6. Verify MarkdownViewer coordinates pendingCheckboxToggleRef, Done IME flush, and empty-doc stopPropagation
  const viewerSrc = fs
    .readFileSync(path.resolve('src/components/MarkdownViewer.tsx'), 'utf8')
    .replace(/\r\n/g, '\n');
  assert.ok(viewerSrc.includes('pendingCheckboxToggleRef'));
  assert.ok(viewerSrc.includes('applySegmentCheckboxToggle'));
  assert.ok(viewerSrc.includes('onClick={handleDoneClick}'));
  assert.ok(viewerSrc.includes('if (isEmptyDoc) {\n            e.stopPropagation();'));
});

test('Ctrl+S mid-edit updates cancel baseline so subsequent edits cancelled via Esc never leave stale isDirty=true', () => {
  // Scenario 1: Document was ALREADY dirty before inline edit -> Ctrl+S -> edit -> Esc
  let baseline = { content: '# Dirty Before Edit\n', isDirty: true };
  // External Ctrl+S clears doc.isDirty to false
  baseline = syncCancelBaseline(baseline, '# Dirty Before Edit\n', false);
  assert.deepEqual(baseline, { content: '# Dirty Before Edit\n', isDirty: false });

  // User edits further, then presses Esc
  const afterEsc1 = resolveCancelEdit(baseline, '# Edited After Save\n');
  assert.deepEqual(afterEsc1, { content: '# Dirty Before Edit\n', isDirty: false });

  // Scenario 2: Clean doc -> edit to V1 -> Ctrl+S -> edit to V2 -> Esc restores V1 with isDirty: false
  let baseline2 = { content: '# Initial\n', isDirty: false };
  baseline2 = syncCancelBaseline(baseline2, '# Saved V1\n', false);
  assert.deepEqual(baseline2, { content: '# Saved V1\n', isDirty: false });
  assert.deepEqual(resolveCancelEdit(baseline2, '# Unsaved V2\n'), {
    content: '# Saved V1\n',
    isDirty: false,
  });

  // Scenario 3: Ctrl+S then immediate Esc without further edits -> no-op
  assert.equal(resolveCancelEdit(baseline2, '# Saved V1\n'), null);

  // Scenario 4: Dirty doc edited without Ctrl+S -> Esc restores original dirty content with isDirty: true
  const baseline3 = { content: '# Dirty Original\n', isDirty: true };
  assert.deepEqual(resolveCancelEdit(baseline3, '# Dirty Modified\n'), {
    content: '# Dirty Original\n',
    isDirty: true,
  });
});

test('whitespace-only CRLF documents preserve CRLF when starting to type, and empty/deletion edge cases behave cleanly', () => {
  // 1. Whitespace-only CRLF document preserves CRLF
  assert.equal(applyEmptyDocDraft('\r\n\r\n', '# Fresh\n\nBody'), '# Fresh\r\n\r\nBody');
  assert.equal(applyEmptyDocDraft('   \r\n', 'Line 1\nLine 2'), 'Line 1\r\nLine 2');
  // Truly empty or LF document uses LF
  assert.equal(applyEmptyDocDraft('', '# Fresh\n\nBody'), '# Fresh\n\nBody');
  assert.equal(applyEmptyDocDraft('\n\n', 'Line 1\nLine 2'), 'Line 1\nLine 2');

  // 2. Preserve LF without adding trailing newline if absent
  const noTrailing = '# Title\n\nLast paragraph without trailing newline';
  assert.equal(detectLineEnding(noTrailing), '\n');
  assert.equal(
    replaceLineRange(noTrailing, { startLine: 2, endLine: 2 }, 'Updated last paragraph'),
    '# Title\n\nUpdated last paragraph'
  );

  // 3. Delete first / middle / last / only block cleanly
  const threeBlocks = '# One\n\nMiddle block\n\n# Two\n';
  assert.equal(replaceLineRange(threeBlocks, { startLine: 2, endLine: 2 }, ''), '# One\n\n# Two\n');
  assert.equal(
    replaceLineRange(threeBlocks, { startLine: 0, endLine: 0 }, ''),
    'Middle block\n\n# Two\n'
  );
  assert.equal(
    replaceLineRange(threeBlocks, { startLine: 4, endLine: 4 }, ''),
    '# One\n\nMiddle block\n'
  );
  assert.equal(replaceLineRange('Only line\n', { startLine: 0, endLine: 0 }, ''), '');
});

test('out-of-bounds clamping, nested structures, and InlineBlockEditor focus effect isolation', () => {
  // 1. Out-of-bounds clamping
  const smallDoc = 'Line 0\nLine 1\n';
  assert.deepEqual(clampLineRange({ startLine: -5, endLine: 999 }, 2), {
    startLine: 0,
    endLine: 1,
  });
  assert.deepEqual(clampLineRange({ startLine: 10, endLine: 2 }, 2), {
    startLine: 1,
    endLine: 1,
  });
  assert.deepEqual(resolveEditableRange({ startLine: 1, endLine: 99 }, 0, 2), {
    startLine: 0,
    endLine: 1,
  });
  assert.equal(
    replaceLineRange(smallDoc, { startLine: -10, endLine: 50 }, 'Replaced All'),
    'Replaced All\n'
  );

  // 2. Nested list & nested blockquote stay grouped as single top-level blocks in real renderer
  const nestedDoc = [
    '- Parent 1',
    '  - Child 1a',
    '    - Grandchild 1a1',
    '- Parent 2',
    '',
    '> Outer quote',
    '> > Nested quote',
    '> Back to outer',
    '',
  ].join('\n');

  const renderedNested = renderWithProductionPipeline(nestedDoc);
  assert.deepEqual(renderedNested.blocks, [
    { tag: 'ul', startLine: 0, endLine: 3 },
    { tag: 'blockquote', startLine: 5, endLine: 7 },
  ]);

  // 3. Verify InlineBlockEditor focus/selection effect is mount-only (independent of fontSize/syncHeight)
  const viewerSrc = fs
    .readFileSync(path.resolve('src/components/MarkdownViewer.tsx'), 'utf8')
    .replace(/\r\n/g, '\n');
  const focusEffectMatch = viewerSrc.match(
    /useEffect\(\(\) => \{\s*const el = textareaRef\.current;[\s\S]*?setSelectionRange\(endPos, endPos\);\s*\}, \[([^\]]*)\]\);/
  );
  assert.ok(focusEffectMatch, 'Mount-only focus/setSelectionRange useEffect must exist');
  assert.equal(
    focusEffectMatch[1].trim(),
    '',
    'Focus/selection useEffect must have empty dependency array [] so fontSize changes preserve caret'
  );
});

test('i18n translations include non-empty zh-TW and en strings for inline preview editing', () => {
  for (const locale of ['zh-TW', 'en'] as const) {
    const t = TRANSLATIONS[locale];
    assert.ok(t.inlineEditHint.trim().length > 0);
    assert.ok(t.inlineEditDone.trim().length > 0);
    assert.ok(t.inlineEditCancel.trim().length > 0);
    assert.ok(t.inlineEditEmptyPrompt.trim().length > 0);
    assert.ok(t.inlineEditPlaceholder.trim().length > 0);
    assert.ok(t.inlineEditBlockTitle.trim().length > 0);
  }
});
