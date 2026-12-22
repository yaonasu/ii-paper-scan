import React, {useMemo, useState} from 'react';
import {AlertCircle, CheckCircle2, Download, Loader2, Share2} from 'lucide-react';
import {SubHeader} from '@/src/components/SubHeader';
import type {
  PdfExportOptions,
  PdfMarginMm,
  PdfPaperSize,
  PdfQuality,
  ScanPage,
} from '@/src/types';
import {
  buildDefaultPdfFilename,
  formatBytes,
  PDF_MARGIN_LABELS,
  PDF_PAPER_LABELS,
  PDF_QUALITY_LABELS,
  sanitizePdfFilename,
} from '@/src/utils/format';
import {
  canSharePdf,
  downloadPdfBlob,
  generatePdf,
  sharePdfBlob,
} from '@/src/utils/pdf';

interface ExportScreenProps {
  pages: ScanPage[];
  onBack: () => void;
}

const PAPER_OPTIONS: PdfPaperSize[] = ['fit', 'a4', 'a5', 'b4', 'b5'];
const MARGIN_OPTIONS: PdfMarginMm[] = [0, 5, 10];
const QUALITY_OPTIONS: PdfQuality[] = ['high', 'standard', 'compact'];

export const ExportScreen: React.FC<ExportScreenProps> = ({pages, onBack}) => {
  const [options, setOptions] = useState<PdfExportOptions>(() => ({
    filename: buildDefaultPdfFilename(),
    paperSize: 'a4',
    marginMm: 0,
    quality: 'standard',
  }));
  const [generating, setGenerating] = useState(false);
  const [progress, setProgress] = useState<{current: number; total: number} | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [resultInfo, setResultInfo] = useState<{
    action: 'saved' | 'shared';
    filename: string;
    byteSize: number;
  } | null>(null);

  const shareSupported = useMemo(() => canSharePdf(), []);

  const handleExport = async (mode: 'save' | 'share') => {
    if (pages.length === 0) {
      setErrorMsg('出力するページがありません。');
      return;
    }

    setGenerating(true);
    setErrorMsg(null);
    setResultInfo(null);
    setProgress({current: 0, total: pages.length});

    try {
      const pdf = await generatePdf(pages, options, (current, total) => {
        setProgress({current, total});
      });

      if (mode === 'share') {
        const status = await sharePdfBlob(pdf.blob, pdf.filename);
        if (status === 'shared') {
          setResultInfo({
            action: 'shared',
            filename: pdf.filename,
            byteSize: pdf.byteSize,
          });
        }
      } else {
        downloadPdfBlob(pdf.blob, pdf.filename);
        setResultInfo({
          action: 'saved',
          filename: pdf.filename,
          byteSize: pdf.byteSize,
        });
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'PDFの生成または保存に失敗しました。画質を「サイズ優先」にして再度お試しください。',
      );
    } finally {
      setGenerating(false);
      setProgress(null);
    }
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
                onChange={(e) => setOptions((prev) => ({...prev, filename: e.target.value}))}
                placeholder="scan_YYYYMMDD_HHmmss.pdf"
                className="mt-2 min-h-[46px] w-full rounded-xl border border-[#D1D5DB] bg-white px-3.5 text-sm text-[#111827] focus:border-[#0F6B56] focus:outline-none focus:ring-2 focus:ring-[#0F6B56]/25"
              />
              <p className="mt-1.5 text-xs text-[#6B7280] tabular-nums">
                保存名：{sanitizePdfFilename(options.filename)}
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
                    onClick={() => setOptions((prev) => ({...prev, paperSize: size}))}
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
                    onClick={() => setOptions((prev) => ({...prev, marginMm: m}))}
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
                      onClick={() => setOptions((prev) => ({...prev, quality: q}))}
                      className={`flex min-h-[52px] items-center justify-between rounded-xl border px-4 py-2.5 text-left transition-colors ${
                        active
                          ? 'border-[#0F6B56] bg-[#ECF5F2] text-[#0B5242]'
                          : 'border-[#E2E5E9] bg-white text-[#374151] hover:bg-[#F9FAFB]'
                      }`}
                    >
                      <span className="text-sm font-medium">{info.label}</span>
                      <span className="text-xs text-[#6B7280]">{info.desc}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Feedback banners */}
            {errorMsg && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs leading-relaxed text-red-900"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
                <span>{errorMsg}</span>
              </div>
            )}

            {resultInfo && (
              <div
                role="status"
                className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-[#ECF5F2] px-4 py-3 text-xs leading-relaxed text-[#0B5242]"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0F6B56]" aria-hidden="true" />
                <span className="tabular-nums">
                  {resultInfo.action === 'saved'
                    ? `「${resultInfo.filename}」（${formatBytes(resultInfo.byteSize)}）を端末に保存しました。`
                    : `「${resultInfo.filename}」（${formatBytes(resultInfo.byteSize)}）を共有しました。`}
                </span>
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex flex-col gap-2.5 pt-1 sm:flex-row">
              <button
                type="button"
                disabled={generating || pages.length === 0}
                onClick={() => handleExport('save')}
                className="flex min-h-[52px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#0F6B56] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#0B5242] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {generating ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Download className="h-4 w-4" aria-hidden="true" />
                )}
                <span>
                  {generating && progress
                    ? `PDF生成中（${progress.current}/${progress.total}）`
                    : 'PDFを保存'}
                </span>
              </button>

              {shareSupported && (
                <button
                  type="button"
                  disabled={generating || pages.length === 0}
                  onClick={() => handleExport('share')}
                  className="flex min-h-[52px] items-center justify-center gap-2 rounded-xl border border-[#D1D5DB] bg-white px-5 text-sm font-semibold text-[#111827] transition-colors hover:bg-[#F3F4F6] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Share2 className="h-4 w-4" aria-hidden="true" />
                  <span>PDFを共有</span>
                </button>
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
