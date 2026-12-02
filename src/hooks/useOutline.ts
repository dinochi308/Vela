import { useMemo } from 'react';
import type { DocumentStats, OutlineHeading } from '../types/document';

export function slugifyHeading(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[`*_~]/g, '')
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

/**
 * Extracts the plain text of an inline-markdown heading snippet so the
 * outline matches what the renderer's extractNodeText sees. The rendering
 * pipeline (React nodes) is authoritative: images render no text, links
 * render their label, and HTML entities render decoded.
 */
export function extractPlainHeadingText(raw: string): string {
  return raw
    .replace(/!\[([^\]]*)\]\(([^)]*)\)/g, '')
    .replace(/\[([^\]]*)\]\(([^)]*)\)/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

export function useOutline(content: string): {
  headings: OutlineHeading[];
  stats: DocumentStats;
} {
  return useMemo(() => {
    const lines = content.split(/\r?\n/);
    const headings: OutlineHeading[] = [];
    const slugCounts = new Map<string, number>();

    let inFence = false;
    let tableCount = 0;
    let inTable = false;

    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      if (/^\s*```/.test(line)) {
        inFence = !inFence;
        inTable = false;
        continue;
      }
      if (inFence) continue;

      const headingMatch = /^(#{1,3})\s+(.+?)\s*#*$/.exec(line);
      if (headingMatch) {
        const level = headingMatch[1].length as 1 | 2 | 3;
        // Same text-extraction result the preview renderer produces, so
        // slugs (and therefore TOC anchor IDs) always line up.
        const cleanText = extractPlainHeadingText(headingMatch[2])
          .replace(/[`*_~]/g, '')
          .trim();
        const baseSlug = slugifyHeading(cleanText) || `section-${headings.length + 1}`;
        const seen = slugCounts.get(baseSlug) ?? 0;
        slugCounts.set(baseSlug, seen + 1);
        const id = seen === 0 ? baseSlug : `${baseSlug}-${seen}`;

        headings.push({ id, text: cleanText, level });
        inTable = false;
        continue;
      }

      // Detect GFM table separator row: | --- | :---: | ---: |
      if (
        !inTable &&
        i > 0 &&
        /\|/.test(lines[i - 1]) &&
        /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line)
      ) {
        tableCount += 1;
        inTable = true;
      } else if (inTable && !/\|/.test(line)) {
        inTable = false;
      }
    }

    // Count both CJK characters and space-delimited words
    const plainText = content
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/[#>*`|\-_[\]()]/g, ' ');
    const cjkChars = (plainText.match(/[\u4e00-\u9fff\u3400-\u4dbf]/g) ?? []).length;
    const latinWords = (plainText.replace(/[\u4e00-\u9fff\u3400-\u4dbf]/g, ' ').match(/\b\w+\b/g) ?? []).length;
    const wordCount = cjkChars + latinWords;
    const readingMinutes = Math.max(1, Math.ceil(wordCount / 260));

    return {
      headings,
      stats: {
        wordCount,
        readingMinutes,
        tableCount,
        headingCount: headings.length,
        lineCount: lines.length,
      },
    };
  }, [content]);
}
