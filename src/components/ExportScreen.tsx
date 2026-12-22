import React, {useEffect, useMemo, useRef, useState} from 'react';
import {AlertCircle, CheckCircle2, Download, FileOutput, Loader2, RefreshCw} from 'lucide-react';
import {SubHeader} from '@/src/components/SubHeader';
import type {
  PdfExportOptions,
  PdfMarginMm,
  PdfPaperSize,
  PdfQuality,
  ScanPage,
} from '@/src/types';
import {
  formatBytes,
  PDF_MARGIN_LABELS,
  PDF_PAPER_LABELS,
  PDF_QUALITY_LABELS,
  sanitizePdfFilename,
} from '@/src/utils/format';
import {
  canSharePdfFile,
  createPdfFile,
  downloadPdfBlob,
  generatePdf,
  isIOSLike,
  sharePdfFile,
} from '@/src/utils/pdf';

interface ExportScreenProps {
  pages: ScanPage[];
  options: PdfExportOptions;
  onChangeOptions: (options: PdfExportOptions) => void;
  onBack: () => void;
}

const PAPER_OPTIONS: PdfPaperSize[] = ['fit', 'a4', 'a5', 'b4', 'b5'];
const MARGIN_OPTIONS: PdfMarginMm[] = [0, 5, 10];
const QUALITY_OPTIONS: PdfQuality[] = ['high', 'standard', 'compact'];

interface PreparedPdf {
  blob: Blob;
  byteSize: number;
  pageCount: number;
  key: string;
}

export const ExportScreen: React.FC<ExportScreenProps> = ({
  pages,
  options,
  onChangeOptions,
  onBack,
}) => {
  const [prepared, setPrepared] = useState<PreparedPdf | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [progress, setProgress] = useState<{current: number; total: number} | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [shareFailedCanDownload, setShareFailedCanDownload] = useState(false);
  const [resultInfo, setResultInfo] = useState<{
    action: 'downloaded' | 'shared';
    filename: string;
    byteSize: number;
  } | null>(null);
  const [retryToken, setRetryToken] = useState(0);

  const generationIdRef = useRef(0);

  // Content key omits filename so renaming never re-encodes page images
  const contentKey = useMemo(() => {
    const pageSig = pages
      .map((p) => `${p.id}:${p.processedBlob.size}:${p.processedWidth}x${p.processedHeight}:${p.enhance.mode}:${p.enhance.brightness}:${p.enhance.contrast}:${p.enhance.rotation}`)
      .join('|');
    return `${options.paperSize}|${options.marginMm}|${options.quality}|${retryToken}|${pageSig}`;
  }, [options.marginMm, options.paperSize, options.quality, pages, retryToken]);

  // Pre-generate PDF in memory whenever pages or layout/quality options change
  // so clicking 「PDFを出力」 can invoke navigator.share() synchronously inside user gesture.
  useEffect(() => {
    const myGen = ++generationIdRef.current;

    if (pages.length === 0) {
      setPrepared(null);
      setPreparing(false);
      setProgress(null);
      setErrorMsg(null);
      setShareFailedCanDownload(false);
      return;
    }

    let cancelled = false;
    const isCancelled = () => cancelled || myGen !== generationIdRef.current;

    setPreparing(true);
    setProgress({current: 0, total: pages.length});
    setErrorMsg(null);
    setShareFailedCanDownload(false);
    setResultInfo(null);

    // Yield briefly so option button highlight paints immediately before encoding
    const timer = window.setTimeout(() => {
      if (isCancelled()) return;
      generatePdf(
        pages,
        options,
        (current, total) => {
          if (!isCancelled()) {
            setProgress({current, total});
          }
        },
        isCancelled,
      )
        .then((pdf) => {
          if (isCancelled()) return;
          setPrepared({
            blob: pdf.blob,
            byteSize: pdf.byteSize,
            pageCount: pdf.pageCount,
            key: contentKey,
          });
          setPreparing(false);
          setProgress(null);
        })
        .catch((err) => {
          if (isCancelled()) return;
          if (err instanceof DOMException && err.name === 'AbortError') return;
          setPrepared(null);
          setPreparing(false);
          setProgress(null);
          setErrorMsg(
            err instanceof Error
              ? err.message
              : 'PDFの準備に失敗しました。画質を「サイズ優先」にして再度お試しください。',
          );
        });
    }, 60);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contentKey, pages.length]);

  const safeFilename = useMemo(() => sanitizePdfFilename(options.filename), [options.filename]);

  // Lightweight File wrapper rebuilt instantly when filename changes (no PDF re-encoding)
  const pdfFile = useMemo(() => {
    if (!prepared || prepared.key !== contentKey) return null;
    return createPdfFile(prepared.blob, safeFilename);
  }, [contentKey, prepared, safeFilename]);

  const shareSupported = useMemo(() => {
    if (!pdfFile) return false;
    return canSharePdfFile(pdfFile);
  }, [pdfFile]);

  const showIOSGuide = useMemo(() => shareSupported && isIOSLike(), [shareSupported]);

  const isReady = Boolean(pdfFile && prepared && prepared.key === contentKey && !preparing);

  const handleDownloadFallback = () => {
    if (!prepared || prepared.key !== contentKey) return;
    try {
      downloadPdfBlob(prepared.blob, safeFilename);
      setShareFailedCanDownload(false);
      setErrorMsg(null);
      setResultInfo({
        action: 'downloaded',
        filename: safeFilename,
        byteSize: prepared.byteSize,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'PDFのダウンロードに失敗しました。',
      );
    }
  };

  // Single unified 「PDFを出力」 handler.
  // Calls navigator.share() synchronously when supported to preserve Safari/iOS user activation.
  const handleOutput = () => {
    if (!isReady || !prepared || !pdfFile || sharing) return;

    setErrorMsg(null);
    setShareFailedCanDownload(false);
    setResultInfo(null);

    if (shareSupported) {
      setSharing(true);
      const targetName = pdfFile.name;
      const targetSize = prepared.byteSize;
      sharePdfFile(pdfFile).then((res) => {
        setSharing(false);
        if (res.status === 'shared') {
          setResultInfo({
            action: 'shared',
            filename: targetName,
            byteSize: targetSize,
          });
        } else if (res.status === 'cancelled') {
          // Cancellation is a normal user action: do NOT show error or force download.
        } else if (res.status === 'unsupported') {
          setErrorMsg('この環境では共有機能でPDFを出力できませんでした。下のボタンからダウンロードできます。');
          setShareFailedCanDownload(true);
        } else {
          setErrorMsg('共有画面の起動または共有に失敗しました。下のボタンからダウンロードして保存できます。');
          setShareFailedCanDownload(true);
        }
      });
      return;
    }

    handleDownloadFallback();
  };

  return (
    <div className="flex min-h-dvh flex-col bg-[#F5F6F7] text-[#111827]">
      <SubHeader title="PDF出力設定" onBack={onBack} backLabel="一覧" />

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-5 sm:px-6 sm:py-8">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
          {/* Pages Preview Column */}
          <section className="rounded-2xl border border-[#E2E5E9] bg-white p-5 lg:col-span-5">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#111827]">出力対象ページ</h2>
              <span className="text-xs text-[#6B7280] tabular-nums">全 {pages.length} ページ</span>
            </div>

            <div className="mt-4 flex gap-3 overflow-x-auto pb-2 lg:grid lg:grid-cols-3 lg:overflow-visible lg:pb-0">
              {pages.map((page, index) => (
                <div
                  key={page.id}
                  className="flex w-24 shrink-0 flex-col overflow-hidden rounded-xl border border-[#E2E5E9] bg-[#F9FAFB] lg:w-auto"
                >
                  <div className="aspect-[3/4] w-full bg-white p-1">
                    <img
                      src={page.thumbnailUrl}
                      alt={`${index + 1}ページ目`}
                      className="h-full w-full object-contain"
                    />
                  </div>
                  <span className="border-t border-[#E2E5E9] py-1 text-center text-[11px] font-medium text-[#4B5563] tabular-nums">
                    {index + 1}
                  </span>
                </div>
              ))}
            </div>

            <p className="mt-3 text-xs leading-relaxed text-[#6B7280]">
              各ページの縦横比を維持したまま配置し、向きに応じて縦向き・横向きを自動で設定します。
            </p>
          </section>

          {/* Settings Form Column */}
          <section className="flex flex-col gap-5 rounded-2xl border border-[#E2E5E9] bg-white p-5 lg:col-span-7">
            {/* Filename */}
            <div>
              <label htmlFor="pdf-filename" className="block text-sm font-semibold text-[#111827]">
                ファイル名
              </label>
              <input
                id="pdf-filename"
                type="text"
                value={options.filename}
                onChange={(e) => onChangeOptions({...options, filename: e.target.value})}
                placeholder="scan_YYYYMMDD_HHmmss.pdf"
                className="mt-2 min-h-[46px] w-full rounded-xl border border-[#D1D5DB] bg-white px-3.5 text-sm text-[#111827] focus:border-[#0F6B56] focus:outline-none focus:ring-2 focus:ring-[#0F6B56]/25"
              />
              <p className="mt-1.5 text-xs text-[#6B7280] tabular-nums">
                出力名：{safeFilename}
                {isReady && prepared ? `（約 ${formatBytes(prepared.byteSize)}）` : ''}
              </p>
            </div>

            {/* Paper Size */}
            <div>
              <p className="text-sm font-semibold text-[#111827]">用紙サイズ</p>
              <div
                className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3"
                role="group"
                aria-label="用紙サイズ"
              >
                {PAPER_OPTIONS.map((size) => (
                  <button
                    key={size}
                    type="button"
                    aria-pressed={options.paperSize === size}
                    onClick={() => onChangeOptions({...options, paperSize: size})}
                    className={`min-h-[44px] rounded-xl border px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                      options.paperSize === size
                        ? 'border-[#0F6B56] bg-[#ECF5F2] text-[#0B5242]'
                        : 'border-[#E2E5E9] bg-white text-[#374151] hover:bg-[#F9FAFB]'
                    }`}
                  >
                    {PDF_PAPER_LABELS[size]}
                  </button>
                ))}
              </div>
            </div>

            {/* Margin */}
            <div>
              <p className="text-sm font-semibold text-[#111827]">余白</p>
              <div
                className="mt-2 grid grid-cols-3 gap-2"
                role="group"
                aria-label="余白"
              >
                {MARGIN_OPTIONS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={options.marginMm === m}
                    onClick={() => onChangeOptions({...options, marginMm: m})}
                    className={`min-h-[44px] rounded-xl border px-3 text-xs font-medium transition-colors whitespace-nowrap tabular-nums ${
                      options.marginMm === m
                        ? 'border-[#0F6B56] bg-[#ECF5F2] text-[#0B5242]'
                        : 'border-[#E2E5E9] bg-white text-[#374151] hover:bg-[#F9FAFB]'
                    }`}
                  >
                    {PDF_MARGIN_LABELS[m]}
                  </button>
                ))}
              </div>
            </div>

            {/* Quality */}
            <div>
              <p className="text-sm font-semibold text-[#111827]">画質</p>
              <div className="mt-2 flex flex-col gap-2" role="group" aria-label="画質">
                {QUALITY_OPTIONS.map((q) => {
                  const info = PDF_QUALITY_LABELS[q];
                  const active = options.quality === q;
                  return (
                    <button
                      key={q}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onChangeOptions({...options, quality: q})}
                      className={`flex min-h-[52px] items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-left transition-colors ${
                        active
                          ? 'border-[#0F6B56] bg-[#ECF5F2] text-[#0B5242]'
                          : 'border-[#E2E5E9] bg-white text-[#374151] hover:bg-[#F9FAFB]'
                      }`}
                    >
                      <span className="shrink-0 text-sm font-medium">{info.label}</span>
                      <span className="text-right text-xs text-[#6B7280]">{info.desc}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Feedback banners */}
            {errorMsg && (
              <div
                role="alert"
                className="flex flex-col gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs leading-relaxed text-red-900"
              >
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
                  <span>{errorMsg}</span>
                </div>
                {shareFailedCanDownload ? (
                  <button
                    type="button"
                    onClick={handleDownloadFallback}
                    className="flex min-h-[42px] items-center justify-center gap-1.5 self-start rounded-lg border border-red-300 bg-white px-3.5 text-xs font-semibold text-red-800 hover:bg-red-100"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    ダウンロードで保存する
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setRetryToken((t) => t + 1)}
                    className="flex min-h-[40px] items-center justify-center gap-1.5 self-start rounded-lg border border-red-300 bg-white px-3 text-xs font-semibold text-red-800 hover:bg-red-100"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    PDFを再生成
                  </button>
                )}
              </div>
            )}

            {resultInfo && (
              <div
                role="status"
                className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-[#ECF5F2] px-4 py-3 text-xs leading-relaxed text-[#0B5242]"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0F6B56]" aria-hidden="true" />
                <span className="tabular-nums">
                  {resultInfo.action === 'downloaded'
                    ? `「${resultInfo.filename}」（${formatBytes(resultInfo.byteSize)}）のダウンロードを開始しました。`
                    : `「${resultInfo.filename}」（${formatBytes(resultInfo.byteSize)}）を共有メニューへ渡しました。`}
                </span>
              </div>
            )}

            {/* Single Unified PDF Output Button */}
            <div className="flex flex-col gap-2 pt-1">
              <button
                type="button"
                disabled={!isReady || sharing || pages.length === 0}
                onClick={handleOutput}
                className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-[#0F6B56] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#0B5242] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {preparing || sharing ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <FileOutput className="h-4 w-4" aria-hidden="true" />
                )}
                <span>
                  {preparing && progress
                    ? `PDFを準備中（${progress.current}/${progress.total}）…`
                    : sharing
                      ? '共有画面を開いています…'
                      : 'PDFを出力'}
                </span>
              </button>

              {showIOSGuide && (
                <p className="text-center text-xs leading-relaxed text-[#4B5563]">
                  端末に保存する場合は、共有画面の『ファイルに保存』を選択してください。
                </p>
              )}
            </div>

            <p className="text-center text-xs text-[#6B7280]">
              PDFの生成はすべてお使いの端末内で完結し、外部サーバーへ送信されることはありません。
            </p>
          </section>
        </div>
      </main>
    </div>
  );
};
