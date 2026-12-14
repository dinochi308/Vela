import { sanitizeFileName } from './sanitizeFileName.ts';

export function isPdfFileName(fileName: string): boolean {
  return fileName.trim().toLowerCase().endsWith('.pdf');
}

/**
 * Derive a clean `.md` filename from a `.pdf` filename.
 * Example: `Quarterly Report.PDF` -> `Quarterly Report.md`.
 */
export function pdfToMarkdownFileName(pdfFileName: string): string {
  const trimmed = pdfFileName.trim();
  const base = trimmed.toLowerCase().endsWith('.pdf')
    ? trimmed.slice(0, -4)
    : trimmed;
  const stem = base.trim() || 'document';
  return sanitizeFileName(`${stem}.md`);
}

/**
 * Resolve a non-colliding `.md` filename in a collection of existing names
 * using `name.md`, `name (1).md`, `name (2).md`, ...
 */
export function resolveUniqueMarkdownName(
  pdfFileName: string,
  existingNames: Iterable<string>,
  caseInsensitive: boolean = true
): string {
  const baseName = pdfToMarkdownFileName(pdfFileName);
  const stem = baseName.slice(0, -3); // strip `.md`
  const normalize = (s: string) => (caseInsensitive ? s.toLowerCase() : s);
  const existingSet = new Set<string>();
  for (const name of existingNames) {
    existingSet.add(normalize(name));
  }

  if (!existingSet.has(normalize(baseName))) {
    return baseName;
  }

  for (let i = 1; i < 10_000; i += 1) {
    const candidate = `${stem} (${i}).md`;
    if (!existingSet.has(normalize(candidate))) {
      return candidate;
    }
  }

  return `${stem} (${Date.now()}).md`;
}

/**
 * Resolve a non-colliding `.md` file path in the same directory as `pdfPath`
 * using `name.md`, `name (1).md`, `name (2).md`, ...
 */
export function resolveUniqueMarkdownPath(
  pdfPath: string,
  exists: (candidatePath: string) => boolean
): string {
  const sep = pdfPath.includes('\\') ? '\\' : '/';
  const lastSep = Math.max(pdfPath.lastIndexOf('/'), pdfPath.lastIndexOf('\\'));
  const dir = lastSep >= 0 ? pdfPath.slice(0, lastSep) : '';
  const fileName = lastSep >= 0 ? pdfPath.slice(lastSep + 1) : pdfPath;
  const baseMd = pdfToMarkdownFileName(fileName);
  const stem = baseMd.slice(0, -3);

  const joinDir = (name: string) => (dir ? `${dir}${sep}${name}` : name);

  const first = joinDir(baseMd);
  if (!exists(first)) {
    return first;
  }

  for (let i = 1; i < 10_000; i += 1) {
    const candidate = joinDir(`${stem} (${i}).md`);
    if (!exists(candidate)) {
      return candidate;
    }
  }

  return joinDir(`${stem} (${Date.now()}).md`);
}
