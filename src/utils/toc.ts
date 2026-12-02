// Pure logic for the left TOC sidebar: heading nesting and active-section
// resolution. Free of React/DOM so it can be unit-tested directly.

import type { OutlineHeading } from '../types/document';

export interface TocNode {
  readonly heading: OutlineHeading;
  readonly children: TocNode[];
}

/**
 * Nests a flat h1-h3 list into a tree. A heading at level N is appended to the
 * nearest previous heading with a smaller level; h3s may nest under h1 or h2.
 * Malformed levels (never possible from the parser) are tolerated via clamping.
 */
export function buildTocTree(headings: readonly OutlineHeading[]): TocNode[] {
  const root: TocNode[] = [];
  // stack[0] holds level-1 nodes, stack[1] level-2, stack[2] level-3
  const stack: TocNode[] = [];

  for (const heading of headings) {
    const node: TocNode = { heading, children: [] };
    const level = Math.min(Math.max(heading.level, 1), 3);

    // Pop until the top of the stack is a strictly smaller level (or empty).
    while (stack.length > 0) {
      const topLevel = stack[stack.length - 1].heading.level;
      if (topLevel < level) break;
      stack.pop();
    }

    if (stack.length === 0) {
      root.push(node);
    } else {
      stack[stack.length - 1].children.push(node);
    }
    stack.push(node);
  }

  return root;
}

/**
 * Resolves which heading should be highlighted for a scroll position.
 * `offsets` are absolute tops of each heading within the scroll container,
 * in document order. The active heading is the last one whose top is at or
 * above scrollTop + threshold; if all are below, the first heading wins.
 */
export function pickActiveHeading(
  offsets: readonly { id: string; top: number }[],
  scrollTop: number,
  threshold = 80
): string | null {
  if (offsets.length === 0) return null;
  let active = offsets[0].id;
  for (const offset of offsets) {
    if (offset.top <= scrollTop + threshold) {
      active = offset.id;
    } else {
      break;
    }
  }
  return active;
}
