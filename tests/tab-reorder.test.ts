import test from 'node:test';
import assert from 'node:assert/strict';

import { TRANSLATIONS } from '../src/i18n/translations.ts';
import type { MarkdownDocument } from '../src/types/document.ts';
import {
  getDropSide,
  reorderTabById,
  resolveKeyboardReorder,
} from '../src/utils/tabReorder.ts';
import {
  isAllowedExternalUrl,
  openProjectPage,
  VELA_GITHUB_URL,
} from '../src/utils/externalUrl.ts';

function makeDoc(id: string, name: string): MarkdownDocument {
  return {
    id,
    name,
    folder: 'local',
    content: `# ${name}`,
    sizeBytes: 16,
    lastModified: '2026-01-01',
    isSample: false,
  };
}

test('reorderTabById moves a tab before an earlier target', () => {
  const docs = [makeDoc('a', 'a.md'), makeDoc('b', 'b.md'), makeDoc('c', 'c.md')];
  const next = reorderTabById(docs, 'c', 'a', true);
  assert.deepEqual(
    next.map((d) => d.id),
    ['c', 'a', 'b']
  );
});

test('reorderTabById moves a tab after a later target', () => {
  const docs = [makeDoc('a', 'a.md'), makeDoc('b', 'b.md'), makeDoc('c', 'c.md')];
  const next = reorderTabById(docs, 'a', 'b', false);
  assert.deepEqual(
    next.map((d) => d.id),
    ['b', 'a', 'c']
  );
});

test('reorderTabById is keyed by id, not display name (duplicate names stay distinct)', () => {
  const docs = [
    makeDoc('1', 'same.md'),
    makeDoc('2', 'other.md'),
    makeDoc('3', 'same.md'),
  ];
  const next = reorderTabById(docs, '3', '1', true);
  assert.deepEqual(
    next.map((d) => d.id),
    ['3', '1', '2']
  );
  assert.equal(next[0].name, 'same.md');
});

test('reorderTabById returns the same reference for no-ops', () => {
  const docs = [makeDoc('a', 'a.md'), makeDoc('b', 'b.md')];
  assert.equal(reorderTabById(docs, 'a', 'a', true), docs);
  assert.equal(reorderTabById(docs, 'x', 'a', true), docs);
  assert.equal(reorderTabById(docs, 'a', 'x', true), docs);
  // a already sits before b
  assert.equal(reorderTabById(docs, 'a', 'b', true), docs);
});

test('reorderTabById preserves all other tabs and their order', () => {
  const docs = ['a', 'b', 'c', 'd'].map((id) => makeDoc(id, `${id}.md`));
  const next = reorderTabById(docs, 'b', 'd', false);
  assert.deepEqual(
    next.map((d) => d.id),
    ['a', 'c', 'd', 'b']
  );
});

test('resolveKeyboardReorder resolves neighbors and nulls at edges', () => {
  const docs = ['a', 'b', 'c'].map((id) => makeDoc(id, `${id}.md`));
  assert.deepEqual(resolveKeyboardReorder(docs, 'b', 'left'), {
    targetId: 'a',
    placeBefore: true,
  });
  assert.deepEqual(resolveKeyboardReorder(docs, 'b', 'right'), {
    targetId: 'c',
    placeBefore: false,
  });
  assert.equal(resolveKeyboardReorder(docs, 'a', 'left'), null);
  assert.equal(resolveKeyboardReorder(docs, 'c', 'right'), null);
  assert.equal(resolveKeyboardReorder(docs, 'zz', 'left'), null);
});

test('getDropSide splits at the tab midpoint', () => {
  const rect = { left: 0, right: 100 };
  assert.equal(getDropSide(10, rect), 'before');
  assert.equal(getDropSide(90, rect), 'after');
  assert.equal(getDropSide(50, rect), 'after');
});

test('both locales expose the GitHub tooltip and the URL constant is https GitHub', () => {
  for (const locale of Object.keys(TRANSLATIONS) as Array<keyof typeof TRANSLATIONS>) {
    assert.ok(
      TRANSLATIONS[locale].openGithubTitle.length > 0,
      `${locale} must translate openGithubTitle`
    );
  }
  assert.match(VELA_GITHUB_URL, /^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/);
});

test('openProjectPage only opens the fixed GitHub URL', () => {
  let opened: string[] = [];
  const win = {
    open: (url: string) => {
      opened.push(url);
    },
  };
  openProjectPage('https://evil.example.com', win);
  assert.deepEqual(opened, []);

  openProjectPage(VELA_GITHUB_URL, win);
  assert.deepEqual(opened, [VELA_GITHUB_URL]);
});

test('openProjectPage falls back to window.open with noopener, missing open is harmless', () => {
  let calls: Array<{ url: string; target: string; features: string }> = [];
  const win = {
    open: (url: string, target: string, features: string) => {
      calls.push({ url, target, features });
    },
  };
  openProjectPage(VELA_GITHUB_URL, win);
  assert.deepEqual(calls, [
    { url: VELA_GITHUB_URL, target: '_blank', features: 'noopener,noreferrer' },
  ]);

  // No window.open at all (undefined bridge / blocked pop-ups): no throw.
  assert.doesNotThrow(() => openProjectPage(VELA_GITHUB_URL, {}));
});
