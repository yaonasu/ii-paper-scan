import {useCallback, useEffect, useRef, useState} from 'react';
import {AlertCircle, RefreshCw, WifiOff, X} from 'lucide-react';
import {CameraScreen} from '@/src/components/CameraScreen';
import {LoadingOverlay} from '@/src/components/ConfirmDialog';
import {CropScreen} from '@/src/components/CropScreen';
import {EnhanceScreen} from '@/src/components/EnhanceScreen';
import {ExportScreen} from '@/src/components/ExportScreen';
import {HomeScreen} from '@/src/components/HomeScreen';
import {PagesScreen} from '@/src/components/PagesScreen';
import {SettingsScreen} from '@/src/components/SettingsScreen';
import {useOnlineStatus} from '@/src/hooks/useOnlineStatus';
import {useSWUpdate} from '@/src/hooks/useSWUpdate';
import type {
  ActiveDraft,
  AspectPreset,
  EnhanceSettings,
  OpenCVStatus,
  OrientationMode,
  Quad,
  ScanPage,
  Screen,
} from '@/src/types';
import {DEFAULT_ENHANCE} from '@/src/types';
import {createPageId} from '@/src/utils/format';
import {computeWarpedSize, createFallbackQuad, validateQuad} from '@/src/utils/geometry';
import {
  applyImageEnhancement,
  blobToCanvas,
  canvasToBlob,
  detectPaperQuad,
  isOpenCVReady,
  loadImageFileToCanvas,
  loadOpenCV,
  renderThumbnailDataUrl,
  warpPerspectiveQuad,
} from '@/src/utils/opencv';

function releaseCanvas(canvas: HTMLCanvasElement | null | undefined): void {
  if (!canvas) return;
  canvas.width = 0;
  canvas.height = 0;
}

export default function App() {
  const [screen, setScreen] = useState<Screen>('home');
  const [settingsSection, setSettingsSection] = useState<'license' | undefined>(undefined);
  const [pages, setPages] = useState<ScanPage[]>([]);
  const [draft, setDraft] = useState<ActiveDraft | null>(null);
  const [opencvStatus, setOpencvStatus] = useState<OpenCVStatus>({state: 'idle'});
  const [busy, setBusy] = useState<{message: string; subMessage?: string} | null>(null);
  const [toastError, setToastError] = useState<string | null>(null);

  const isOnline = useOnlineStatus();
  const {updateAvailable, offlineReady, applyUpdate, dismissOfflineReady} = useSWUpdate();
  const draftRef = useRef<ActiveDraft | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const isWarpingRef = useRef(false);

  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  // Ensure OpenCV loads once lazily (zero external network calls)
  const ensureOpenCV = useCallback(() => {
    if (isOpenCVReady()) {
      setOpencvStatus({state: 'ready'});
      return Promise.resolve();
    }
    setOpencvStatus((prev) => (prev.state === 'loading' ? prev : {state: 'loading'}));
    return loadOpenCV()
      .then(() => {
        setOpencvStatus({state: 'ready'});
      })
      .catch((err) => {
        setOpencvStatus({
          state: 'error',
          error: err instanceof Error ? err.message : '初期化に失敗しました。',
        });
      });
  }, []);

  // Warm up OpenCV during idle time on home screen for responsive camera detection
  useEffect(() => {
    const timer = window.setTimeout(() => {
      ensureOpenCV();
    }, 800);
    return () => window.clearTimeout(timer);
  }, [ensureOpenCV]);

  const discardDraft = useCallback(() => {
    const prev = draftRef.current;
    if (prev) {
      releaseCanvas(prev.originalCanvas);
      releaseCanvas(prev.warpedCanvas);
    }
    setDraft(null);
  }, []);

  // Release any active draft canvases if root App unmounts
  useEffect(() => {
    return () => {
      const prev = draftRef.current;
      if (prev) {
        releaseCanvas(prev.originalCanvas);
        releaseCanvas(prev.warpedCanvas);
        draftRef.current = null;
      }
    };
  }, []);

  const showError = useCallback((err: unknown, fallback: string) => {
    setToastError(err instanceof Error ? err.message : fallback);
  }, []);

  // Start new draft from a canvas (camera capture or loaded file)
  const beginDraftFromCanvas = useCallback(
    (
      canvas: HTMLCanvasElement,
      sourceKind: 'camera' | 'file',
      preDetectedQuad: Quad | null,
    ) => {
      discardDraft();
      const detected =
        preDetectedQuad ?? (isOpenCVReady() ? detectPaperQuad(canvas, 640) : null);
      const initialQuad =
        detected && validateQuad(detected, canvas.width, canvas.height).valid
          ? detected
          : createFallbackQuad(canvas.width, canvas.height);

      setDraft({
        editingPageId: null,
        originalCanvas: canvas,
        originalWidth: canvas.width,
        originalHeight: canvas.height,
        detectedQuad: detected,
        quad: initialQuad,
        aspectPreset: 'auto',
        orientation: 'auto',
        warpedCanvas: null,
        enhance: {...DEFAULT_ENHANCE},
        sourceKind,
      });
      setScreen('crop');
    },
    [discardDraft],
  );

  const handleCapture = useCallback(
    (canvas: HTMLCanvasElement, detectedQuad: Quad | null) => {
      beginDraftFromCanvas(canvas, 'camera', detectedQuad);
    },
    [beginDraftFromCanvas],
  );

  const handlePickFile = useCallback(
    async (file: File) => {
      setBusy({message: '画像を読み込んでいます…'});
      try {
        // Attempt OpenCV load in parallel with image decoding
        const [canvas] = await Promise.all([
          loadImageFileToCanvas(file),
          ensureOpenCV(),
        ]);
        const detected = isOpenCVReady() ? detectPaperQuad(canvas, 640) : null;
        beginDraftFromCanvas(canvas, 'file', detected);
      } catch (err) {
        showError(err, '画像の読み込みに失敗しました。');
      } finally {
        setBusy(null);
      }
    },
    [beginDraftFromCanvas, ensureOpenCV, showError],
  );

  const handleRedetect = useCallback(async () => {
    if (!draft) return;
    setBusy({message: '用紙の輪郭を検知しています…'});
    try {
      await ensureOpenCV();
      const detected = isOpenCVReady() ? detectPaperQuad(draft.originalCanvas, 640) : null;
      if (detected && validateQuad(detected, draft.originalWidth, draft.originalHeight).valid) {
        setDraft((prev) => (prev ? {...prev, detectedQuad: detected, quad: detected} : prev));
      } else {
        setToastError('用紙の輪郭を自動検知できませんでした。四隅を手動で調整してください。');
        setDraft((prev) =>
          prev
            ? {
                ...prev,
                detectedQuad: null,
                quad: createFallbackQuad(prev.originalWidth, prev.originalHeight),
              }
            : prev,
        );
      }
    } finally {
      setBusy(null);
    }
  }, [draft, ensureOpenCV]);

  const handleConfirmWarp = useCallback(async () => {
    if (!draft || isWarpingRef.current) return;
    const t0 = performance.now();
    const validation = validateQuad(draft.quad, draft.originalWidth, draft.originalHeight);
    const tValidated = performance.now();
    if (!validation.valid) {
      setToastError(validation.reason ?? '四隅の指定が不正です。');
      return;
    }

    isWarpingRef.current = true;
    setBusy({
      message: '台形補正を実行しています…',
      subMessage: '端末内の画像処理エンジンで変換中です',
    });

    try {
      await ensureOpenCV();
      const tCv = performance.now();
      const {width, height} = computeWarpedSize(
        draft.quad,
        draft.aspectPreset,
        draft.orientation,
      );
      const tSize = performance.now();
      const warped = await warpPerspectiveQuad(
        draft.originalCanvas,
        draft.quad,
        width,
        height,
      );
      const tWarped = performance.now();
      setDraft((prev) => {
        if (!prev) {
          releaseCanvas(warped);
          return null;
        }
        releaseCanvas(prev.warpedCanvas);
        return {...prev, warpedCanvas: warped};
      });
      setScreen('enhance');
      if (import.meta.env.DEV) {
        console.debug('[ii-paper-scan][handleConfirmWarp]', {
          input: `${draft.originalWidth}x${draft.originalHeight}`,
          output: `${width}x${height}`,
          quad: draft.quad,
          validateMs: +(tValidated - t0).toFixed(2),
          ensureOpenCVMs: +(tCv - tValidated).toFixed(2),
          computeSizeMs: +(tSize - tCv).toFixed(2),
          warpTotalMs: +(tWarped - tSize).toFixed(2),
          transitionCallMs: +(performance.now() - tWarped).toFixed(2),
          totalMs: +(performance.now() - t0).toFixed(2),
        });
      }
    } catch (err) {
      showError(
        err,
        '台形補正に失敗しました。画像サイズやメモリ状況を確認して再度お試しください。',
      );
    } finally {
      isWarpingRef.current = false;
      setBusy(null);
    }
  }, [draft, ensureOpenCV, showError]);

  const handleConfirmPage = useCallback(async () => {
    if (!draft || !draft.warpedCanvas) return;
    setBusy({message: 'ページを仕上げています…'});
    let processedCanvas: HTMLCanvasElement | null = null;
    try {
      processedCanvas = applyImageEnhancement(draft.warpedCanvas, draft.enhance);
      const [originalBlob, warpedBlob, processedBlob] = await Promise.all([
        canvasToBlob(draft.originalCanvas, 'image/jpeg', 0.9),
        canvasToBlob(draft.warpedCanvas, 'image/jpeg', 0.94),
        canvasToBlob(processedCanvas, 'image/jpeg', 0.92),
      ]);
      const thumbnailUrl = renderThumbnailDataUrl(processedCanvas, 380);

      const newPage: ScanPage = {
        id: draft.editingPageId ?? createPageId(),
        originalBlob,
        originalWidth: draft.originalWidth,
        originalHeight: draft.originalHeight,
        quad: draft.quad,
        detectedQuad: draft.detectedQuad,
        aspectPreset: draft.aspectPreset,
        orientation: draft.orientation,
        warpedBlob,
        warpedWidth: draft.warpedCanvas.width,
        warpedHeight: draft.warpedCanvas.height,
        enhance: {...draft.enhance},
        processedBlob,
        processedWidth: processedCanvas.width,
        processedHeight: processedCanvas.height,
        thumbnailUrl,
        createdAt: Date.now(),
      };

      setPages((prev) => {
        if (draft.editingPageId) {
          return prev.map((p) => (p.id === draft.editingPageId ? newPage : p));
        }
        return [...prev, newPage];
      });
      discardDraft();
      setScreen('pages');
    } catch (err) {
      showError(err, 'ページの保存に失敗しました。メモリ不足の可能性があります。');
    } finally {
      releaseCanvas(processedCanvas);
      setBusy(null);
    }
  }, [discardDraft, draft, showError]);

  const handleReEditEnhance = useCallback(
    async (id: string) => {
      const target = pages.find((p) => p.id === id);
      if (!target) return;
      setBusy({message: 'ページを開いています…'});
      try {
        const [origCanvas, warpedCanvas] = await Promise.all([
          blobToCanvas(target.originalBlob),
          blobToCanvas(target.warpedBlob),
        ]);
        discardDraft();
        setDraft({
          editingPageId: target.id,
          originalCanvas: origCanvas,
          originalWidth: target.originalWidth,
          originalHeight: target.originalHeight,
          detectedQuad: target.detectedQuad,
          quad: target.quad,
          aspectPreset: target.aspectPreset,
          orientation: target.orientation,
          warpedCanvas,
          enhance: {...target.enhance},
          sourceKind: 'file',
        });
        setScreen('enhance');
      } catch (err) {
        showError(err, '再編集データの読み込みに失敗しました。');
      } finally {
        setBusy(null);
      }
    },
    [discardDraft, pages, showError],
  );

  const handleReEditCrop = useCallback(
    async (id: string) => {
      const target = pages.find((p) => p.id === id);
      if (!target) return;
      setBusy({message: '元画像を開いています…'});
      try {
        const origCanvas = await blobToCanvas(target.originalBlob);
        discardDraft();
        setDraft({
          editingPageId: target.id,
          originalCanvas: origCanvas,
          originalWidth: target.originalWidth,
          originalHeight: target.originalHeight,
          detectedQuad: target.detectedQuad,
          quad: target.quad,
          aspectPreset: target.aspectPreset,
          orientation: target.orientation,
          warpedCanvas: null,
          enhance: {...target.enhance},
          sourceKind: 'file',
        });
        setScreen('crop');
      } catch (err) {
        showError(err, '元画像の読み込みに失敗しました。');
      } finally {
        setBusy(null);
      }
    },
    [discardDraft, pages, showError],
  );

  const handleMovePage = useCallback((index: number, direction: -1 | 1) => {
    setPages((prev) => {
      const nextIdx = index + direction;
      if (nextIdx < 0 || nextIdx >= prev.length) return prev;
      const copy = [...prev];
      const tmp = copy[index];
      copy[index] = copy[nextIdx];
      copy[nextIdx] = tmp;
      return copy;
    });
  }, []);

  const handleDeletePage = useCallback((id: string) => {
    setPages((prev) => prev.filter((p) => p.id !== id));
  }, []);

  const handleClearAll = useCallback(() => {
    discardDraft();
    setPages([]);
  }, [discardDraft]);

  const handleRetakeFromCrop = useCallback(() => {
    const sourceKind = draft?.sourceKind ?? 'camera';
    discardDraft();
    if (sourceKind === 'camera') {
      setScreen('camera');
    } else {
      fileInputRef.current?.click();
    }
  }, [discardDraft, draft?.sourceKind]);

  // Warn before unloading browser tab when unsaved pages exist
  useEffect(() => {
    if (pages.length === 0 && !draft) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [draft, pages.length]);

  const renderScreen = () => {
    switch (screen) {
      case 'home':
        return (
          <HomeScreen
            pages={pages}
            opencvStatus={opencvStatus}
            onStartCamera={() => setScreen('camera')}
            onPickFile={handlePickFile}
            onOpenPages={() => setScreen('pages')}
            onOpenExport={() => setScreen('export')}
            onOpenSettings={(section) => {
              setSettingsSection(section);
              setScreen('settings');
            }}
          />
        );

      case 'camera':
        return (
          <CameraScreen
            opencvStatus={opencvStatus}
            onEnsureOpenCV={ensureOpenCV}
            onCapture={handleCapture}
            onPickFile={handlePickFile}
            onBack={() => setScreen(pages.length > 0 ? 'pages' : 'home')}
          />
        );

      case 'crop':
        if (!draft) {
          return (
            <HomeScreen
              pages={pages}
              opencvStatus={opencvStatus}
              onStartCamera={() => setScreen('camera')}
              onPickFile={handlePickFile}
              onOpenPages={() => setScreen('pages')}
              onOpenExport={() => setScreen('export')}
              onOpenSettings={(section) => {
                setSettingsSection(section);
                setScreen('settings');
              }}
            />
          );
        }
        return (
          <CropScreen
            draft={draft}
            onChangeQuad={(quad: Quad) => setDraft((prev) => (prev ? {...prev, quad} : prev))}
            onChangeAspect={(aspectPreset: AspectPreset) =>
              setDraft((prev) => (prev ? {...prev, aspectPreset} : prev))
            }
            onChangeOrientation={(orientation: OrientationMode) =>
              setDraft((prev) => (prev ? {...prev, orientation} : prev))
            }
            onRedetect={handleRedetect}
            onRetake={handleRetakeFromCrop}
            onConfirmWarp={handleConfirmWarp}
            onBack={() => {
              if (draft.editingPageId) {
                discardDraft();
                setScreen('pages');
              } else if (draft.sourceKind === 'camera') {
                discardDraft();
                setScreen('camera');
              } else {
                discardDraft();
                setScreen(pages.length > 0 ? 'pages' : 'home');
              }
            }}
          />
        );

      case 'enhance':
        if (!draft || !draft.warpedCanvas) {
          return (
            <HomeScreen
              pages={pages}
              opencvStatus={opencvStatus}
              onStartCamera={() => setScreen('camera')}
              onPickFile={handlePickFile}
              onOpenPages={() => setScreen('pages')}
              onOpenExport={() => setScreen('export')}
              onOpenSettings={(section) => {
                setSettingsSection(section);
                setScreen('settings');
              }}
            />
          );
        }
        return (
          <EnhanceScreen
            draft={draft}
            onChangeEnhance={(enhance: EnhanceSettings) =>
              setDraft((prev) => (prev ? {...prev, enhance} : prev))
            }
            onConfirmPage={handleConfirmPage}
            onBackToCrop={() => setScreen('crop')}
          />
        );

      case 'pages':
        return (
          <PagesScreen
            pages={pages}
            onAddCamera={() => setScreen('camera')}
            onAddFile={handlePickFile}
            onMovePage={handleMovePage}
            onDeletePage={handleDeletePage}
            onClearAll={handleClearAll}
            onReEditEnhance={handleReEditEnhance}
            onReEditCrop={handleReEditCrop}
            onOpenExport={() => setScreen('export')}
            onBack={() => setScreen('home')}
          />
        );

      case 'export':
        return <ExportScreen pages={pages} onBack={() => setScreen('pages')} />;

      case 'settings':
        return (
          <SettingsScreen
            pages={pages}
            initialSection={settingsSection}
            updateAvailable={updateAvailable}
            onApplyUpdate={applyUpdate}
            onClearAll={handleClearAll}
            onBack={() => {
              setSettingsSection(undefined);
              setScreen('home');
            }}
          />
        );
    }
  };

  return (
    <>
      {renderScreen()}

      {/* Hidden fallback file picker when switching image from Crop screen */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) handlePickFile(file);
        }}
        className="sr-only"
      />

      <LoadingOverlay
        visible={busy !== null}
        message={busy?.message ?? ''}
        subMessage={busy?.subMessage}
      />

      {/* Offline status banner (only shown when actually offline; never blocks taps or primary bottom buttons) */}
      {!isOnline && (
        <div
          role="status"
          aria-live="polite"
          className={`pointer-events-none fixed inset-x-4 z-40 flex select-none justify-center ${
            screen === 'enhance'
              ? 'top-[64px]'
              : screen === 'crop'
                ? 'top-[104px]'
                : screen === 'camera'
                  ? 'bottom-[116px]'
                  : screen === 'pages'
                    ? 'bottom-[84px]'
                    : screen === 'home'
                      ? 'bottom-16'
                      : 'bottom-4'
          }`}
        >
          <div className="flex items-center gap-2 rounded-xl bg-[#1F2937]/95 px-3.5 py-1.5 text-xs font-medium text-white shadow-lg">
            <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
            <span>オフライン動作中（端末内で利用可能）</span>
          </div>
        </div>
      )}

      {/* Offline ready confirmation toast */}
      {offlineReady && isOnline && (
        <div
          role="status"
          className="fixed bottom-4 left-4 right-4 z-40 mx-auto flex max-w-sm items-center justify-between gap-3 rounded-xl bg-[#111827] px-4 py-2.5 text-xs text-white shadow-lg"
        >
          <span>オフライン利用の準備が完了しました。</span>
          <button
            type="button"
            onClick={dismissOfflineReady}
            aria-label="閉じる"
            className="flex h-7 w-7 items-center justify-center rounded-lg hover:bg-white/10"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Safe prompt-mode SW update banner (never interrupts active editing automatically) */}
      {updateAvailable && screen !== 'camera' && screen !== 'crop' && screen !== 'enhance' && (
        <div
          role="status"
          className="fixed bottom-4 left-4 right-4 z-40 mx-auto flex max-w-md items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 shadow-lg"
        >
          <span className="leading-snug">
            新しいバージョンがあります。{pages.length > 0 ? 'PDF保存後の更新をおすすめします。' : ''}
          </span>
          <button
            type="button"
            onClick={applyUpdate}
            className="flex min-h-[36px] shrink-0 items-center gap-1 rounded-lg bg-amber-700 px-3 font-semibold text-white hover:bg-amber-800 whitespace-nowrap"
          >
            <RefreshCw className="h-3 w-3" aria-hidden="true" />
            更新
          </button>
        </div>
      )}

      {/* Error Toast */}
      {toastError && (
        <div
          role="alert"
          className="fixed inset-x-4 top-16 z-50 mx-auto flex max-w-md items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs leading-relaxed text-red-900 shadow-lg"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
          <span className="flex-1">{toastError}</span>
          <button
            type="button"
            onClick={() => setToastError(null)}
            aria-label="エラー表示を閉じる"
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-red-700 hover:bg-red-100"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}
    </>
  );
}
