import test from 'node:test';
import assert from 'node:assert/strict';

import {
  countReplaceMatches,
  countReplaceMatchesInDocument,
  documentBodyOffset,
  findReplaceMatches,
  replaceAllInDocument,
  replaceAllMatches,
  replaceNextInDocument,
  replaceNextMatch,
} from '../src/utils/replaceText.ts';
import {
  buildBreadcrumb,
  collapseBreadcrumbMiddle,
  normalizeDisplayPath,
} from '../src/utils/pathBreadcrumb.ts';
import {
  acquireWhatsNewLock,
  compareVersions,
  fetchReleaseNotes,
  markWhatsNewShown,
  readSeenWhatsNewVersion,
  shouldShowWhatsNew,
  WHATS_NEW_SEEN_KEY,
} from '../src/utils/whatsNew.ts';
import { classifyCheckFailure, pickUpdateInfo } from '../src/utils/updateCheck.ts';
import {
  isAllowedExternalUrl,
  VELA_GITHUB_RELEASES_URL,
  VELA_GITHUB_URL,
} from '../src/utils/externalUrl.ts';
import { getBuiltInChangelog, BUILT_IN_CHANGELOG } from '../src/data/changelog.ts';

function makeStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
    _map: map,
  };
}

test('replaceText: counting, plain-text matching and case toggle', () => {
  const text = 'aA ba A b';
  assert.equal(countReplaceMatches(text, 'a', true), 2);
  assert.equal(countReplaceMatches(text, 'a', false), 4);
  assert.equal(countReplaceMatches(text, '', true), 0);
  assert.deepEqual(findReplaceMatches('aaa', 'aa', true), [{ start: 0, end: 2 }]);
  assert.deepEqual(findReplaceMatches('abab', 'ab', true), [
    { start: 0, end: 2 },
    { start: 2, end: 4 },
  ]);
});

test('replaceText: replaceAll is one pass and reports the count', () => {
  const result = replaceAllMatches('one two one two one', 'two', '2', true);
  assert.equal(result.count, 2);
  assert.equal(result.content, 'one 2 one 2 one');
  assert.equal(replaceAllMatches('abc', 'z', 'x', true).count, 0);
});

test('replaceText: replaceNext walks forward and wraps', () => {
  let content = 'aXaX';
  const first = replaceNextMatch(content, 'X', 'Y', true, 0)!;
  assert.equal(first.content, 'aYaX');
  assert.equal(first.nextFrom, 2);
  const second = replaceNextMatch(first.content, 'X', 'Y', true, first.nextFrom)!;
  assert.equal(second.content, 'aYaY');
  const wrapped = replaceNextMatch('aYaY', 'Y', 'Z', true, 4)!;
  assert.equal(wrapped.matchStart, 1);
  assert.equal(replaceNextMatch('abc', 'q', 'Z', true, 0), null);
  void content;
});

const FRONTMATTER_DOC = [
  '---',
  'name: draft',
  'title: notes',
  '---',
  '',
  'the name field appears here',
  'and Name again',
].join('\r\n');

test('replaceText: documentBodyOffset finds the body after frontmatter', () => {
  assert.equal(documentBodyOffset('no frontmatter'), 0);
  const offset = documentBodyOffset(FRONTMATTER_DOC);
  const body = FRONTMATTER_DOC.slice(offset);
  // body starts right after the closing '---' (with the blank separator line)
  assert.ok(body.includes('the name field appears here'));
  assert.ok(!body.includes('name: draft'));
});

test('replaceText: replaceAllInDocument skips frontmatter, byte-for-byte', () => {
  const result = replaceAllInDocument(FRONTMATTER_DOC, 'name', 'label', true);
  // frontmatter block untouched (including CRLF endings)
  assert.ok(result.content.startsWith('---\r\nname: draft\r\ntitle: notes\r\n---\r\n'));
  // body occurrence replaced; 'Name' untouched under case-sensitive matching
  assert.ok(result.content.includes('the label field appears here'));
  assert.ok(result.content.includes('and Name again'));
  assert.equal(result.count, 1);
  // one-shot: frontmatter region identical to the original bytes
  assert.equal(
    result.content.slice(0, documentBodyOffset(FRONTMATTER_DOC)),
    FRONTMATTER_DOC.slice(0, documentBodyOffset(FRONTMATTER_DOC))
  );
});

test('replaceText: replaceAllInDocument with no frontmatter behaves like plain replaceAll', () => {
  const result = replaceAllInDocument('one two one', 'one', '1', true);
  assert.deepEqual(result, { content: '1 two 1', count: 2 });
});

test('replaceText: document replace keeps case toggle semantics', () => {
  const result = replaceAllInDocument(FRONTMATTER_DOC, 'name', 'label', false);
  // case-insensitive matches both body occurrences; frontmatter still untouched
  assert.ok(result.content.startsWith('---\r\nname: draft\r\ntitle: notes\r\n---\r\n'));
  assert.equal(result.count, 2);
  assert.ok(result.content.includes('and label again'));
});

test('replaceText: replaceNextInDocument never wraps into frontmatter', () => {
  // The only case-sensitive 'name' in the body is on the first body line;
  // 'name:' keys in frontmatter must never be touched.
  const first = replaceNextInDocument(FRONTMATTER_DOC, 'name', 'label', true, 0);
  assert.ok(first);
  assert.ok(first.matchStart > documentBodyOffset(FRONTMATTER_DOC));
  assert.ok(first.content.includes('the label field'));
  // Exhausting the body reports no more matches instead of touching frontmatter.
  let current = FRONTMATTER_DOC;
  let guard = 0;
  let seen = 0;
  while (guard < 10) {
    const step = replaceNextInDocument(current, 'name', 'label', true, 0);
    if (!step) break;
    current = step.content;
    seen += 1;
    guard += 1;
  }
  assert.equal(seen, 1);
  assert.ok(current.startsWith('---\r\nname: draft\r\ntitle: notes\r\n---\r\n'));
});

test('replaceText: document-level match count excludes frontmatter', () => {
  assert.equal(countReplaceMatchesInDocument(FRONTMATTER_DOC, 'name', true), 1);
  assert.equal(countReplaceMatchesInDocument(FRONTMATTER_DOC, 'name', false), 2);
  assert.equal(countReplaceMatches('---\r\nname: x\r\n---\r\nbody name', 'name', true), 2);
});

test('pathBreadcrumb: windows, UNC, posix and name-only paths', () => {
  const win = buildBreadcrumb('C:\\Users\\me\\docs\\notes.md', 'notes.md');
  assert.deepEqual(win.segments, ['C:', 'Users', 'me', 'docs', 'notes.md']);
  assert.equal(win.full, 'C:\\Users\\me\\docs\\notes.md');

  const unc = buildBreadcrumb('\\\\?\\UNC\\server\\share\\a.md', 'a.md');
  assert.equal(unc.full, '\\\\server\\share\\a.md');

  const posix = buildBreadcrumb('/home/me/notes.md', 'notes.md');
  assert.deepEqual(posix.segments, ['home', 'me', 'notes.md']);

  const nameOnly = buildBreadcrumb(undefined, 'untitled-1.md');
  assert.deepEqual(nameOnly.segments, ['untitled-1.md']);
  assert.equal(nameOnly.full, 'untitled-1.md');
});

test('pathBreadcrumb: middle collapse keeps head and tail', () => {
  const collapsed = collapseBreadcrumbMiddle(['C:', 'a', 'b', 'c', 'd', 'e', 'file.md'], 5);
  assert.equal(collapsed.collapsed, true);
  assert.deepEqual(collapsed.segments, ['C:', 'a', '…', 'e', 'file.md']);
  assert.equal(collapseBreadcrumbMiddle(['a', 'b', 'c'], 5).collapsed, false);
});

test('normalizeDisplayPath strips extended-length prefixes', () => {
  assert.equal(normalizeDisplayPath('\\\\?\\C:\\x\\y.md'), 'C:\\x\\y.md');
  assert.equal(normalizeDisplayPath('\\\\?\\UNC\\s\\share\\a.md'), '\\\\s\\share\\a.md');
  assert.equal(normalizeDisplayPath('/plain/path.md'), '/plain/path.md');
});

test('whatsNew: version compare and first-run gating', () => {
  assert.equal(compareVersions('2.0.0', '2.0.0'), 0);
  assert.ok(compareVersions('2.1.0', '2.0.9') > 0);
  assert.ok(compareVersions('2.0.0', '1.9.9') > 0);
  assert.ok(compareVersions('2.0.0-beta', '2.0.0') < 0);

  assert.equal(shouldShowWhatsNew(null, '2.0.0'), true);
  assert.equal(shouldShowWhatsNew('2.0.0', '2.0.0'), false);
  assert.equal(shouldShowWhatsNew('1.9.0', '2.0.0'), true);
  assert.equal(shouldShowWhatsNew('3.0.0', '2.0.0'), false);
});

test('whatsNew: mark shown persists version and clears lock', () => {
  const storage = makeStorage();
  assert.equal(readSeenWhatsNewVersion(storage), null);
  markWhatsNewShown(storage, '2.0.0');
  assert.equal(readSeenWhatsNewVersion(storage), '2.0.0');
  assert.equal(storage._map.has('vela.whats-new.lock'), false);
});

test('whatsNew: lock makes a second window skip within the TTL', () => {
  const storage = makeStorage();
  assert.equal(acquireWhatsNewLock(storage, '2.0.0', 1000), true);
  assert.equal(acquireWhatsNewLock(storage, '2.0.0', 3000), false); // other window holds it
  assert.equal(acquireWhatsNewLock(storage, '2.0.0', 7000), true); // TTL expired
  assert.equal(acquireWhatsNewLock(storage, '2.1.0', 8000), true); // different version
});

test('whatsNew: fetchReleaseNotes falls back to null on failure payloads', async () => {
  const ok = await fetchReleaseNotes('https://api.example.invalid', (async () => ({
    ok: true,
    json: async () => ({ tag_name: 'v2.1.0', body: '- faster\n- smaller' }),
  })) as unknown as typeof fetch);
  assert.deepEqual(ok, { version: '2.1.0', notes: '- faster\n- smaller' });

  const notOk = await fetchReleaseNotes('https://api.example.invalid', (async () => ({
    ok: false,
  })) as unknown as typeof fetch);
  assert.equal(notOk, null);

  const bad = await fetchReleaseNotes('https://api.example.invalid', (async () => ({
    ok: true,
    json: async () => ({ tag_name: 'v2.1.0' }),
  })) as unknown as typeof fetch);
  assert.equal(bad, null);
});

test('updateCheck: offline/error classification and update info extraction', () => {
  assert.equal(classifyCheckFailure(new Error('boom'), false), 'offline');
  assert.equal(classifyCheckFailure(new Error('boom'), true), 'error');
  assert.equal(classifyCheckFailure(new Error('network socket closed'), true), 'offline');
  assert.equal(classifyCheckFailure('404 not found', true), 'error');

  assert.deepEqual(pickUpdateInfo({ version: '2.1.0', body: 'notes' }), {
    version: '2.1.0',
    notes: 'notes',
  });
  assert.deepEqual(pickUpdateInfo({ version: '2.1.0' }), { version: '2.1.0', notes: '' });
  assert.equal(pickUpdateInfo(null), null);
  assert.equal(pickUpdateInfo({ version: 42 }), null);
});

test('externalUrl whitelist covers project and releases pages only', () => {
  assert.equal(isAllowedExternalUrl(VELA_GITHUB_URL), true);
  assert.equal(isAllowedExternalUrl(VELA_GITHUB_RELEASES_URL), true);
  assert.equal(isAllowedExternalUrl('https://evil.example.com'), false);
  assert.equal(VELA_GITHUB_RELEASES_URL.startsWith('https://github.com/'), true);
});

test('built-in changelog covers the current 2.0.0 entry', () => {
  assert.ok(getBuiltInChangelog('2.0.0'));
  assert.equal(getBuiltInChangelog('9.9.9'), null);
  assert.ok(Object.keys(BUILT_IN_CHANGELOG).includes('2.0.0'));
  void WHATS_NEW_SEEN_KEY;
});
