import React, {useEffect, useMemo, useRef, useState} from 'react';
import {Check, RotateCcw, RotateCw, SlidersHorizontal} from 'lucide-react';
import {SubHeader} from '@/src/components/SubHeader';
import type {ActiveDraft, EnhanceMode, EnhanceSettings} from '@/src/types';
import {ENHANCE_MODE_LABELS} from '@/src/utils/format';
import {applyImageEnhancement} from '@/src/utils/opencv';

interface EnhanceScreenProps {
  draft: ActiveDraft;
  onChangeEnhance: (settings: EnhanceSettings) => void;
  onConfirmPage: () => void;
  onBackToCrop: () => void;
}

const ENHANCE_MODES: EnhanceMode[] = ['original', 'color', 'grayscale', 'bw'];

export const EnhanceScreen: React.FC<EnhanceScreenProps> = ({
  draft,
  onChangeEnhance,
  onConfirmPage,
  onBackToCrop,
}) => {
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [showSliders, setShowSliders] = useState(true);
  const [isRendering, setIsRendering] = useState(false);

  // Build a downscaled working proxy of the immutable warped canvas so slider edits stay responsive
  const previewSource = useMemo(() => {
    const src = draft.warpedCanvas;
    if (!src) return null;
    const maxEdge = 1100;
    const longest = Math.max(src.width, src.height);
    if (longest <= maxEdge) return src;
    const scale = maxEdge / longest;
    const proxy = document.createElement('canvas');
    proxy.width = Math.max(1, Math.round(src.width * scale));
    proxy.height = Math.max(1, Math.round(src.height * scale));
    const ctx = proxy.getContext('2d');
    if (ctx) ctx.drawImage(src, 0, 0, proxy.width, proxy.height);
    return proxy;
  }, [draft.warpedCanvas]);

  useEffect(() => {
    return () => {
      if (previewSource && previewSource !== draft.warpedCanvas) {
        previewSource.width = 0;
        previewSource.height = 0;
      }
      if (previewCanvasRef.current) {
        previewCanvasRef.current.width = 0;
        previewCanvasRef.current.height = 0;
      }
    };
  }, [draft.warpedCanvas, previewSource]);

  // Re-render non-destructively from immutable previewSource whenever enhance settings change
  useEffect(() => {
    if (!previewSource) return;
    setIsRendering(true);
    const raf = window.requestAnimationFrame(() => {
      try {
        const processed = applyImageEnhancement(previewSource, draft.enhance);
        const dest = previewCanvasRef.current;
        if (dest) {
          dest.width = processed.width;
          dest.height = processed.height;
          const ctx = dest.getContext('2d');
          if (ctx) {
            ctx.drawImage(processed, 0, 0);
          }
        }
        processed.width = 0;
        processed.height = 0;
      } finally {
        setIsRendering(false);
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [draft.enhance, previewSource]);

  const rotate = (delta: 90 | -90) => {
    const next = (((draft.enhance.rotation + delta) % 360) + 360) % 360 as 0 | 90 | 180 | 270;
    onChangeEnhance({...draft.enhance, rotation: next});
  };

  const resetAdjustments = () => {
    onChangeEnhance({
      ...draft.enhance,
      brightness: 0,
      contrast: 0,
    });
  };

  const hasAdjust = draft.enhance.brightness !== 0 || draft.enhance.contrast !== 0;

  return (
    <div className="flex h-dvh flex-col bg-[#14171A] text-white">
      <SubHeader
        title="画像補正"
        onBack={onBackToCrop}
        backLabel="四隅調整"
        dark
        right={
          <button
            type="button"
            onClick={() => setShowSliders((v) => !v)}
            aria-label="明るさ・コントラスト調整を表示切替"
            className={`flex min-h-[40px] items-center gap-1 rounded-lg px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
              showSliders ? 'bg-white/15 text-white' : 'text-gray-300 hover:bg-white/10'
            }`}
          >
            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">微調整</span>
          </button>
        }
      />

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Preview Canvas Area */}
        <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-[#0E1012] p-4">
          <canvas
            ref={previewCanvasRef}
            className={`max-h-full max-w-full rounded-sm bg-white object-contain shadow-2xl transition-opacity duration-150 ${
              isRendering ? 'opacity-80' : 'opacity-100'
            }`}
          />
        </div>

        {/* Control Panel (bottom sheet on mobile, right inspector on desktop) */}
        <aside className="shrink-0 border-t border-white/10 bg-[#1B1F23] px-4 py-3 pb-safe lg:flex lg:w-[340px] lg:flex-col lg:justify-between lg:border-l lg:border-t-0 lg:p-5">
          <div className="mx-auto flex w-full max-w-2xl flex-col gap-3.5 lg:max-w-none lg:gap-5">
            {/* Enhancement Mode Selector */}
            <div>
              <p className="mb-1.5 text-xs font-medium text-gray-300">補正モード</p>
              <div
                className="grid grid-cols-4 gap-1 rounded-xl bg-black/35 p-1 lg:grid-cols-2"
                role="group"
                aria-label="画像補正モード"
              >
                {ENHANCE_MODES.map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={draft.enhance.mode === m}
                    onClick={() => onChangeEnhance({...draft.enhance, mode: m})}
                    className={`flex min-h-[42px] min-w-0 items-center justify-center rounded-lg px-1 py-1 text-center text-[11px] font-medium leading-tight tracking-[-0.02em] transition-colors lg:px-2 lg:text-xs ${
                      draft.enhance.mode === m
                        ? 'bg-[#0F6B56] text-white'
                        : 'text-gray-300 hover:bg-white/10'
                    }`}
                  >
                    <span className="max-w-full break-words">{ENHANCE_MODE_LABELS[m]}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Sliders */}
            {showSliders && (
              <div className="flex flex-col gap-3">
                <div>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <label htmlFor="brightness-slider" className="text-gray-300">
                      明るさ
                    </label>
                    <span className="font-mono text-gray-200 tabular-nums">
                      {draft.enhance.brightness > 0
                        ? `+${draft.enhance.brightness}`
                        : draft.enhance.brightness}
                    </span>
                  </div>
                  <input
                    id="brightness-slider"
                    type="range"
                    min={-50}
                    max={50}
                    step={2}
                    value={draft.enhance.brightness}
                    onChange={(e) =>
                      onChangeEnhance({
                        ...draft.enhance,
                        brightness: Number(e.target.value),
                      })
                    }
                    className="scanner-range w-full"
                  />
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <label htmlFor="contrast-slider" className="text-gray-300">
                      コントラスト
                    </label>
                    <span className="font-mono text-gray-200 tabular-nums">
                      {draft.enhance.contrast > 0
                        ? `+${draft.enhance.contrast}`
                        : draft.enhance.contrast}
                    </span>
                  </div>
                  <input
                    id="contrast-slider"
                    type="range"
                    min={-50}
                    max={50}
                    step={2}
                    value={draft.enhance.contrast}
                    onChange={(e) =>
                      onChangeEnhance({
                        ...draft.enhance,
                        contrast: Number(e.target.value),
                      })
                    }
                    className="scanner-range w-full"
                  />
                </div>

                {hasAdjust && (
                  <button
                    type="button"
                    onClick={resetAdjustments}
                    className="self-end text-xs text-emerald-300 underline-offset-4 hover:underline"
                  >
                    明るさ・コントラストをリセット
                  </button>
                )}
              </div>
            )}

            {/* Rotation Buttons */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => rotate(-90)}
                className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 text-xs font-medium text-gray-100 transition-colors hover:bg-white/15 whitespace-nowrap"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                左90°回転
              </button>
              <button
                type="button"
                onClick={() => rotate(90)}
                className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 text-xs font-medium text-gray-100 transition-colors hover:bg-white/15 whitespace-nowrap"
              >
                <RotateCw className="h-4 w-4" aria-hidden="true" />
                右90°回転
              </button>
            </div>

            {/* Confirm CTA */}
            <button
              type="button"
              onClick={onConfirmPage}
              className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl bg-[#0F6B56] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#0B5242] active:scale-[0.99] whitespace-nowrap"
            >
              <Check className="h-4 w-4" aria-hidden="true" />
              {draft.editingPageId ? '変更を保存' : 'このページを追加'}
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
};
