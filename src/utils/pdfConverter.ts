import {
  convertPdfPagesToMarkdown,
  isBoldFontName,
  isItalicFontName,
  isMonospaceFontName,
  PdfConversionError,
  type PdfConversionResult,
  type PdfLinkAnnotation,
  type PdfPageData,
  type PdfTextSpan,
} from './pdfToMarkdownCore.ts';

export interface PdfConversionProgress {
  readonly currentPage: number;
  readonly totalPages: number;
}

export interface PdfConvertOptions {
  readonly onProgress?: (progress: PdfConversionProgress) => void;
  /** Override local CMap directory URL (defaults to `./cmaps/` in browser/Tauri). */
  readonly cMapUrl?: string;
  /** Override workerSrc (defaults to local bundled pdf.worker.min.mjs). */
  readonly workerSrc?: string;
}

interface RawTextItem {
  str?: string;
  transform?: number[];
  width?: number;
  height?: number;
  fontName?: string;
  hasEOL?: boolean;
}

interface RawTextStyle {
  fontFamily?: string;
}

interface RawAnnotation {
  subtype?: string;
  url?: string;
  unsafeUrl?: string;
  rect?: number[];
}

let workerInitialized = false;

async function loadPdfJs(options?: PdfConvertOptions) {
  const pdfjs = await import('pdfjs-dist');
  if (!workerInitialized || options?.workerSrc !== undefined) {
    if (options?.workerSrc !== undefined) {
      pdfjs.GlobalWorkerOptions.workerSrc = options.workerSrc;
    } else if (typeof window !== 'undefined') {
      const workerMod = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
      pdfjs.GlobalWorkerOptions.workerSrc = workerMod.default;
    }
    workerInitialized = true;
  }
  return pdfjs;
}

function defaultCMapUrl(): string | undefined {
  if (typeof window !== 'undefined' && window.location?.href) {
    try {
      return new URL('./cmaps/', window.location.href).href;
    } catch {
      return './cmaps/';
    }
  }
  return undefined;
}

export function classifyPdfJsError(err: unknown): PdfConversionError {
  if (err instanceof PdfConversionError) {
    return err;
  }
  const name =
    typeof err === 'object' && err !== null && 'name' in err
      ? String((err as { name?: unknown }).name)
      : '';
  const message =
    err instanceof Error ? err.message : typeof err === 'string' ? err : String(err);

  if (
    name === 'PasswordException' ||
    /password/i.test(message) ||
    /encrypted/i.test(message)
  ) {
    return new PdfConversionError('PASSWORD_REQUIRED', message);
  }

  if (
    name === 'InvalidPDFException' ||
    name === 'FormatError' ||
    name === 'MissingPDFException' ||
    name === 'UnexpectedResponseException' ||
    /invalid pdf/i.test(message) ||
    /corrupt/i.test(message) ||
    /bad xref/i.test(message) ||
    /startxref/i.test(message)
  ) {
    return new PdfConversionError('CORRUPTED_PDF', message);
  }

  return new PdfConversionError('UNKNOWN_ERROR', message);
}

/**
 * Extract structured page geometry and link annotations from raw PDF bytes
 * using pdfjs-dist (running PDF parsing in its local Web Worker).
 */
export async function extractPdfPagesFromBytes(
  data: Uint8Array,
  options?: PdfConvertOptions
): Promise<PdfPageData[]> {
  const pdfjs = await loadPdfJs(options);
  const cMapUrl = options?.cMapUrl ?? defaultCMapUrl();

  // Pass a copy so pdfjs transferring the ArrayBuffer to its worker never detaches caller's buffer.
  const bufferCopy = new Uint8Array(data.byteLength);
  bufferCopy.set(data);

  const loadingTask = pdfjs.getDocument({
    data: bufferCopy,
    ...(cMapUrl ? { cMapUrl, cMapPacked: true } : {}),
    useSystemFonts: true,
    disableFontFace: true,
  });

  let pdfDoc: Awaited<typeof loadingTask.promise> | null = null;
  try {
    pdfDoc = await loadingTask.promise;
    const totalPages = pdfDoc.numPages;
    const pages: PdfPageData[] = [];

    for (let pageNumber = 1; pageNumber <= totalPages; pageNumber += 1) {
      const page = await pdfDoc.getPage(pageNumber);
      const viewport = page.getViewport({ scale: 1.0 });
      const pageWidth = viewport.width;
      const pageHeight = viewport.height;

      const [textContent, rawAnnotations] = await Promise.all([
        page.getTextContent(),
        page.getAnnotations({ intent: 'display' }).catch(() => [] as RawAnnotation[]),
      ]);

      const styles = (textContent.styles ?? {}) as Record<string, RawTextStyle | undefined>;
      const spans: PdfTextSpan[] = [];

      for (const raw of textContent.items as RawTextItem[]) {
        if (typeof raw.str !== 'string' || raw.str.length === 0) continue;
        const t = raw.transform;
        if (!Array.isArray(t) || t.length < 6) continue;

        const fontSize = Math.hypot(t[0], t[1]) || Math.hypot(t[2], t[3]) || 12;
        const height = raw.height && raw.height > 0 ? raw.height : fontSize;
        const width = raw.width && raw.width > 0 ? raw.width : raw.str.length * fontSize * 0.5;

        // Convert PDF bottom-left origin to top-down coordinates via viewport transform
        const [vx, vy] = viewport.convertToViewportPoint(t[4], t[5]);
        const yTop = vy - height;

        const fontName = raw.fontName;
        const fontFamily = fontName ? styles[fontName]?.fontFamily : undefined;

        spans.push({
          str: raw.str,
          x: vx,
          y: yTop,
          width,
          height,
          fontSize,
          fontName,
          isBold: isBoldFontName(fontName) || isBoldFontName(fontFamily),
          isItalic: isItalicFontName(fontName) || isItalicFontName(fontFamily),
          isMonospace: isMonospaceFontName(fontName, fontFamily),
          hasEOL: raw.hasEOL,
        });
      }

      const links: PdfLinkAnnotation[] = [];
      for (const ann of rawAnnotations as RawAnnotation[]) {
        if (ann.subtype !== 'Link') continue;
        const url = ann.url || ann.unsafeUrl;
        if (!url || !Array.isArray(ann.rect) || ann.rect.length < 4) continue;
        const [rx1, ry1, rx2, ry2] = ann.rect;
        const [vx1, vy1] = viewport.convertToViewportPoint(rx1, ry1);
        const [vx2, vy2] = viewport.convertToViewportPoint(rx2, ry2);
        links.push({
          url,
          rect: [
            Math.min(vx1, vx2),
            Math.min(vy1, vy2),
            Math.max(vx1, vx2),
            Math.max(vy1, vy2),
          ],
        });
      }

      pages.push({
        pageNumber,
        width: pageWidth,
        height: pageHeight,
        spans,
        links,
      });

      page.cleanup();
      options?.onProgress?.({ currentPage: pageNumber, totalPages });

      // Yield briefly on large documents so UI stays responsive
      if (totalPages >= 10 && pageNumber % 3 === 0) {
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
      }
    }

    return pages;
  } catch (err) {
    throw classifyPdfJsError(err);
  } finally {
    await loadingTask.destroy().catch(() => {});
  }
}

/**
 * Full offline PDF-bytes -> Markdown conversion pipeline.
 */
export async function convertPdfBytesToMarkdown(
  data: Uint8Array,
  options?: PdfConvertOptions
): Promise<PdfConversionResult> {
  const pages = await extractPdfPagesFromBytes(data, options);
  return convertPdfPagesToMarkdown(pages);
}
