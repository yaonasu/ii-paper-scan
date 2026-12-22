import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {AlertTriangle, Check, Maximize2, RotateCcw} from 'lucide-react';
import {SubHeader} from '@/src/components/SubHeader';
import type {ActiveDraft, AspectPreset, OrientationMode, Point, Quad} from '@/src/types';
import {ASPECT_LABELS} from '@/src/utils/format';
import {
  clampPoint,
  computeWarpedSize,
  createFallbackQuad,
  validateQuad,
} from '@/src/utils/geometry';

interface CropScreenProps {
  draft: ActiveDraft;
  onChangeQuad: (quad: Quad) => void;
  onChangeAspect: (preset: AspectPreset) => void;
  onChangeOrientation: (orientation: OrientationMode) => void;
  onRedetect: () => void;
  onRetake: () => void;
  onConfirmWarp: () => void;
  onBack: () => void;
}

interface ImageBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

const ASPECT_OPTIONS: AspectPreset[] = ['auto', 'a4', 'a5', 'b4', 'b5'];
const ORIENTATION_OPTIONS: {value: OrientationMode; label: string}[] = [
  {value: 'auto', label: '自動'},
  {value: 'portrait', label: '縦向き'},
  {value: 'landscape', label: '横向き'},
];

const CORNER_LABELS = ['左上', '右上', '右下', '左下'];

export const CropScreen: React.FC<CropScreenProps> = ({
  draft,
  onChangeQuad,
  onChangeAspect,
  onChangeOrientation,
  onRedetect,
  onRetake,
  onConfirmWarp,
  onBack,
}) => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const imgCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const loupeCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [stageSize, setStageSize] = useState<{w: number; h: number}>({w: 360, h: 480});
  const [draggingIdx, setDraggingIdx] = useState<number | null>(null);

  // Draw the original image once onto a display canvas (capped for smooth GPU rendering)
  useEffect(() => {
    const target = imgCanvasRef.current;
    if (!target) return;
    const src = draft.originalCanvas;
    const maxPreview = 1600;
    const scale = Math.min(1, maxPreview / Math.max(src.width, src.height));
    target.width = Math.max(1, Math.round(src.width * scale));
    target.height = Math.max(1, Math.round(src.height * scale));
    const ctx = target.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(src, 0, 0, target.width, target.height);
    return () => {
      target.width = 0;
      target.height = 0;
    };
  }, [draft.originalCanvas]);

  // Observe stage size to compute exact display <-> original coordinate transform
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setStageSize({w: rect.width, h: rect.height});
      }
    };
    update();

    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Compute exact displayed image rectangle inside stage with padding for corner handles
  const imgBox: ImageBox = useMemo(() => {
    const pad = 26;
    const availW = Math.max(40, stageSize.w - pad * 2);
    const availH = Math.max(40, stageSize.h - pad * 2);
    const scale = Math.min(availW / draft.originalWidth, availH / draft.originalHeight);
    const width = draft.originalWidth * scale;
    const height = draft.originalHeight * scale;
    return {
      x: (stageSize.w - width) / 2,
      y: (stageSize.h - height) / 2,
      width,
      height,
    };
  }, [draft.originalHeight, draft.originalWidth, stageSize.h, stageSize.w]);

  const toDisplay = useCallback(
    (p: Point): Point => ({
      x: imgBox.x + (p.x / draft.originalWidth) * imgBox.width,
      y: imgBox.y + (p.y / draft.originalHeight) * imgBox.height,
    }),
    [draft.originalHeight, draft.originalWidth, imgBox],
  );

  const toOriginal = useCallback(
    (clientX: number, clientY: number): Point => {
      const el = stageRef.current;
      if (!el) return {x: 0, y: 0};
      const rect = el.getBoundingClientRect();
      const lx = clientX - rect.left;
      const ly = clientY - rect.top;
      const ox = ((lx - imgBox.x) / imgBox.width) * draft.originalWidth;
      const oy = ((ly - imgBox.y) / imgBox.height) * draft.originalHeight;
      return clampPoint({x: Math.round(ox), y: Math.round(oy)}, draft.originalWidth, draft.originalHeight);
    },
    [draft.originalHeight, draft.originalWidth, imgBox],
  );

  const validation = useMemo(
    () => validateQuad(draft.quad, draft.originalWidth, draft.originalHeight),
    [draft.originalHeight, draft.originalWidth, draft.quad],
  );

  const estimatedSize = useMemo(() => {
    if (!validation.valid) return null;
    return computeWarpedSize(draft.quad, draft.aspectPreset, draft.orientation);
  }, [draft.aspectPreset, draft.orientation, draft.quad, validation.valid]);

  const displayPts = useMemo(() => draft.quad.map(toDisplay), [draft.quad, toDisplay]);

  // Draw magnifying loupe when dragging a corner handle
  useEffect(() => {
    if (draggingIdx === null) return;
    const loupe = loupeCanvasRef.current;
    if (!loupe) return;
    const ctx = loupe.getContext('2d');
    if (!ctx) return;

    const pt = draft.quad[draggingIdx];
    const size = 104;
    const sampleRadius = Math.max(40, Math.round(Math.min(draft.originalWidth, draft.originalHeight) * 0.065));

    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = '#111827';
    ctx.fillRect(0, 0, size, size);

    ctx.drawImage(
      draft.originalCanvas,
      pt.x - sampleRadius,
      pt.y - sampleRadius,
      sampleRadius * 2,
      sampleRadius * 2,
      0,
      0,
      size,
      size,
    );

    // Crosshair reticle
    ctx.strokeStyle = validation.valid ? '#10B981' : '#EF4444';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(size / 2, 0);
    ctx.lineTo(size / 2, size);
    ctx.moveTo(0, size / 2);
    ctx.lineTo(size, size / 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(size / 2, size / 2, 5, 0, Math.PI * 2);
    ctx.stroke();
  }, [
    draggingIdx,
    draft.originalCanvas,
    draft.originalHeight,
    draft.originalWidth,
    draft.quad,
    validation.valid,
  ]);

  const handlePointerDown = (idx: number) => (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDraggingIdx(idx);
  };

  const handlePointerMove = (idx: number) => (e: React.PointerEvent<HTMLButtonElement>) => {
    if (draggingIdx !== idx) return;
    e.preventDefault();
    const nextPt = toOriginal(e.clientX, e.clientY);
    const nextQuad: Quad = [...draft.quad] as Quad;
    nextQuad[idx] = nextPt;
    onChangeQuad(nextQuad);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setDraggingIdx(null);
  };

  const polygonPointsAttr = displayPts.map((p) => `${p.x},${p.y}`).join(' ');
  const activeColor = validation.valid ? '#10B981' : '#EF4444';

  // Position loupe on the opposite side of the stage from the dragged point
  const loupeStyle = useMemo<React.CSSProperties>(() => {
    if (draggingIdx === null) return {display: 'none'};
    const p = displayPts[draggingIdx];
    const isLeft = p.x < stageSize.w / 2;
    return {
      top: 12,
      ...(isLeft ? {right: 12} : {left: 12}),
    };
  }, [displayPts, draggingIdx, stageSize.w]);

  const handleSelectAll = () => {
    onChangeQuad(createFallbackQuad(draft.originalWidth, draft.originalHeight, 0.01));
  };

  return (
    <div className="flex h-dvh flex-col bg-[#14171A] text-white">
      <SubHeader
        title="四隅の調整"
        onBack={onBack}
        backLabel={draft.editingPageId ? '一覧' : draft.sourceKind === 'camera' ? '撮り直し' : '戻る'}
        dark
        right={
          <button
            type="button"
            onClick={onRetake}
            className="min-h-[40px] rounded-lg px-2.5 text-xs font-medium text-gray-200 transition-colors hover:bg-white/10 whitespace-nowrap"
          >
            {draft.sourceKind === 'camera' ? '撮り直し' : '画像変更'}
          </button>
        }
      />

      {/* Main Interactive Crop Stage */}
      <div
        ref={stageRef}
        className="relative min-h-0 flex-1 overflow-hidden select-none"
        style={{touchAction: 'none'}}
      >
        {/* Original Image Canvas positioned to exact imgBox */}
        <canvas
          ref={imgCanvasRef}
          className="pointer-events-none absolute"
          style={{
            left: imgBox.x,
            top: imgBox.y,
            width: imgBox.width,
            height: imgBox.height,
          }}
        />

        {/* SVG Scrim + Quad Outline */}
        <svg
          className="pointer-events-none absolute inset-0 h-full w-full"
          width={stageSize.w}
          height={stageSize.h}
          viewBox={`0 0 ${stageSize.w} ${stageSize.h}`}
        >
          <defs>
            <mask id="crop-quad-mask">
              <rect x="0" y="0" width={stageSize.w} height={stageSize.h} fill="white" />
              <polygon points={polygonPointsAttr} fill="black" />
            </mask>
          </defs>
          {/* Dim area outside selected document */}
          <rect
            x="0"
            y="0"
            width={stageSize.w}
            height={stageSize.h}
            fill="rgba(0,0,0,0.48)"
            mask="url(#crop-quad-mask)"
          />
          <polygon
            points={polygonPointsAttr}
            fill="none"
            stroke={activeColor}
            strokeWidth={2.5}
            strokeLinejoin="round"
          />
        </svg>

        {/* Draggable Corner Handles (>= 48px touch hitbox) */}
        {displayPts.map((pt, idx) => (
          <button
            key={idx}
            type="button"
            aria-label={`${CORNER_LABELS[idx]}の角を調整`}
            onPointerDown={handlePointerDown(idx)}
            onPointerMove={handlePointerMove(idx)}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            style={{
              left: pt.x - 24,
              top: pt.y - 24,
              touchAction: 'none',
            }}
            className="absolute flex h-12 w-12 cursor-grab items-center justify-center rounded-full active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <span
              className={`h-6 w-6 rounded-full border-[3px] border-white shadow-md transition-transform ${
                draggingIdx === idx ? 'scale-125' : ''
              }`}
              style={{backgroundColor: activeColor}}
            />
          </button>
        ))}

        {/* Magnifier Loupe during corner drag */}
        {draggingIdx !== null && (
          <div
            className="pointer-events-none absolute z-20 overflow-hidden rounded-full border-2 border-white shadow-2xl"
            style={loupeStyle}
          >
            <canvas ref={loupeCanvasRef} width={104} height={104} className="block" />
          </div>
        )}

        {/* Validation warning overlay */}
        {!validation.valid && (
          <div className="pointer-events-none absolute inset-x-3 bottom-3 flex justify-center">
            <div className="flex items-center gap-2 rounded-xl bg-red-900/95 px-3.5 py-2 text-xs font-medium text-white shadow-lg ring-1 ring-red-400/50">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{validation.reason}</span>
            </div>
          </div>
        )}

        {/* Hint when auto-detection failed */}
        {validation.valid && !draft.detectedQuad && draggingIdx === null && (
          <div className="pointer-events-none absolute inset-x-3 top-2.5 flex justify-center">
            <div className="rounded-xl bg-black/70 px-3 py-1.5 text-xs text-gray-100 backdrop-blur-sm">
              用紙を自動検知できなかったため、四隅を手動で調整してください
            </div>
          </div>
        )}
      </div>

      {/* Bottom Controls Sheet */}
      <div className="shrink-0 border-t border-white/10 bg-[#1B1F23] px-4 py-3 pb-safe">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-3">
          {/* Aspect Ratio + Orientation row */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              className="flex flex-1 items-center gap-1 overflow-x-auto rounded-xl bg-black/35 p-1"
              role="group"
              aria-label="補正後の縦横比"
            >
              {ASPECT_OPTIONS.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => onChangeAspect(opt)}
                  className={`min-h-[38px] flex-1 rounded-lg px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    draft.aspectPreset === opt
                      ? 'bg-[#0F6B56] text-white'
                      : 'text-gray-300 hover:bg-white/10'
                  }`}
                >
                  {ASPECT_LABELS[opt]}
                </button>
              ))}
            </div>

            <div
              className="flex items-center gap-1 rounded-xl bg-black/35 p-1"
              role="group"
              aria-label="向き"
            >
              {ORIENTATION_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onChangeOrientation(opt.value)}
                  className={`min-h-[38px] rounded-lg px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    draft.orientation === opt.value
                      ? 'bg-white text-[#111827]'
                      : 'text-gray-300 hover:bg-white/10'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onRedetect}
              className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 text-xs font-medium text-gray-100 transition-colors hover:bg-white/15 whitespace-nowrap"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              自動検知に戻す
            </button>
            <button
              type="button"
              onClick={handleSelectAll}
              className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 text-xs font-medium text-gray-100 transition-colors hover:bg-white/15 whitespace-nowrap"
            >
              <Maximize2 className="h-4 w-4" aria-hidden="true" />
              全体
            </button>
            <button
              type="button"
              onClick={onConfirmWarp}
              disabled={!validation.valid}
              className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#0F6B56] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#0B5242] disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
            >
              <Check className="h-4 w-4" aria-hidden="true" />
              <span>台形補正を実行</span>
            </button>
          </div>

          {estimatedSize && (
            <p className="text-center text-[11px] text-gray-400 tabular-nums">
              出力サイズ目安：{estimatedSize.width} × {estimatedSize.height} px · {ASPECT_LABELS[draft.aspectPreset]}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
