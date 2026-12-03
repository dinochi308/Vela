// Pure find/replace over plain text (no regex) for the Replace dialog.
// Case sensitivity is an explicit flag; an empty query never matches.

export interface ReplaceMatch {
  readonly start: number;
  readonly end: number;
}

export function countReplaceMatches(
  content: string,
  query: string,
  caseSensitive: boolean
): number {
  return findReplaceMatches(content, query, caseSensitive).length;
}

export function findReplaceMatches(
  content: string,
  query: string,
  caseSensitive: boolean
): ReplaceMatch[] {
  if (query.length === 0) return [];
  const haystack = caseSensitive ? content : content.toLowerCase();
  const needle = caseSensitive ? query : query.toLowerCase();
  if (needle.length === 0) return [];
  const matches: ReplaceMatch[] = [];
  let pos = haystack.indexOf(needle);
  while (pos !== -1) {
    matches.push({ start: pos, end: pos + needle.length });
    pos = haystack.indexOf(needle, pos + needle.length);
  }
  return matches;
}

/**
 * Replaces every occurrence in one pass (a single string rebuild, never a
 * loop of per-match edits) so the caller can apply it as one undoable
 * content update.
 */
export function replaceAllMatches(
  content: string,
  query: string,
  replacement: string,
  caseSensitive: boolean
): { readonly content: string; readonly count: number } {
  const matches = findReplaceMatches(content, query, caseSensitive);
  if (matches.length === 0) return { content, count: 0 };
  const parts: string[] = [];
  let cursor = 0;
  for (const match of matches) {
    parts.push(content.slice(cursor, match.start));
    parts.push(replacement);
    cursor = match.end;
  }
  parts.push(content.slice(cursor));
  return { content: parts.join(''), count: matches.length };
}

/**
 * Replaces the first match at or after `fromIndex`. Returns the new content,
 * the replaced range, and the index to continue searching from (the end of
 * the inserted replacement) so sequential "Replace" clicks walk forward.
 * Returns null when there is no further match.
 */
export function replaceNextMatch(
  content: string,
  query: string,
  replacement: string,
  caseSensitive: boolean,
  fromIndex: number
): {
  readonly content: string;
  readonly matchStart: number;
  readonly matchEnd: number;
  readonly nextFrom: number;
} | null {
  if (query.length === 0) return null;
  const haystack = caseSensitive ? content : content.toLowerCase();
  const needle = caseSensitive ? query : query.toLowerCase();
  const start = haystack.indexOf(needle, Math.max(0, fromIndex));
  // Wrap around to the beginning once.
  const wrapped = start === -1 ? haystack.indexOf(needle, 0) : start;
  if (wrapped === -1) return null;
  const end = wrapped + needle.length;
  return {
    content: content.slice(0, wrapped) + replacement + content.slice(end),
    matchStart: wrapped,
    matchEnd: wrapped + replacement.length,
    nextFrom: wrapped + replacement.length,
  };
}
