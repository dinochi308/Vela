import test from 'node:test';
import assert from 'node:assert/strict';

import { buildTocTree, pickActiveHeading } from '../src/utils/toc.ts';
import { extractPlainHeadingText, slugifyHeading } from '../src/hooks/useOutline.ts';
import type { OutlineHeading } from '../src/types/document.ts';

function h(id: string, level: 1 | 2 | 3): OutlineHeading {
  return { id, text: id, level };
}

test('buildTocTree nests h2 under h1 and h3 under h2', () => {
  const tree = buildTocTree([
    h('intro', 1),
    h('setup', 2),
    h('env', 3),
    h('deps', 3),
    h('usage', 2),
  ]);
  assert.equal(tree.length, 1);
  assert.equal(tree[0].heading.id, 'intro');
  assert.deepEqual(
    tree[0].children.map((c) => c.heading.id),
    ['setup', 'usage']
  );
  assert.deepEqual(
    tree[0].children[0].children.map((c) => c.heading.id),
    ['env', 'deps']
  );
  assert.equal(tree[0].children[1].children.length, 0);
});

test('buildTocTree supports multiple top-level h1 sections', () => {
  const tree = buildTocTree([h('a', 1), h('b', 1)]);
  assert.deepEqual(
    tree.map((n) => n.heading.id),
    ['a', 'b']
  );
});

test('buildTocTree closes nested sections when a higher level returns', () => {
  const tree = buildTocTree([h('a', 1), h('a1', 2), h('a1x', 3), h('b', 1), h('b1', 2)]);
  assert.equal(tree.length, 2);
  assert.equal(tree[0].children[0].children.length, 1);
  assert.equal(tree[1].children.length, 1);
  assert.equal(tree[1].children[0].heading.id, 'b1');
});

test('buildTocTree handles documents starting at h2 or with h3 under h1', () => {
  const fromH2 = buildTocTree([h('x', 2), h('y', 3)]);
  assert.equal(fromH2.length, 1);
  assert.equal(fromH2[0].children.length, 1);

  const h3UnderH1 = buildTocTree([h('p', 1), h('q', 3)]);
  assert.equal(h3UnderH1.length, 1);
  assert.equal(h3UnderH1[0].children[0].heading.id, 'q');
});

test('buildTocTree returns empty tree for empty input', () => {
  assert.deepEqual(buildTocTree([]), []);
});

test('pickActiveHeading picks the last heading above the scroll threshold', () => {
  const offsets = [
    { id: 'a', top: 0 },
    { id: 'b', top: 500 },
    { id: 'c', top: 1200 },
  ];
  assert.equal(pickActiveHeading(offsets, 0), 'a');
  assert.equal(pickActiveHeading(offsets, 520), 'b'); // within threshold past 500
  assert.equal(pickActiveHeading(offsets, 1150), 'c');
  assert.equal(pickActiveHeading(offsets, 9999), 'c');
});

test('pickActiveHeading uses the threshold window before a heading is reached', () => {
  const offsets = [
    { id: 'a', top: 0 },
    { id: 'b', top: 600 },
  ];
  // scrollTop + threshold(80) reaching heading b's top (600) activates it
  assert.equal(pickActiveHeading(offsets, 520), 'b');
  assert.equal(pickActiveHeading(offsets, 519), 'a');
});

test('pickActiveHeading handles empty offsets and custom thresholds', () => {
  assert.equal(pickActiveHeading([], 100), null);
  const offsets = [
    { id: 'a', top: 10 },
    { id: 'b', top: 200 },
  ];
  // scrollTop 50 + threshold 200 = 250 reaches b's top (200); threshold 100 does not
  assert.equal(pickActiveHeading(offsets, 50, 200), 'b');
  assert.equal(pickActiveHeading(offsets, 50, 100), 'a');
});

// The renderer pipeline (extractNodeText over React nodes) is the authority:
// images render no text, links render their label, entities render decoded.
test('outline heading extraction matches renderer output for inline links', () => {
  assert.equal(extractPlainHeadingText('[Setup](https://example.com)'), 'Setup');
  // A heading with an inline link must produce the same slug as the renderer
  const rawHeading = '[Setup](https://example.com)';
  const outlineSlug = slugifyHeading(extractPlainHeadingText(rawHeading).replace(/[`*_~]/g, ''));
  const rendererSlug = slugifyHeading('Setup');
  assert.equal(outlineSlug, rendererSlug);
});

test('outline heading extraction matches renderer output for images and entities', () => {
  assert.equal(extractPlainHeadingText('![alt](img.png)'), '');
  assert.equal(extractPlainHeadingText('Logo ![alt](img.png) end'), 'Logo  end');
  assert.equal(extractPlainHeadingText('A &amp; B'), 'A & B');

  // An image-only heading falls back to section-N in both pipelines
  const outlineSlug = slugifyHeading(extractPlainHeadingText('![x](y.png)').replace(/[`*_~]/g, ''));
  assert.equal(outlineSlug, '');
});

test('outline heading extraction keeps link labels with formatting', () => {
  const raw = '[**Bold** link](x)';
  const outlineText = extractPlainHeadingText(raw).replace(/[`*_~]/g, '');
  assert.equal(outlineText, 'Bold link');
});
