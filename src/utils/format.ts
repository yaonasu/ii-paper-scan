import type {AspectPreset, EnhanceMode, PdfMarginMm, PdfPaperSize, PdfQuality} from '@/src/types';

export function buildDefaultPdfFilename(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const y = date.getFullYear();
  const m = pad(date.getMonth() + 1);
  const d = pad(date.getDate());
  const hh = pad(date.getHours());
  const mm = pad(date.getMinutes());
  const ss = pad(date.getSeconds());
  return `scan_${y}${m}${d}_${hh}${mm}${ss}.pdf`;
}

export function sanitizePdfFilename(raw: string): string {
  const trimmed = raw.trim().replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_');
  const base = trimmed.length > 0 ? trimmed : buildDefaultPdfFilename();
  return base.toLowerCase().endsWith('.pdf') ? base : `${base}.pdf`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const ASPECT_LABELS: Record<AspectPreset, string> = {
  auto: '自動推定',
  a4: 'A4',
  a5: 'A5',
  b4: 'B4',
  b5: 'B5',
};

export const ENHANCE_MODE_LABELS: Record<EnhanceMode, string> = {
  original: 'オリジナル',
  color: 'カラー強調',
  grayscale: 'グレースケール',
  bw: '白黒（二値化）',
};

export const PDF_PAPER_LABELS: Record<PdfPaperSize, string> = {
  fit: '画像に合わせる',
  a4: 'A4',
  a5: 'A5',
  b4: 'B4（JIS）',
  b5: 'B5（JIS）',
};

export const PDF_MARGIN_LABELS: Record<PdfMarginMm, string> = {
  0: 'なし',
  5: '5mm',
  10: '10mm',
};

export const PDF_QUALITY_LABELS: Record<PdfQuality, {label: string; desc: string}> = {
  high: {label: '高画質', desc: '印刷向け・細かい文字を鮮明に保持'},
  standard: {label: '標準', desc: '画質とファイル容量のバランス'},
  compact: {label: 'サイズ優先', desc: '共有・保存しやすい軽量サイズ'},
};

export function createPageId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `p_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}
