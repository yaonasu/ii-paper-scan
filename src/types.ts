export type Screen = 'home' | 'camera' | 'crop' | 'enhance' | 'pages' | 'export' | 'settings';

export interface Point {
  x: number;
  y: number;
}

/** Ordered clockwise: [topLeft, topRight, bottomRight, bottomLeft] */
export type Quad = [Point, Point, Point, Point];

export type AspectPreset = 'auto' | 'a4' | 'a5' | 'b4' | 'b5';
export type OrientationMode = 'auto' | 'portrait' | 'landscape';
export type EnhanceMode = 'original' | 'color' | 'grayscale' | 'bw';

export interface EnhanceSettings {
  mode: EnhanceMode;
  brightness: number; // -50 to +50
  contrast: number; // -50 to +50
  rotation: 0 | 90 | 180 | 270;
}

export type PdfPaperSize = 'fit' | 'a4' | 'a5' | 'b4' | 'b5';
export type PdfMarginMm = 0 | 5 | 10;
export type PdfQuality = 'high' | 'standard' | 'compact';

export interface PdfExportOptions {
  filename: string;
  paperSize: PdfPaperSize;
  marginMm: PdfMarginMm;
  quality: PdfQuality;
}

export interface ScanPage {
  id: string;
  /** Immutable original photo/frame data (JPEG blob) for returning to crop screen */
  originalBlob: Blob;
  originalWidth: number;
  originalHeight: number;
  quad: Quad;
  detectedQuad: Quad | null;
  aspectPreset: AspectPreset;
  orientation: OrientationMode;
  /** Immutable perspective-warped image (before filter/rotation adjustments) */
  warpedBlob: Blob;
  warpedWidth: number;
  warpedHeight: number;
  /** Active non-destructive enhancement settings */
  enhance: EnhanceSettings;
  /** Current rendered processed output blob (for preview/PDF) */
  processedBlob: Blob;
  processedWidth: number;
  processedHeight: number;
  /** Downscaled thumbnail data URL for fast list display */
  thumbnailUrl: string;
  createdAt: number;
}

export interface ActiveDraft {
  /** Editing an existing page ID, or null when creating a new page */
  editingPageId: string | null;
  /** High-res original image canvas */
  originalCanvas: HTMLCanvasElement;
  originalWidth: number;
  originalHeight: number;
  /** Initially auto-detected quad (null if detection failed) */
  detectedQuad: Quad | null;
  /** Current user-adjusted quad in originalCanvas pixel coords */
  quad: Quad;
  aspectPreset: AspectPreset;
  orientation: OrientationMode;
  /** Immutable perspective-warped canvas (null until crop is confirmed) */
  warpedCanvas: HTMLCanvasElement | null;
  enhance: EnhanceSettings;
  sourceKind: 'camera' | 'file';
}

export interface QuadValidationResult {
  valid: boolean;
  reason?: string;
}

export interface OpenCVStatus {
  state: 'idle' | 'loading' | 'ready' | 'error';
  error?: string;
}

export const DEFAULT_ENHANCE: EnhanceSettings = {
  mode: 'color',
  brightness: 0,
  contrast: 0,
  rotation: 0,
};
