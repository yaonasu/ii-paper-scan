import React, {useCallback, useEffect, useRef, useState} from 'react';
import {AlertCircle, CameraOff, ImagePlus, RefreshCw, ScanLine} from 'lucide-react';
import {SubHeader} from '@/src/components/SubHeader';
import type {OpenCVStatus, Quad} from '@/src/types';
import {detectPaperQuad, isOpenCVReady} from '@/src/utils/opencv';

interface CameraScreenProps {
  opencvStatus: OpenCVStatus;
  onEnsureOpenCV: () => void;
  onCapture: (canvas: HTMLCanvasElement, detectedQuad: Quad | null) => void;
  onPickFile: (file: File) => void;
  onBack: () => void;
}

type CameraErrorKind = 'denied' | 'not-found' | 'unsupported' | 'failed' | null;

export const CameraScreen: React.FC<CameraScreenProps> = ({
  opencvStatus,
  onEnsureOpenCV,
  onCapture,
  onPickFile,
  onBack,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const overlayRef = useRef<HTMLCanvasElement | null>(null);
  const detectCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const sessionIdRef = useRef(0);
  const isStartingRef = useRef(false);
  const isDetectingRef = useRef(false);
  const detectTimerRef = useRef<number | null>(null);
  const lastQuadRef = useRef<Quad | null>(null);
  const lastVideoSizeRef = useRef<{w: number; h: number}>({w: 0, h: 0});
  const unmountedRef = useRef(false);

  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState<CameraErrorKind>(null);
  const [cameraErrorMsg, setCameraErrorMsg] = useState('');
  const [autoDetectEnabled, setAutoDetectEnabled] = useState(true);
  const [paperDetected, setPaperDetected] = useState(false);
  const [videoDims, setVideoDims] = useState<{w: number; h: number} | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  const clearDetectTimer = useCallback(() => {
    if (detectTimerRef.current !== null) {
      window.clearInterval(detectTimerRef.current);
      detectTimerRef.current = null;
    }
    isDetectingRef.current = false;
  }, []);

  const stopStream = useCallback(() => {
    // Invalidate any in-flight getUserMedia request so it cannot attach after stop
    sessionIdRef.current += 1;
    isStartingRef.current = false;
    clearDetectTimer();

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        track.onended = null;
        try {
          track.stop();
        } catch {
          // ignore
        }
      });
      streamRef.current = null;
    }
    const video = videoRef.current;
    if (video) {
      video.srcObject = null;
    }
    lastQuadRef.current = null;
    setPaperDetected(false);
    setCameraReady(false);
  }, [clearDetectTimer]);

  // Ensure OpenCV loads when entering camera screen
  useEffect(() => {
    onEnsureOpenCV();
  }, [onEnsureOpenCV]);

  // Start rear camera with session guard, visibility resume, and guaranteed cleanup
  useEffect(() => {
    unmountedRef.current = false;

    const startCamera = async () => {
      if (unmountedRef.current || document.visibilityState === 'hidden') {
        return;
      }
      // Prevent duplicate concurrent getUserMedia calls
      if (isStartingRef.current || streamRef.current) {
        return;
      }

      const mySession = ++sessionIdRef.current;
      isStartingRef.current = true;
      setCameraError(null);
      setCameraErrorMsg('');

      try {
        if (
          typeof navigator === 'undefined' ||
          !navigator.mediaDevices ||
          typeof navigator.mediaDevices.getUserMedia !== 'function'
        ) {
          if (mySession !== sessionIdRef.current || unmountedRef.current) return;
          setCameraError('unsupported');
          setCameraErrorMsg(
            'このブラウザまたは接続環境（HTTPなど）ではカメラを利用できません。HTTPSで開くか、「画像ファイルから読み込み」をご利用ください。',
          );
          return;
        }

        const constraintsList: MediaStreamConstraints[] = [
          {
            audio: false,
            video: {
              facingMode: {ideal: 'environment'},
              width: {ideal: 2560},
              height: {ideal: 1920},
            },
          },
          {
            audio: false,
            video: {
              facingMode: {ideal: 'environment'},
              width: {ideal: 1920},
              height: {ideal: 1080},
            },
          },
          {
            audio: false,
            video: true,
          },
        ];

        let acquired: MediaStream | null = null;
        let lastErr: unknown = null;

        for (const constraints of constraintsList) {
          if (mySession !== sessionIdRef.current || unmountedRef.current) {
            break;
          }
          try {
            acquired = await navigator.mediaDevices.getUserMedia(constraints);
            break;
          } catch (err) {
            lastErr = err;
            if (
              err instanceof DOMException &&
              (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError')
            ) {
              // Permission denied won't succeed with fallback constraints
              break;
            }
          }
        }

        // Discard stream if unmounted, hidden, or superseded by a newer session
        const currentVisibility = document.visibilityState as DocumentVisibilityState;
        if (
          mySession !== sessionIdRef.current ||
          unmountedRef.current ||
          currentVisibility === 'hidden'
        ) {
          acquired?.getTracks().forEach((t) => {
            t.onended = null;
            t.stop();
          });
          return;
        }

        if (!acquired) {
          if (lastErr instanceof DOMException) {
            if (lastErr.name === 'NotAllowedError' || lastErr.name === 'PermissionDeniedError') {
              setCameraError('denied');
              setCameraErrorMsg(
                'カメラへのアクセスが許可されていません。ブラウザのサイト設定からカメラを許可したうえで再試行するか、画像ファイルから読み込んでください。',
              );
            } else if (lastErr.name === 'NotFoundError' || lastErr.name === 'DevicesNotFoundError') {
              setCameraError('not-found');
              setCameraErrorMsg(
                '利用可能なカメラが見つかりませんでした。画像ファイルから読み込み機能をご利用ください。',
              );
            } else {
              setCameraError('failed');
              setCameraErrorMsg(
                'カメラの起動に失敗しました。他のアプリがカメラを使用していないか確認し、再試行してください。',
              );
            }
          } else {
            setCameraError('failed');
            setCameraErrorMsg('カメラの起動に失敗しました。しばらく待ってから再試行してください。');
          }
          return;
        }

        const video = videoRef.current;
        if (!video) {
          acquired.getTracks().forEach((t) => {
            t.onended = null;
            t.stop();
          });
          return;
        }

        // Handle OS or external app revoking/ending the active camera track
        acquired.getTracks().forEach((track) => {
          track.onended = () => {
            if (mySession !== sessionIdRef.current || unmountedRef.current) return;
            stopStream();
            setCameraError('failed');
            setCameraErrorMsg(
              'カメラの接続が中断されました。再試行ボタンを押してカメラを再起動してください。',
            );
          };
        });

        streamRef.current = acquired;
        video.srcObject = acquired;
        try {
          await video.play();
        } catch {
          // Autoplay might need metadata load on some mobile browsers
        }

        if (mySession !== sessionIdRef.current || unmountedRef.current) {
          acquired.getTracks().forEach((t) => {
            t.onended = null;
            t.stop();
          });
          if (streamRef.current === acquired) {
            streamRef.current = null;
          }
          return;
        }

        setCameraReady(true);
      } finally {
        if (mySession === sessionIdRef.current) {
          isStartingRef.current = false;
        }
      }
    };

    startCamera();

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        stopStream();
      } else if (document.visibilityState === 'visible') {
        // Automatically re-acquire camera (and re-check permission) on return from home/lock/other app
        startCamera();
      }
    };

    const handlePageHide = () => {
      stopStream();
    };

    const handlePageShow = (e: PageTransitionEvent) => {
      if (e.persisted && document.visibilityState === 'visible') {
        startCamera();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('pageshow', handlePageShow);

    return () => {
      unmountedRef.current = true;
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('pageshow', handlePageShow);
      stopStream();
      if (detectCanvasRef.current) {
        detectCanvasRef.current.width = 0;
        detectCanvasRef.current.height = 0;
        detectCanvasRef.current = null;
      }
      if (overlayRef.current) {
        overlayRef.current.width = 0;
        overlayRef.current.height = 0;
      }
    };
  }, [retryCount, stopStream]);

  // Clear overlay helper
  const clearOverlay = useCallback(() => {
    const overlay = overlayRef.current;
    if (!overlay) return;
    const ctx = overlay.getContext('2d');
    if (ctx) ctx.clearRect(0, 0, overlay.width, overlay.height);
  }, []);

  // Draw detected green quad accounting for object-contain video letterbox mapping
  const drawQuadOverlay = useCallback((quad: Quad | null, vidW: number, vidH: number) => {
    const overlay = overlayRef.current;
    if (!overlay) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = overlay.getBoundingClientRect();
    const cssW = Math.max(1, Math.round(rect.width));
    const cssH = Math.max(1, Math.round(rect.height));
    const targetW = Math.round(cssW * dpr);
    const targetH = Math.round(cssH * dpr);
    if (overlay.width !== targetW || overlay.height !== targetH) {
      overlay.width = targetW;
      overlay.height = targetH;
    }

    const ctx = overlay.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    if (!quad || vidW <= 0 || vidH <= 0) return;

    // Match object-contain scaling of the <video> element
    const scale = Math.min(cssW / vidW, cssH / vidH);
    const drawW = vidW * scale;
    const drawH = vidH * scale;
    const offX = (cssW - drawW) / 2;
    const offY = (cssH - drawH) / 2;

    const pts = quad.map((p) => ({
      x: offX + p.x * scale,
      y: offY + p.y * scale,
    }));

    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < 4; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
    ctx.fillStyle = 'rgba(16, 185, 129, 0.16)';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#10B981';
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Subtle corner nodes
    for (const p of pts) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
      ctx.fillStyle = '#10B981';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#FFFFFF';
      ctx.stroke();
    }
  }, []);

  // Real-time paper detection loop (260ms interval, non-overlapping mutex, downscaled input)
  useEffect(() => {
    clearDetectTimer();

    if (!cameraReady || !autoDetectEnabled) {
      lastQuadRef.current = null;
      setPaperDetected(false);
      clearOverlay();
      return;
    }

    if (!detectCanvasRef.current) {
      detectCanvasRef.current = document.createElement('canvas');
    }

    detectTimerRef.current = window.setInterval(() => {
      if (isDetectingRef.current || unmountedRef.current || document.visibilityState === 'hidden') {
        return;
      }
      const video = videoRef.current;
      if (!video || video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
        return;
      }

      if (
        lastVideoSizeRef.current.w !== video.videoWidth ||
        lastVideoSizeRef.current.h !== video.videoHeight
      ) {
        lastVideoSizeRef.current = {w: video.videoWidth, h: video.videoHeight};
        setVideoDims({w: video.videoWidth, h: video.videoHeight});
      }

      if (!isOpenCVReady()) {
        return;
      }

      isDetectingRef.current = true;
      try {
        const work = detectCanvasRef.current;
        if (!work) return;
        const scale = Math.min(1, 420 / Math.max(video.videoWidth, video.videoHeight));
        const w = Math.max(32, Math.round(video.videoWidth * scale));
        const h = Math.max(32, Math.round(video.videoHeight * scale));
        if (work.width !== w || work.height !== h) {
          work.width = w;
          work.height = h;
        }
        const ctx = work.getContext('2d', {willReadFrequently: true});
        if (!ctx) return;
        ctx.drawImage(video, 0, 0, w, h);

        const detectedSmall = detectPaperQuad(work, 420);
        if (detectedSmall) {
          const sx = video.videoWidth / w;
          const sy = video.videoHeight / h;
          const mapped: Quad = [
            {x: Math.round(detectedSmall[0].x * sx), y: Math.round(detectedSmall[0].y * sy)},
            {x: Math.round(detectedSmall[1].x * sx), y: Math.round(detectedSmall[1].y * sy)},
            {x: Math.round(detectedSmall[2].x * sx), y: Math.round(detectedSmall[2].y * sy)},
            {x: Math.round(detectedSmall[3].x * sx), y: Math.round(detectedSmall[3].y * sy)},
          ];
          lastQuadRef.current = mapped;
          setPaperDetected(true);
          drawQuadOverlay(mapped, video.videoWidth, video.videoHeight);
        } else {
          lastQuadRef.current = null;
          setPaperDetected(false);
          clearOverlay();
        }
      } finally {
        isDetectingRef.current = false;
      }
    }, 260);

    return () => {
      clearDetectTimer();
      clearOverlay();
    };
  }, [autoDetectEnabled, cameraReady, clearDetectTimer, clearOverlay, drawQuadOverlay]);

  const handleCapture = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) return;

    const captureCanvas = document.createElement('canvas');
    captureCanvas.width = video.videoWidth;
    captureCanvas.height = video.videoHeight;
    const ctx = captureCanvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, captureCanvas.width, captureCanvas.height);

    // Run a slightly higher-accuracy detection on the captured frame if OpenCV is ready
    let quad: Quad | null = lastQuadRef.current;
    if (isOpenCVReady()) {
      const refined = detectPaperQuad(captureCanvas, 640);
      if (refined) quad = refined;
    }

    stopStream();
    onCapture(captureCanvas, quad);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      stopStream();
      onPickFile(file);
    }
  };

  const statusText = !autoDetectEnabled
    ? '自動検知オフ（手動撮影）'
    : opencvStatus.state === 'loading' || opencvStatus.state === 'idle'
      ? '検知エンジン準備中…'
      : opencvStatus.state === 'error'
        ? '手動撮影モード'
        : paperDetected
          ? '用紙を検知しました'
          : '用紙の枠を探しています';

  return (
    <div className="flex h-dvh flex-col bg-[#14171A] text-white">
      <SubHeader
        title="書類を撮影"
        onBack={() => {
          stopStream();
          onBack();
        }}
        dark
        right={
          <button
            type="button"
            onClick={() => setAutoDetectEnabled((v) => !v)}
            className={`min-h-[40px] rounded-lg px-2.5 text-xs font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
              autoDetectEnabled
                ? 'bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                : 'bg-white/10 text-gray-300 hover:bg-white/20'
            }`}
          >
            {autoDetectEnabled ? '自動検知 ON' : '自動検知 OFF'}
          </button>
        }
      />

      {/* Camera Viewport */}
      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-black">
        {cameraError ? (
          <div className="mx-auto flex max-w-sm flex-col items-center px-6 py-8 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white/10 text-amber-300">
              {cameraError === 'denied' ? (
                <AlertCircle className="h-7 w-7" aria-hidden="true" />
              ) : (
                <CameraOff className="h-7 w-7" aria-hidden="true" />
              )}
            </div>
            <h2 className="mt-4 text-base font-semibold text-white">
              {cameraError === 'denied'
                ? 'カメラ権限が必要です'
                : cameraError === 'not-found'
                  ? 'カメラが見つかりません'
                  : 'カメラを利用できません'}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-gray-300">{cameraErrorMsg}</p>
            <div className="mt-6 flex w-full flex-col gap-2.5">
              <button
                type="button"
                onClick={() => setRetryCount((c) => c + 1)}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-white/15 px-4 text-sm font-medium text-white transition-colors hover:bg-white/25"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                再試行する
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#0F6B56] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#0B5242]"
              >
                <ImagePlus className="h-4 w-4" aria-hidden="true" />
                画像ファイルから読み込み
              </button>
            </div>
          </div>
        ) : (
          <>
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="h-full w-full object-contain"
            />
            <canvas
              ref={overlayRef}
              className="pointer-events-none absolute inset-0 h-full w-full"
            />

            {/* Detection status scrim (readable over any brightness) */}
            <div className="pointer-events-none absolute inset-x-0 top-3 flex justify-center px-4">
              <div
                className={`flex items-center gap-2 rounded-xl px-3.5 py-1.5 text-xs font-medium backdrop-blur-md ${
                  paperDetected && autoDetectEnabled
                    ? 'bg-emerald-950/80 text-emerald-100 ring-1 ring-emerald-400/50'
                    : 'bg-black/65 text-gray-100'
                }`}
              >
                <ScanLine className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{statusText}</span>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Bottom Shutter Bar */}
      <div className="shrink-0 border-t border-white/10 bg-[#14171A] pb-safe">
        <div className="mx-auto flex w-full max-w-2xl items-center justify-between gap-4 px-6 py-4">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex min-h-[48px] min-w-[64px] flex-col items-center justify-center gap-1 rounded-xl px-2 text-gray-200 transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
          >
            <ImagePlus className="h-5 w-5" aria-hidden="true" />
            <span className="text-[11px]">画像読込</span>
          </button>

          <button
            type="button"
            onClick={handleCapture}
            disabled={!cameraReady || cameraError !== null}
            aria-label="撮影する"
            className="flex h-[72px] w-[72px] shrink-0 items-center justify-center rounded-full border-4 border-white bg-white/15 p-1 transition-transform active:scale-95 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-400/60"
          >
            <span className="h-full w-full rounded-full bg-white" />
          </button>

          <div className="flex min-w-[64px] flex-col items-end justify-center text-right text-[11px] text-gray-400 tabular-nums">
            {videoDims ? (
              <>
                <span>
                  {videoDims.w}×{videoDims.h}
                </span>
                <span>{paperDetected ? '検知済' : '手動可'}</span>
              </>
            ) : (
              <span>待機中</span>
            )}
          </div>
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileChange}
        className="sr-only"
      />
    </div>
  );
};
