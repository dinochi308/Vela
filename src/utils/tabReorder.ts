// Pure logic for reordering document tabs by drag-and-drop or keyboard.
// Free of React/DOM so it can be unit-tested directly. Reordering is keyed
// by doc.id, so duplicate display names or identical file names never
// collide: only the exact document moves.

import type { MarkdownDocument } from '../types/document';

export interface TabReorderPlan {
  readonly targetId: string;
  readonly placeBefore: boolean;
}

/**
 * Moves `sourceId` to sit directly before or after `targetId`, preserving
 * the order of every other document. Returns the same array reference when
 * the move is a no-op (unknown ids, same id, or already in place).
 */
export function reorderTabById(
  documents: readonly MarkdownDocument[],
  sourceId: string,
  targetId: string,
  placeBefore: boolean
): MarkdownDocument[] {
  if (sourceId === targetId) return documents as MarkdownDocument[];
  const sourceIndex = documents.findIndex((doc) => doc.id === sourceId);
  const targetIndex = documents.findIndex((doc) => doc.id === targetId);
  if (sourceIndex === -1 || targetIndex === -1) return documents as MarkdownDocument[];

  const next = [...documents];
  const [moved] = next.splice(sourceIndex, 1);
  let insertAt = next.findIndex((doc) => doc.id === targetId);
  if (insertAt === -1) return documents as MarkdownDocument[];
  if (!placeBefore) insertAt += 1;

  next.splice(insertAt, 0, moved);
  // Cheap no-op check: nothing changed when the order is identical.
  for (let i = 0; i < next.length; i++) {
    if (next[i].id !== documents[i].id) return next;
  }
  return documents as MarkdownDocument[];
}

/**
 * Keyboard alternative to dragging: resolves the neighbor of `id` in the
 * given direction so the tab can move one slot left/right. Returns null at
 * the edges of the list or when the tab is unknown.
 */
export function resolveKeyboardReorder(
  documents: readonly MarkdownDocument[],
  id: string,
  direction: 'left' | 'right'
): TabReorderPlan | null {
  const index = documents.findIndex((doc) => doc.id === id);
  if (index === -1) return null;
  if (direction === 'left') {
    if (index === 0) return null;
    return { targetId: documents[index - 1].id, placeBefore: true };
  }
  if (index === documents.length - 1) return null;
  return { targetId: documents[index + 1].id, placeBefore: false };
}

/**
 * Drop-side decision shared by the drag indicator and the drop handler:
 * dropping in the left half of a tab inserts before it, the right half
 * inserts after it.
 */
export function getDropSide(clientX: number, rect: {
  readonly left: number;
  readonly right: number;
}): 'before' | 'after' {
  return clientX < (rect.left + rect.right) / 2 ? 'before' : 'after';
}
