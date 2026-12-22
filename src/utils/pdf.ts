import {jsPDF} from 'jspdf';
import type {PdfExportOptions, PdfQuality, ScanPage} from '@/src/types';
import {sanitizePdfFilename} from '@/src/utils/format';
import {PAPER_MM} from '@/src/utils/geometry';
import {blobToCanvas} from '@/src/utils/opencv';

const QUALITY_CONFIG: Record<PdfQuality, {maxEdge: number; jpegQuality: number}> = {
  high: {maxEdge: 2480, jpegQuality: 0.92},
  standard: {maxEdge: 1754, jpegQuality: 0.8},
  compact: {maxEdge: 1240, jpegQuality: 0.58},
};

function canvasToJpegDataUrl(canvas: HTMLCanvasElement, quality: number): string {
  return canvas.toDataURL('image/jpeg', quality);
}

function resizeIfNeeded(source: HTMLCanvasElement, maxEdge: number): HTMLCanvasElement {
  const longest = Math.max(source.width, source.height);
  if (longest <= maxEdge) {
    return source;
  }
  const scale = maxEdge / longest;
  const out = document.createElement('canvas');
  out.width = Math.max(1, Math.round(source.width * scale));
  out.height = Math.max(1, Math.round(source.height * scale));
  const ctx = out.getContext('2d');
  if (!ctx) {
    throw new Error('Canvasコンテキストの初期化に失敗しました。');
  }
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(source, 0, 0, out.width, out.height);
  return out;
}

export interface GeneratedPdf {
  blob: Blob;
  filename: string;
  byteSize: number;
  pageCount: number;
}

/**
 * Generate a single or multi-page PDF completely locally using jsPDF (MIT License).
 * Preserves aspect ratio strictly with zero stretching, cropping, or unintended margins.
 */
export async function generatePdf(
  pages: ScanPage[],
  options: PdfExportOptions,
  onProgress?: (current: number, total: number) => void,
  shouldCancel?: () => boolean,
): Promise<GeneratedPdf> {
  if (pages.length === 0) {
    throw new Error('出力するページがありません。');
  }

  const qualityCfg = QUALITY_CONFIG[options.quality];
  const margin = options.marginMm;
  let doc: jsPDF | null = null;

  for (let i = 0; i < pages.length; i++) {
    if (shouldCancel?.()) {
      throw new DOMException('PDF generation cancelled', 'AbortError');
    }
    onProgress?.(i + 1, pages.length);
    const page = pages[i];
    const sourceCanvas = await blobToCanvas(page.processedBlob);
    if (shouldCancel?.()) {
      sourceCanvas.width = 0;
      sourceCanvas.height = 0;
      throw new DOMException('PDF generation cancelled', 'AbortError');
    }
    const scaledCanvas = resizeIfNeeded(sourceCanvas, qualityCfg.maxEdge);

    try {
      const imgW = scaledCanvas.width;
      const imgH = scaledCanvas.height;
      const isLandscape = imgW > imgH;
      const orientation: 'portrait' | 'landscape' = isLandscape ? 'landscape' : 'portrait';

      let pageWmm: number;
      let pageHmm: number;

      if (options.paperSize === 'fit') {
        // Map image pixels at ~200 DPI (or base long edge 297mm) to mm
        const pxPerMm = Math.max(imgW, imgH) / 297;
        const contentWmm = imgW / pxPerMm;
        const contentHmm = imgH / pxPerMm;
        pageWmm = contentWmm + margin * 2;
        pageHmm = contentHmm + margin * 2;
      } else {
        const paper = PAPER_MM[options.paperSize];
        pageWmm = isLandscape ? paper.long : paper.short;
        pageHmm = isLandscape ? paper.short : paper.long;
      }

      if (!doc) {
        doc = new jsPDF({
          orientation,
          unit: 'mm',
          format: [pageWmm, pageHmm],
          compress: true,
        });
      } else {
        doc.addPage([pageWmm, pageHmm], orientation);
      }

      const availW = Math.max(1, pageWmm - margin * 2);
      const availH = Math.max(1, pageHmm - margin * 2);
      const imgRatio = imgW / imgH;
      const boxRatio = availW / availH;

      let drawW: number;
      let drawH: number;
      if (imgRatio > boxRatio) {
        drawW = availW;
        drawH = availW / imgRatio;
      } else {
        drawH = availH;
        drawW = availH * imgRatio;
      }

      const offsetX = margin + (availW - drawW) / 2;
      const offsetY = margin + (availH - drawH) / 2;

      const dataUrl = canvasToJpegDataUrl(scaledCanvas, qualityCfg.jpegQuality);
      doc.addImage(dataUrl, 'JPEG', offsetX, offsetY, drawW, drawH, undefined, 'FAST');
    } finally {
      // Release intermediate canvases promptly
      if (scaledCanvas !== sourceCanvas) {
        scaledCanvas.width = 0;
        scaledCanvas.height = 0;
      }
      sourceCanvas.width = 0;
      sourceCanvas.height = 0;
    }
  }

  if (!doc) {
    throw new Error('PDFの生成に失敗しました。');
  }

  const filename = sanitizePdfFilename(options.filename);
  const blob = doc.output('blob');
  doc = null;
  return {
    blob,
    filename,
    byteSize: blob.size,
    pageCount: pages.length,
  };
}

export function downloadPdfBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = sanitizePdfFilename(filename);
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  // Revoke slightly later so browsers finish reading the blob
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function createPdfFile(blob: Blob, filename: string): File {
  const safeName = sanitizePdfFilename(filename);
  return new File([blob], safeName, {type: 'application/pdf'});
}

export function canSharePdfFile(file: File): boolean {
  if (
    typeof navigator === 'undefined' ||
    typeof navigator.share !== 'function' ||
    typeof navigator.canShare !== 'function'
  ) {
    return false;
  }
  try {
    return navigator.canShare({files: [file]});
  } catch {
    return false;
  }
}

export function isIOSLike(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/iPad|iPhone|iPod/.test(ua)) return true;
  // iPadOS 13+ desktop UA
  return navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
}

export type SharePdfResult =
  | {status: 'shared'}
  | {status: 'cancelled'}
  | {status: 'unsupported'; error?: unknown}
  | {status: 'failed'; error?: unknown};

/**
 * Invoke navigator.share() synchronously inside the caller's user gesture frame
 * so Safari / iOS user activation does not expire before the share sheet opens.
 */
export function sharePdfFile(file: File): Promise<SharePdfResult> {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
    return Promise.resolve({status: 'unsupported'});
  }
  let sharePromise: Promise<void>;
  try {
    sharePromise = navigator.share({
      title: file.name,
      files: [file],
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return Promise.resolve({status: 'cancelled'});
    }
    if (err instanceof DOMException && err.name === 'NotSupportedError') {
      return Promise.resolve({status: 'unsupported', error: err});
    }
    return Promise.resolve({status: 'failed', error: err});
  }

  return sharePromise.then(
    () => ({status: 'shared'} as const),
    (err: unknown) => {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return {status: 'cancelled'} as const;
      }
      if (err instanceof DOMException && err.name === 'NotSupportedError') {
        return {status: 'unsupported', error: err} as const;
      }
      return {status: 'failed', error: err} as const;
    },
  );
}
