import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isExternalHttpLink } from '../src/desktop/externalLinks.ts';

const origin = 'http://tauri.localhost';

test('in-app anchors are not external', () => {
  // In-document heading anchors and same-origin links stay in the webview.
  assert.equal(isExternalHttpLink('#toc-intro', origin), false);
  assert.equal(isExternalHttpLink(null, origin), false);
  assert.equal(isExternalHttpLink(undefined, origin), false);
  assert.equal(isExternalHttpLink('http://tauri.localhost/doc.md', origin), false);
  assert.equal(isExternalHttpLink('/relative.md', origin), false);
  assert.equal(isExternalHttpLink('doc.md', origin), false);
});

test('http(s) links to other origins are external', () => {
  assert.equal(isExternalHttpLink('https://example.com/guide', origin), true);
  assert.equal(isExternalHttpLink('http://example.com/', origin), true);
  // Different port counts as a different origin.
  assert.equal(isExternalHttpLink('http://tauri.localhost:8080/x', origin), true);
});

test('non-http schemes are never treated as external links', () => {
  assert.equal(isExternalHttpLink('javascript:alert(1)', origin), false);
  assert.equal(isExternalHttpLink('mailto:a@b.c', origin), false);
  assert.equal(isExternalHttpLink('file:///C:/x.md', origin), false);
  assert.equal(isExternalHttpLink('data:text/plain,x', origin), false);
});

test('malformed hrefs are rejected, not resolved to the app origin', () => {
  assert.equal(isExternalHttpLink('http://', origin), false);
  assert.equal(isExternalHttpLink(':::', origin), false);
});
