import type {
  AspectPreset,
  OrientationMode,
  Point,
  Quad,
  QuadValidationResult,
} from '@/src/types';

/** Paper ratios (short / long) using ISO A-series and Japanese JIS B-series dimensions (mm) */
export const PAPER_MM: Record<Exclude<AspectPreset, 'auto'>, {short: number; long: number}> = {
  a4: {short: 210, long: 297},
  a5: {short: 148, long: 210},
  b4: {short: 257, long: 364},
  b5: {short: 182, long: 257},
};

export function distance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/** Order 4 arbitrary points clockwise starting from top-left */
export function orderQuadPoints(points: Point[]): Quad {
  const cx = points.reduce((s, p) => s + p.x, 0) / 4;
  const cy = points.reduce((s, p) => s + p.y, 0) / 4;

  // Sort by angle around centroid first
  const sorted = [...points].sort(
    (a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx),
  );

  // Rotate so top-left (smallest x + y) is index 0
  let tlIdx = 0;
  let minSum = Infinity;
  for (let i = 0; i < 4; i++) {
    const sum = sorted[i].x + sorted[i].y;
    if (sum < minSum) {
      minSum = sum;
      tlIdx = i;
    }
  }

  const ordered: Point[] = [
    sorted[tlIdx],
    sorted[(tlIdx + 1) % 4],
    sorted[(tlIdx + 2) % 4],
    sorted[(tlIdx + 3) % 4],
  ];

  // Ensure clockwise orientation in screen coordinates (y downward)
  const cross =
    (ordered[1].x - ordered[0].x) * (ordered[2].y - ordered[1].y) -
    (ordered[1].y - ordered[0].y) * (ordered[2].x - ordered[1].x);
  if (cross < 0) {
    return [ordered[0], ordered[3], ordered[2], ordered[1]];
  }
  return [ordered[0], ordered[1], ordered[2], ordered[3]];
}

/** Default fallback quad inset slightly from full image border */
export function createFallbackQuad(width: number, height: number, insetRatio = 0.05): Quad {
  const mx = Math.round(width * insetRatio);
  const my = Math.round(height * insetRatio);
  return [
    {x: mx, y: my},
    {x: width - mx, y: my},
    {x: width - mx, y: height - my},
    {x: mx, y: height - my},
  ];
}

export function polygonArea(quad: Point[]): number {
  let sum = 0;
  for (let i = 0; i < quad.length; i++) {
    const a = quad[i];
    const b = quad[(i + 1) % quad.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) * 0.5;
}

function cross2D(o: Point, a: Point, b: Point): number {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}

function segmentsIntersect(a: Point, b: Point, c: Point, d: Point): boolean {
  const d1 = cross2D(c, d, a);
  const d2 = cross2D(c, d, b);
  const d3 = cross2D(a, b, c);
  const d4 = cross2D(a, b, d);
  return (
    ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) &&
    ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))
  );
}

/** Validate that quad is convex, non-self-intersecting, inside image bounds, and large enough */
export function validateQuad(
  quad: Quad,
  imageWidth: number,
  imageHeight: number,
): QuadValidationResult {
  if (!quad || quad.length !== 4 || imageWidth <= 0 || imageHeight <= 0) {
    return {valid: false, reason: '四隅の座標が不正です。'};
  }

  // Bounds check (allow 1px float tolerance)
  for (const p of quad) {
    if (
      !Number.isFinite(p.x) ||
      !Number.isFinite(p.y) ||
      p.x < -1 ||
      p.y < -1 ||
      p.x > imageWidth + 1 ||
      p.y > imageHeight + 1
    ) {
      return {valid: false, reason: '四隅が画像の範囲外にあります。'};
    }
  }

  // Check self-intersection of opposite edges
  if (
    segmentsIntersect(quad[0], quad[1], quad[2], quad[3]) ||
    segmentsIntersect(quad[1], quad[2], quad[3], quad[0])
  ) {
    return {valid: false, reason: '線が交差しています。四隅の位置を整えてください。'};
  }

  // Check convexity (all cross products must have the same non-zero sign)
  const signs: number[] = [];
  for (let i = 0; i < 4; i++) {
    const o = quad[i];
    const a = quad[(i + 1) % 4];
    const b = quad[(i + 2) % 4];
    const c = cross2D(o, a, b);
    if (Math.abs(c) < 1e-2) {
      return {valid: false, reason: '3点が一直線上に並んでいます。四角形に調整してください。'};
    }
    signs.push(c > 0 ? 1 : -1);
  }
  if (!signs.every((s) => s === signs[0])) {
    return {valid: false, reason: 'へこみのある四角形です。外側に広げて調整してください。'};
  }

  // Minimum edge length
  const minDim = Math.min(imageWidth, imageHeight);
  const minEdge = Math.max(24, minDim * 0.08);
  for (let i = 0; i < 4; i++) {
    if (distance(quad[i], quad[(i + 1) % 4]) < minEdge) {
      return {valid: false, reason: '選択範囲が小さすぎます。四隅を広げてください。'};
    }
  }

  // Minimum area ratio (4% of total image)
  const area = polygonArea(quad);
  const imgArea = imageWidth * imageHeight;
  if (area / imgArea < 0.04) {
    return {valid: false, reason: '選択領域が極端に小さいため、台形補正できません。'};
  }

  return {valid: true};
}

export function clampPoint(p: Point, width: number, height: number): Point {
  return {
    x: Math.max(0, Math.min(width, p.x)),
    y: Math.max(0, Math.min(height, p.y)),
  };
}

export function scaleQuad(quad: Quad, scaleX: number, scaleY: number): Quad {
  return [
    {x: quad[0].x * scaleX, y: quad[0].y * scaleY},
    {x: quad[1].x * scaleX, y: quad[1].y * scaleY},
    {x: quad[2].x * scaleX, y: quad[2].y * scaleY},
    {x: quad[3].x * scaleX, y: quad[3].y * scaleY},
  ];
}

/** Compute output warped pixel dimensions based on quad geometry, preset, and orientation */
export function computeWarpedSize(
  quad: Quad,
  aspectPreset: AspectPreset,
  orientation: OrientationMode,
  maxOutputEdge = 2480,
): {width: number; height: number} {
  const ordered = orderQuadPoints(quad);
  const widthTop = distance(ordered[0], ordered[1]);
  const widthBottom = distance(ordered[3], ordered[2]);
  const heightLeft = distance(ordered[0], ordered[3]);
  const heightRight = distance(ordered[1], ordered[2]);

  const rawW = Math.max(widthTop, widthBottom);
  const rawH = Math.max(heightLeft, heightRight);

  let targetW = Math.max(200, Math.round(rawW));
  let targetH = Math.max(200, Math.round(rawH));

  if (aspectPreset !== 'auto') {
    const mm = PAPER_MM[aspectPreset];
    const autoLandscape = rawW > rawH;
    const isLandscape =
      orientation === 'auto' ? autoLandscape : orientation === 'landscape';

    const ratio = isLandscape ? mm.long / mm.short : mm.short / mm.long;
    // Anchor on the longer edge to preserve maximum source resolution
    if (isLandscape) {
      targetW = Math.max(200, Math.round(Math.max(rawW, rawH * ratio)));
      targetH = Math.max(200, Math.round(targetW / ratio));
    } else {
      targetH = Math.max(200, Math.round(Math.max(rawH, rawW / ratio)));
      targetW = Math.max(200, Math.round(targetH * ratio));
    }
  } else if (orientation !== 'auto') {
    // Explicit orientation override on auto ratio swaps if mismatched
    const currentlyLandscape = targetW > targetH;
    if (
      (orientation === 'landscape' && !currentlyLandscape) ||
      (orientation === 'portrait' && currentlyLandscape)
    ) {
      const tmp = targetW;
      targetW = targetH;
      targetH = tmp;
    }
  }

  for (const p of quad) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) {
      throw new Error('四隅座標に不正な数値が含まれています。');
    }
  }

  // Cap output edge to avoid exhausting mobile browser canvas memory
  const longest = Math.max(targetW, targetH);
  if (longest > maxOutputEdge) {
    const s = maxOutputEdge / longest;
    targetW = Math.round(targetW * s);
    targetH = Math.round(targetH * s);
  }

  if (
    !Number.isFinite(targetW) ||
    !Number.isFinite(targetH) ||
    targetW < 1 ||
    targetH < 1
  ) {
    throw new Error('出力画像サイズの算出に失敗しました。');
  }

  return {width: targetW, height: targetH};
}
