import type {EnhanceSettings, Point, Quad} from '@/src/types';
import {orderQuadPoints, polygonArea} from '@/src/utils/geometry';

// Minimal typing for OpenCV.js APIs used in this app (zero runtime footprint)
interface CvMat {
  rows: number;
  cols: number;
  data32S: Int32Array;
  data: Uint8Array;
  delete(): void;
}

interface CvMatVector {
  size(): number;
  get(index: number): CvMat;
  delete(): void;
}

interface CvSize {
  new (width: number, height: number): unknown;
}

interface OpenCVModule {
  Mat: {
    new (): CvMat;
    new (rows: number, cols: number, type: number): CvMat;
    ones(rows: number, cols: number, type: number): CvMat;
  };
  MatVector: new () => CvMatVector;
  Size: CvSize;
  CV_8U: number;
  CV_32FC2: number;
  COLOR_RGBA2GRAY: number;
  COLOR_GRAY2RGBA: number;
  COLOR_RGBA2RGB: number;
  COLOR_RGB2RGBA: number;
  RETR_LIST: number;
  CHAIN_APPROX_SIMPLE: number;
  ADAPTIVE_THRESH_GAUSSIAN_C: number;
  THRESH_BINARY: number;
  THRESH_BINARY_INV: number;
  INTER_LINEAR: number;
  BORDER_REPLICATE: number;
  BORDER_CONSTANT: number;
  imread(canvas: HTMLCanvasElement): CvMat;
  imshow(canvas: HTMLCanvasElement, mat: CvMat): void;
  cvtColor(src: CvMat, dst: CvMat, code: number): void;
  GaussianBlur(src: CvMat, dst: CvMat, ksize: unknown, sigmaX: number): void;
  Canny(src: CvMat, dst: CvMat, threshold1: number, threshold2: number): void;
  dilate(src: CvMat, dst: CvMat, kernel: CvMat): void;
  morphologyEx?(src: CvMat, dst: CvMat, op: number, kernel: CvMat): void;
  MORPH_CLOSE?: number;
  adaptiveThreshold(
    src: CvMat,
    dst: CvMat,
    maxValue: number,
    adaptiveMethod: number,
    thresholdType: number,
    blockSize: number,
    C: number,
  ): void;
  findContours(
    src: CvMat,
    contours: CvMatVector,
    hierarchy: CvMat,
    mode: number,
    method: number,
  ): void;
  contourArea(contour: CvMat): number;
  arcLength(contour: CvMat, closed: boolean): number;
  approxPolyDP(contour: CvMat, approx: CvMat, epsilon: number, closed: boolean): void;
  isContourConvex(contour: CvMat): boolean;
  matFromArray(rows: number, cols: number, type: number, array: number[]): CvMat;
  getPerspectiveTransform(src: CvMat, dst: CvMat): CvMat;
  warpPerspective(
    src: CvMat,
    dst: CvMat,
    M: CvMat,
    dsize: unknown,
    flags: number,
    borderMode: number,
  ): void;
  onRuntimeInitialized?: () => void;
}

declare global {
  interface Window {
    cv?: OpenCVModule | Promise<OpenCVModule>;
    Module?: Record<string, unknown>;
  }
}

let cachedCv: OpenCVModule | null = null;
let loadPromise: Promise<void> | null = null;

function isReadyCv(obj: unknown): obj is OpenCVModule {
  return (
    typeof obj === 'object' &&
    obj !== null &&
    typeof (obj as OpenCVModule).Mat === 'function' &&
    typeof (obj as OpenCVModule).findContours === 'function' &&
    typeof (obj as OpenCVModule).warpPerspective === 'function'
  );
}

/**
 * Resolve OpenCV module cleanly from global window.cv after local script loads.
 * Never resolves a Promise directly with Emscripten's Module object, because
 * OpenCV.js 4.12.0 defines a persistent non-deleting Module["then"] function
 * that triggers an infinite PromiseResolveThenableJob microtask loop in JS
 * and returns Module (no .catch()) instead of a real Promise.
 */
function resolveCvGlobal(timeoutMs = 30000): Promise<void> {
  return new Promise((resolve, reject) => {
    let settled = false;
    let pollTimer: number | null = null;
    let timeoutTimer: number | null = null;

    const cleanup = () => {
      if (timeoutTimer !== null) {
        window.clearTimeout(timeoutTimer);
        timeoutTimer = null;
      }
      if (pollTimer !== null) {
        window.clearTimeout(pollTimer);
        pollTimer = null;
      }
    };

    const finish = (mod: OpenCVModule) => {
      if (settled) return;
      settled = true;
      cleanup();
      cachedCv = mod;
      resolve();
    };

    const fail = (err: unknown) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(
        err instanceof Error
          ? err
          : new Error('OpenCV.jsの初期化に失敗しました。'),
      );
    };

    timeoutTimer = window.setTimeout(() => {
      fail(new Error('OpenCV.jsの初期化がタイムアウトしました。'));
    }, timeoutMs);

    const check = () => {
      if (settled) return;
      const g = window.cv;
      if (!g) {
        pollTimer = window.setTimeout(check, 50);
        return;
      }
      if (isReadyCv(g)) {
        finish(g);
        return;
      }
      if (typeof (g as Promise<OpenCVModule>).then === 'function') {
        // Use two-arg .then(onFulfilled, onRejected): Emscripten's Module.then returns Module (no .catch()).
        try {
          (g as Promise<OpenCVModule>).then(
            (resolved) => {
              if (isReadyCv(resolved)) {
                finish(resolved);
              } else if (isReadyCv(window.cv)) {
                finish(window.cv);
              } else {
                fail(new Error('OpenCV.jsモジュールが不正です。'));
              }
            },
            (err) => {
              fail(err);
            },
          );
        } catch (err) {
          fail(err);
        }
        return;
      }
      const mod = g as unknown as OpenCVModule;
      const prev = mod.onRuntimeInitialized;
      mod.onRuntimeInitialized = () => {
        prev?.();
        if (isReadyCv(mod)) {
          finish(mod);
        } else if (isReadyCv(window.cv)) {
          finish(window.cv);
        } else {
          fail(new Error('OpenCV.jsランタイムの初期化に失敗しました。'));
        }
      };
    };

    check();
  });
}

export function isOpenCVReady(): boolean {
  return cachedCv !== null;
}

/**
 * Load bundled local OpenCV.js (`./vendor/opencv.js`) once with zero external network calls.
 * Resolves to void so callers never trigger Emscripten's persistent Module["then"] via Promise resolution.
 */
export function loadOpenCV(): Promise<void> {
  if (cachedCv) {
    return Promise.resolve();
  }
  if (loadPromise) {
    return loadPromise;
  }

  loadPromise = new Promise<void>((resolve, reject) => {
    if (isReadyCv(window.cv)) {
      cachedCv = window.cv;
      resolve();
      return;
    }

    const baseUrl = import.meta.env.BASE_URL || './';
    const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
    const scriptUrl = `${normalizedBase}vendor/opencv.js`;

    const existing = document.querySelector<HTMLScriptElement>('script[data-opencv-local="true"]');
    if (existing) {
      resolveCvGlobal().then(
        () => resolve(),
        (err) => {
          loadPromise = null;
          reject(err);
        },
      );
      return;
    }

    const script = document.createElement('script');
    script.src = scriptUrl;
    script.async = true;
    script.dataset.opencvLocal = 'true';
    script.onload = () => {
      resolveCvGlobal().then(
        () => resolve(),
        (err) => {
          loadPromise = null;
          reject(err);
        },
      );
    };
    script.onerror = () => {
      loadPromise = null;
      script.remove();
      reject(
        new Error(
          '画像処理エンジン（OpenCV.js）の読み込みに失敗しました。オフライン初回利用の場合は一度オンラインで開いてください。',
        ),
      );
    };
    document.head.appendChild(script);
  });

  return loadPromise;
}

function quadAngleScore(quad: Quad): number {
  let penalty = 0;
  for (let i = 0; i < 4; i++) {
    const prev = quad[(i + 3) % 4];
    const curr = quad[i];
    const next = quad[(i + 1) % 4];
    const v1x = prev.x - curr.x;
    const v1y = prev.y - curr.y;
    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;
    const len1 = Math.hypot(v1x, v1y);
    const len2 = Math.hypot(v2x, v2y);
    if (len1 < 1 || len2 < 1) return 0;
    const cos = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (len1 * len2)));
    // Ideal rectangle corner has cos = 0 (90 deg). Penalize extreme skew (>50 deg off).
    if (Math.abs(cos) > 0.72) return 0;
    penalty += Math.abs(cos);
  }
  return Math.max(0.2, 1 - penalty * 0.25);
}

function findBestQuadFromBinary(
  cv: OpenCVModule,
  binary: CvMat,
  width: number,
  height: number,
): {quad: Quad; score: number} | null {
  const contours = new cv.MatVector();
  const hierarchy = new cv.Mat();
  const totalArea = width * height;
  const minArea = totalArea * 0.08;
  const maxArea = totalArea * 0.96;

  let bestQuad: Quad | null = null;
  let bestScore = 0;

  try {
    cv.findContours(binary, contours, hierarchy, cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE);
    const count = contours.size();

    for (let i = 0; i < count; i++) {
      const contour = contours.get(i);
      const approx = new cv.Mat();
      try {
        const area = cv.contourArea(contour);
        if (area < minArea || area > maxArea) continue;

        const peri = cv.arcLength(contour, true);
        cv.approxPolyDP(contour, approx, 0.02 * peri, true);
        if (approx.rows !== 4) continue;
        if (!cv.isContourConvex(approx)) continue;

        const data = approx.data32S;
        const pts: Point[] = [
          {x: data[0], y: data[1]},
          {x: data[2], y: data[3]},
          {x: data[4], y: data[5]},
          {x: data[6], y: data[7]},
        ];
        const ordered = orderQuadPoints(pts);
        const angleFactor = quadAngleScore(ordered);
        if (angleFactor <= 0) continue;

        // Slightly penalize boxes that touch almost all 4 outer image borders (often frame edge false positive)
        let borderHits = 0;
        const tol = Math.max(3, Math.min(width, height) * 0.012);
        for (const p of ordered) {
          if (p.x <= tol || p.x >= width - tol || p.y <= tol || p.y >= height - tol) {
            borderHits++;
          }
        }
        const borderFactor = borderHits >= 4 ? 0.45 : borderHits === 3 ? 0.78 : 1.0;

        const polyAreaRatio = polygonArea(ordered) / totalArea;
        const score = polyAreaRatio * angleFactor * borderFactor;
        if (score > bestScore) {
          bestScore = score;
          bestQuad = ordered;
        }
      } finally {
        approx.delete();
        contour.delete();
      }
    }
  } finally {
    contours.delete();
    hierarchy.delete();
  }

  return bestQuad ? {quad: bestQuad, score: bestScore} : null;
}

/**
 * Detect paper quadrilateral from an image canvas using OpenCV.js.
 * Returns quad in the ORIGINAL canvas coordinate system, or null if not confidently found.
 */
export function detectPaperQuad(
  sourceCanvas: HTMLCanvasElement,
  maxDetectWidth = 480,
): Quad | null {
  const cv = cachedCv;
  if (!cv) return null;

  const origW = sourceCanvas.width;
  const origH = sourceCanvas.height;
  if (origW < 16 || origH < 16) return null;

  const scale = Math.min(1, maxDetectWidth / Math.max(origW, origH));
  const workW = Math.max(32, Math.round(origW * scale));
  const workH = Math.max(32, Math.round(origH * scale));

  const workCanvas = document.createElement('canvas');
  workCanvas.width = workW;
  workCanvas.height = workH;
  const ctx = workCanvas.getContext('2d', {willReadFrequently: true});
  if (!ctx) return null;
  ctx.drawImage(sourceCanvas, 0, 0, workW, workH);

  let src: CvMat | null = null;
  let gray: CvMat | null = null;
  let blurred: CvMat | null = null;
  let edges: CvMat | null = null;
  let kernel3: CvMat | null = null;
  let kernel5: CvMat | null = null;
  let adaptive: CvMat | null = null;

  try {
    src = cv.imread(workCanvas);
    gray = new cv.Mat();
    blurred = new cv.Mat();
    edges = new cv.Mat();
    kernel3 = cv.Mat.ones(3, 3, cv.CV_8U);

    cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY);
    cv.GaussianBlur(gray, blurred, new cv.Size(5, 5), 0);

    // Pass 1: Standard Canny edge detection
    cv.Canny(blurred, edges, 50, 150);
    cv.dilate(edges, edges, kernel3);
    if (cv.morphologyEx && cv.MORPH_CLOSE !== undefined) {
      cv.morphologyEx(edges, edges, cv.MORPH_CLOSE, kernel3);
    }
    let best = findBestQuadFromBinary(cv, edges, workW, workH);

    // Pass 2: Adaptive threshold (robust for shadows and white-on-light backgrounds)
    if (!best || best.score < 0.14) {
      adaptive = new cv.Mat();
      cv.adaptiveThreshold(
        blurred,
        adaptive,
        255,
        cv.ADAPTIVE_THRESH_GAUSSIAN_C,
        cv.THRESH_BINARY_INV,
        15,
        4,
      );
      cv.dilate(adaptive, adaptive, kernel3);
      const alt = findBestQuadFromBinary(cv, adaptive, workW, workH);
      if (alt && (!best || alt.score > best.score)) {
        best = alt;
      }
    }

    // Pass 3: Lower Canny thresholds for low-contrast lighting
    if (!best || best.score < 0.12) {
      kernel5 = cv.Mat.ones(5, 5, cv.CV_8U);
      cv.Canny(blurred, edges, 25, 85);
      cv.dilate(edges, edges, kernel5);
      const alt = findBestQuadFromBinary(cv, edges, workW, workH);
      if (alt && (!best || alt.score > best.score)) {
        best = alt;
      }
    }

    if (!best) return null;

    const invScaleX = origW / workW;
    const invScaleY = origH / workH;
    return [
      {
        x: Math.max(0, Math.min(origW, Math.round(best.quad[0].x * invScaleX))),
        y: Math.max(0, Math.min(origH, Math.round(best.quad[0].y * invScaleY))),
      },
      {
        x: Math.max(0, Math.min(origW, Math.round(best.quad[1].x * invScaleX))),
        y: Math.max(0, Math.min(origH, Math.round(best.quad[1].y * invScaleY))),
      },
      {
        x: Math.max(0, Math.min(origW, Math.round(best.quad[2].x * invScaleX))),
        y: Math.max(0, Math.min(origH, Math.round(best.quad[2].y * invScaleY))),
      },
      {
        x: Math.max(0, Math.min(origW, Math.round(best.quad[3].x * invScaleX))),
        y: Math.max(0, Math.min(origH, Math.round(best.quad[3].y * invScaleY))),
      },
    ];
  } catch {
    return null;
  } finally {
    src?.delete();
    gray?.delete();
    blurred?.delete();
    edges?.delete();
    kernel3?.delete();
    kernel5?.delete();
    adaptive?.delete();
    workCanvas.width = 0;
    workCanvas.height = 0;
  }
}

/**
 * Perspective warp from the high-resolution original canvas using OpenCV.js.
 */
export async function warpPerspectiveQuad(
  sourceCanvas: HTMLCanvasElement,
  quad: Quad,
  outputWidth: number,
  outputHeight: number,
): Promise<HTMLCanvasElement> {
  if (
    !sourceCanvas ||
    sourceCanvas.width <= 0 ||
    sourceCanvas.height <= 0 ||
    !Number.isFinite(outputWidth) ||
    !Number.isFinite(outputHeight) ||
    outputWidth < 1 ||
    outputHeight < 1
  ) {
    throw new Error('台形補正の画像サイズが不正です。');
  }

  for (const p of quad) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) {
      throw new Error('台形補正の四隅座標に不正な値が含まれています。');
    }
  }

  const tStart = performance.now();
  await loadOpenCV();
  const cv = cachedCv;
  if (!cv) {
    throw new Error('画像処理エンジン（OpenCV.js）が初期化されていません。');
  }
  const tCvReady = performance.now();

  const ordered = orderQuadPoints(quad);

  let srcMat: CvMat | null = null;
  let dstMat: CvMat | null = null;
  let srcTri: CvMat | null = null;
  let dstTri: CvMat | null = null;
  let matrix: CvMat | null = null;
  let tImread = tCvReady;
  let tGetTransform = tCvReady;
  let tWarp = tCvReady;
  let tImshow = tCvReady;

  try {
    srcMat = cv.imread(sourceCanvas);
    dstMat = new cv.Mat();
    tImread = performance.now();

    srcTri = cv.matFromArray(4, 1, cv.CV_32FC2, [
      ordered[0].x,
      ordered[0].y,
      ordered[1].x,
      ordered[1].y,
      ordered[2].x,
      ordered[2].y,
      ordered[3].x,
      ordered[3].y,
    ]);
    dstTri = cv.matFromArray(4, 1, cv.CV_32FC2, [
      0,
      0,
      outputWidth,
      0,
      outputWidth,
      outputHeight,
      0,
      outputHeight,
    ]);

    matrix = cv.getPerspectiveTransform(srcTri, dstTri);
    tGetTransform = performance.now();

    cv.warpPerspective(
      srcMat,
      dstMat,
      matrix,
      new cv.Size(outputWidth, outputHeight),
      cv.INTER_LINEAR,
      cv.BORDER_REPLICATE,
    );
    tWarp = performance.now();

    const out = document.createElement('canvas');
    out.width = outputWidth;
    out.height = outputHeight;
    cv.imshow(out, dstMat);
    tImshow = performance.now();

    return out;
  } finally {
    const tDelStart = performance.now();
    srcMat?.delete();
    dstMat?.delete();
    srcTri?.delete();
    dstTri?.delete();
    matrix?.delete();
    const tEnd = performance.now();
    if (import.meta.env.DEV) {
      console.debug('[ii-paper-scan][warpPerspectiveQuad]', {
        input: `${sourceCanvas.width}x${sourceCanvas.height}`,
        output: `${outputWidth}x${outputHeight}`,
        cvReadyMs: +(tCvReady - tStart).toFixed(2),
        imreadMs: +(tImread - tCvReady).toFixed(2),
        getPerspectiveTransformMs: +(tGetTransform - tImread).toFixed(2),
        warpPerspectiveMs: +(tWarp - tGetTransform).toFixed(2),
        imshowMs: +(tImshow - tWarp).toFixed(2),
        deleteMs: +(tEnd - tDelStart).toFixed(2),
        totalMs: +(tEnd - tStart).toFixed(2),
      });
    }
  }
}

function rotateCanvas(
  source: HTMLCanvasElement,
  rotation: 0 | 90 | 180 | 270,
): HTMLCanvasElement {
  const out = document.createElement('canvas');
  const swap = rotation === 90 || rotation === 270;
  out.width = swap ? source.height : source.width;
  out.height = swap ? source.width : source.height;
  const ctx = out.getContext('2d', {willReadFrequently: true});
  if (!ctx) {
    throw new Error('Canvasコンテキストの作成に失敗しました。');
  }

  ctx.save();
  if (rotation === 90) {
    ctx.translate(out.width, 0);
    ctx.rotate(Math.PI / 2);
  } else if (rotation === 180) {
    ctx.translate(out.width, out.height);
    ctx.rotate(Math.PI);
  } else if (rotation === 270) {
    ctx.translate(0, out.height);
    ctx.rotate(-Math.PI / 2);
  }
  ctx.drawImage(source, 0, 0);
  ctx.restore();
  return out;
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

/**
 * Pure Canvas integral-image adaptive threshold fallback when OpenCV.js is unavailable.
 */
function applyCanvasAdaptiveThreshold(
  imgData: ImageData,
  brightness: number,
  contrast: number,
): void {
  const {width, height, data} = imgData;
  const gray = new Uint8Array(width * height);
  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    gray[p] = Math.round(0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]);
  }

  // Build integral image
  const stride = width + 1;
  const integral = new Uint32Array(stride * (height + 1));
  for (let y = 1; y <= height; y++) {
    let rowSum = 0;
    const gRow = (y - 1) * width;
    const iRow = y * stride;
    const pRow = (y - 1) * stride;
    for (let x = 1; x <= width; x++) {
      rowSum += gray[gRow + x - 1];
      integral[iRow + x] = integral[pRow + x] + rowSum;
    }
  }

  const radius = Math.max(8, Math.min(24, Math.round(Math.min(width, height) * 0.018)));
  const cBias = 10 - brightness * 0.3 + contrast * 0.12;

  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - radius);
    const y1 = Math.min(height, y + radius + 1);
    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(width, x + radius + 1);
      const area = (x1 - x0) * (y1 - y0);
      const sum =
        integral[y1 * stride + x1] -
        integral[y0 * stride + x1] -
        integral[y1 * stride + x0] +
        integral[y0 * stride + x0];
      const threshold = sum / area - cBias;
      const out = gray[y * width + x] < threshold ? 0 : 255;
      const idx = (y * width + x) * 4;
      data[idx] = out;
      data[idx + 1] = out;
      data[idx + 2] = out;
      data[idx + 3] = 255;
    }
  }
}

/**
 * Non-destructive document enhancement from immutable warped canvas.
 * Repeatedly changing modes/sliders/rotation never degrades image quality.
 */
export function applyImageEnhancement(
  warpedSource: HTMLCanvasElement,
  settings: EnhanceSettings,
): HTMLCanvasElement {
  const work = rotateCanvas(warpedSource, settings.rotation);
  const ctx = work.getContext('2d', {willReadFrequently: true});
  if (!ctx) {
    throw new Error('画像補正用Canvasの初期化に失敗しました。');
  }

  const {mode, brightness, contrast} = settings;

  // Fast path: unmodified original
  if (mode === 'original' && brightness === 0 && contrast === 0) {
    return work;
  }

  // Binary mode uses OpenCV adaptiveThreshold if ready (sharp even under uneven shadows)
  if (mode === 'bw') {
    const cv = cachedCv;
    if (cv) {
      let src: CvMat | null = null;
      let gray: CvMat | null = null;
      let bw: CvMat | null = null;
      let outRgba: CvMat | null = null;
      try {
        src = cv.imread(work);
        gray = new cv.Mat();
        bw = new cv.Mat();
        outRgba = new cv.Mat();

        cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY);
        // Block size must be odd >= 3; scale smoothly with image resolution
        let blockSize = Math.round(Math.min(work.width, work.height) * 0.035);
        if (blockSize < 15) blockSize = 15;
        if (blockSize > 51) blockSize = 51;
        if (blockSize % 2 === 0) blockSize += 1;

        // Higher brightness lowers C (brighter/cleaner background), higher contrast increases edge separation
        const C = Math.max(2, Math.min(28, 12 - brightness * 0.28 + contrast * 0.08));
        cv.adaptiveThreshold(
          gray,
          bw,
          255,
          cv.ADAPTIVE_THRESH_GAUSSIAN_C,
          cv.THRESH_BINARY,
          blockSize,
          C,
        );
        cv.cvtColor(bw, outRgba, cv.COLOR_GRAY2RGBA);
        cv.imshow(work, outRgba);
        return work;
      } catch {
        // Fall through to pure canvas adaptive threshold
      } finally {
        src?.delete();
        gray?.delete();
        bw?.delete();
        outRgba?.delete();
      }
    }

    const imgData = ctx.getImageData(0, 0, work.width, work.height);
    applyCanvasAdaptiveThreshold(imgData, brightness, contrast);
    ctx.putImageData(imgData, 0, 0);
    return work;
  }

  const imgData = ctx.getImageData(0, 0, work.width, work.height);
  const data = imgData.data;

  // Estimate white-point for color-enhanced scan mode (sampled for speed)
  let whiteR = 255;
  let whiteG = 255;
  let whiteB = 255;
  if (mode === 'color') {
    const histR = new Uint32Array(256);
    const histG = new Uint32Array(256);
    const histB = new Uint32Array(256);
    const step = Math.max(4, Math.floor(data.length / 4 / 20000) * 4);
    let samples = 0;
    for (let i = 0; i < data.length; i += step) {
      histR[data[i]]++;
      histG[data[i + 1]]++;
      histB[data[i + 2]]++;
      samples++;
    }
    const target = Math.floor(samples * 0.92);
    const findPct = (hist: Uint32Array): number => {
      let acc = 0;
      for (let v = 0; v < 256; v++) {
        acc += hist[v];
        if (acc >= target) return Math.max(170, v);
      }
      return 255;
    };
    whiteR = findPct(histR);
    whiteG = findPct(histG);
    whiteB = findPct(histB);
  }

  const brightOffset = brightness * 2.1;
  const userContrast = (contrast + (mode === 'color' ? 14 : mode === 'grayscale' ? 18 : 0)) * 1.4;
  const contrastFactor = (259 * (userContrast + 255)) / (255 * (259 - userContrast));

  for (let i = 0; i < data.length; i += 4) {
    let r = data[i];
    let g = data[i + 1];
    let b = data[i + 2];

    if (mode === 'color') {
      // Gentle white balance normalization so paper background looks clean & bright
      r = Math.min(255, (r * 255) / whiteR);
      g = Math.min(255, (g * 255) / whiteG);
      b = Math.min(255, (b * 255) / whiteB);
      // Slight saturation preservation boost
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      r = lum + (r - lum) * 1.12;
      g = lum + (g - lum) * 1.12;
      b = lum + (b - lum) * 1.12;
    } else if (mode === 'grayscale') {
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      r = lum;
      g = lum;
      b = lum;
    }

    r = contrastFactor * (r - 128) + 128 + brightOffset;
    g = contrastFactor * (g - 128) + 128 + brightOffset;
    b = contrastFactor * (b - 128) + 128 + brightOffset;

    data[i] = clampByte(r);
    data[i + 1] = clampByte(g);
    data[i + 2] = clampByte(b);
    data[i + 3] = 255;
  }

  ctx.putImageData(imgData, 0, 0);
  return work;
}

export function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType = 'image/jpeg',
  quality = 0.92,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('画像データの変換に失敗しました。メモリが不足している可能性があります。'));
          return;
        }
        resolve(blob);
      },
      mimeType,
      quality,
    );
  });
}

export function renderThumbnailDataUrl(source: HTMLCanvasElement, maxEdge = 360): string {
  const longest = Math.max(source.width, source.height);
  const scale = Math.min(1, maxEdge / Math.max(1, longest));
  const thumb = document.createElement('canvas');
  thumb.width = Math.max(1, Math.round(source.width * scale));
  thumb.height = Math.max(1, Math.round(source.height * scale));
  const ctx = thumb.getContext('2d');
  if (!ctx) return '';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, thumb.width, thumb.height);
  ctx.drawImage(source, 0, 0, thumb.width, thumb.height);
  const url = thumb.toDataURL('image/jpeg', 0.78);
  thumb.width = 0;
  thumb.height = 0;
  return url;
}

export async function blobToCanvas(blob: Blob): Promise<HTMLCanvasElement> {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(blob);
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bitmap.close();
      throw new Error('Canvasコンテキストの作成に失敗しました。');
    }
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    return canvas;
  }

  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvasコンテキストの作成に失敗しました。');
        ctx.drawImage(img, 0, 0);
        resolve(canvas);
      } catch (err) {
        reject(err);
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('画像の復元に失敗しました。'));
    };
    img.src = url;
  });
}

/**
 * Load an image file from device storage with EXIF orientation support and OOM safeguard.
 */
export async function loadImageFileToCanvas(
  file: File,
  maxEdge = 4096,
): Promise<HTMLCanvasElement> {
  const nameLower = file.name.toLowerCase();
  const isImageMime = file.type.startsWith('image/');
  const isKnownExt = /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif)$/i.test(nameLower);
  if (!isImageMime && !isKnownExt) {
    throw new Error('非対応のファイル形式です。JPEG・PNG・WebPなどの画像ファイルを選択してください。');
  }

  const drawScaled = (
    drawable: ImageBitmap | HTMLImageElement,
    srcW: number,
    srcH: number,
  ): HTMLCanvasElement => {
    if (srcW <= 0 || srcH <= 0) {
      throw new Error('画像のサイズを取得できませんでした。');
    }
    const longest = Math.max(srcW, srcH);
    const scale = longest > maxEdge ? maxEdge / longest : 1;
    const w = Math.max(1, Math.round(srcW * scale));
    const h = Math.max(1, Math.round(srcH * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvasの初期化に失敗しました。メモリが不足している可能性があります。');
    }
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(drawable, 0, 0, w, h);
    return canvas;
  };

  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, {imageOrientation: 'from-image'});
      try {
        return drawScaled(bitmap, bitmap.width, bitmap.height);
      } finally {
        bitmap.close();
      }
    } catch {
      // Fallback to <img> decode (handles older browsers / edge cases)
    }
  }

  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        resolve(drawScaled(img, img.naturalWidth, img.naturalHeight));
      } catch (err) {
        reject(err);
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(
        new Error(
          '画像の読み込みに失敗しました。非対応形式（HEICなど）や破損ファイルの場合は、JPEGまたはPNGに変換してお試しください。',
        ),
      );
    };
    img.src = url;
  });
}
