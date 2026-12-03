// Pure find/replace over plain text (no regex) for the Replace dialog.
// Case sensitivity is an explicit flag; an empty query never matches.
// Document-level variants skip the YAML frontmatter block so metadata keys
// are never rewritten by accident.

import { splitFrontmatter, splitLinesPreservingEol } from './previewEdit.ts';

export interface ReplaceMatch {
  readonly start: number;
  readonly end: number;
}

/**
 * Byte offset where the document body starts (after YAML frontmatter).
 * Returns 0 for documents without frontmatter.
 */
export function documentBodyOffset(content: string): number {
  const split = splitFrontmatter(content);
  if (!split.frontmatterRange) return 0;
  const lines = splitLinesPreservingEol(content);
  let offset = 0;
  for (let i = 0; i < split.bodyLineOffset; i++) {
    offset += lines[i].text.length + lines[i].eol.length;
  }
  return offset;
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

/** Counts matches in the document body only (frontmatter excluded). */
export function countReplaceMatchesInDocument(
  content: string,
  query: string,
  caseSensitive: boolean
): number {
  return countReplaceMatches(content.slice(documentBodyOffset(content)), query, caseSensitive);
}

/**
 * Replaces every body occurrence in one pass, leaving the frontmatter block
 * byte-for-byte untouched. A single rebuild, so it stays one undoable
 * content update for the caller.
 */
export function replaceAllInDocument(
  content: string,
  query: string,
  replacement: string,
  caseSensitive: boolean
): { readonly content: string; readonly count: number } {
  const offset = documentBodyOffset(content);
  const result = replaceAllMatches(content.slice(offset), query, replacement, caseSensitive);
  if (result.count === 0) return { content, count: 0 };
  return { content: content.slice(0, offset) + result.content, count: result.count };
}

/**
 * Replaces the first body match at or after `fromIndex`, skipping the
 * frontmatter block entirely — wrap-around can never match inside it.
 * Indices in the result are absolute within the full document.
 */
export function replaceNextInDocument(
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
  const offset = documentBodyOffset(content);
  const localFrom = Math.max(fromIndex, offset) - offset;
  const result = replaceNextMatch(
    content.slice(offset),
    query,
    replacement,
    caseSensitive,
    localFrom
  );
  if (!result) return null;
  return {
    content: content.slice(0, offset) + result.content,
    matchStart: result.matchStart + offset,
    matchEnd: result.matchEnd + offset,
    nextFrom: result.nextFrom + offset,
  };
}
