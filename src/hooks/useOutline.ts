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
        const cleanText = headingMatch[2].replace(/[`*_~]/g, '').trim();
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
