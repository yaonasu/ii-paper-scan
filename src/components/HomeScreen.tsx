import React, {useRef} from 'react';
import {
  Camera,
  ChevronRight,
  FileDown,
  ImagePlus,
  Layers,
  Settings,
  ShieldCheck,
} from 'lucide-react';
import type {OpenCVStatus, ScanPage} from '@/src/types';

interface HomeScreenProps {
  pages: ScanPage[];
  opencvStatus: OpenCVStatus;
  onStartCamera: () => void;
  onPickFile: (file: File) => void;
  onOpenPages: () => void;
  onOpenExport: () => void;
  onOpenSettings: (section?: 'license') => void;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  pages,
  opencvStatus,
  onStartCamera,
  onPickFile,
  onOpenPages,
  onOpenExport,
  onOpenSettings,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) onPickFile(file);
  };

  return (
    <div className="flex min-h-dvh flex-col bg-[#F5F6F7] text-[#111827]">
      {/* Compact single-row top bar */}
      <header className="sticky top-0 z-30 border-b border-[#E2E5E9] bg-white/95 backdrop-blur-md pt-safe">
        <div className="mx-auto flex h-[56px] w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-2.5 shrink-0">
            <img
              src="./pwa-192x192.png"
              alt="ii-paper-scan"
              className="h-7 w-7 object-contain"
            />
            <span className="text-lg font-bold tracking-tight text-[#111827] whitespace-nowrap">
              ii-paper-scan
            </span>
          </div>

          <button
            type="button"
            onClick={() => onOpenSettings()}
            aria-label="設定・アプリ情報"
            className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl px-2.5 text-sm font-medium text-[#374151] transition-colors hover:bg-[#F3F4F6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F6B56] whitespace-nowrap"
          >
            <Settings className="h-5 w-5" aria-hidden="true" />
            <span className="hidden sm:inline">設定・情報</span>
          </button>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-4 py-6 sm:px-6 sm:py-10">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start lg:gap-8">
          {/* Primary Action Column */}
          <section className="flex flex-col gap-5 lg:col-span-6">
            <h1
              className="text-2xl font-bold leading-snug tracking-tight text-[#111827] sm:text-3xl"
              style={{textWrap: 'balance'}}
            >
              撮影した書類画像を PDF に変換する
            </h1>

            {/* Quiet unboxed concept line */}
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#6B7280]">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#0F6B56]" aria-hidden="true" />
              <span>完全ローカル処理</span>
              <span aria-hidden="true">·</span>
              <span>無料・広告なし</span>
              <span aria-hidden="true">·</span>
              <span>アカウント不要</span>
              <span aria-hidden="true">·</span>
              <span>外部送信なし</span>
            </div>

            <div className="flex flex-col gap-3">
              <button
                type="button"
                onClick={onStartCamera}
                className="flex min-h-[60px] w-full items-center justify-between rounded-2xl bg-[#0F6B56] px-5 py-4 text-left text-white shadow-sm transition-colors hover:bg-[#0B5242] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F6B56] focus-visible:ring-offset-2"
              >
                <span className="flex items-center gap-3.5">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15">
                    <Camera className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span className="block text-base font-semibold">カメラで撮影</span>
                </span>
                <ChevronRight className="h-5 w-5 text-emerald-100" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex min-h-[56px] w-full items-center justify-between rounded-2xl border border-[#D8DCE1] bg-white px-5 py-3.5 text-left text-[#111827] transition-colors hover:bg-[#F9FAFB] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F6B56] focus-visible:ring-offset-2"
              >
                <span className="flex items-center gap-3.5">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#ECF5F2] text-[#0F6B56]">
                    <ImagePlus className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span className="block text-sm font-semibold">画像ファイルから読み込み</span>
                </span>
                <ChevronRight className="h-5 w-5 text-[#9CA3AF]" aria-hidden="true" />
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="sr-only"
                aria-label="画像ファイルを選択"
              />
            </div>

            {opencvStatus.state === 'error' && (
              <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-900">
                画像処理エンジンの読み込みに失敗しました：{opencvStatus.error}
              </p>
            )}
          </section>

          {/* Working Draft Pages Panel */}
          <section className="rounded-2xl border border-[#E2E5E9] bg-white p-5 lg:col-span-6">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[#111827]">編集中のページ</h2>
                {pages.length > 0 && (
                  <p className="mt-0.5 text-xs text-[#6B7280] tabular-nums">
                    {pages.length} ページを保持中（メモリ内）
                  </p>
                )}
              </div>
              {pages.length > 0 && (
                <button
                  type="button"
                  onClick={onOpenPages}
                  className="min-h-[44px] rounded-xl px-3 text-sm font-medium text-[#0F6B56] transition-colors hover:bg-[#ECF5F2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F6B56] whitespace-nowrap"
                >
                  一覧を開く
                </button>
              )}
            </div>

            {pages.length === 0 ? (
              <div className="mt-5 flex flex-col items-center justify-center rounded-xl border border-dashed border-[#D8DCE1] bg-[#F9FAFB] px-4 py-10 text-center">
                <Layers className="h-8 w-8 text-[#9CA3AF]" aria-hidden="true" />
                <p className="mt-3 text-sm font-medium text-[#374151]">
                  書類を撮影するとここに並びます
                </p>
                <p className="mt-1 text-xs leading-relaxed text-[#6B7280]">
                  複数ページをまとめて1つのPDFとして保存・共有できます。
                </p>
              </div>
            ) : (
              <>
                <div className="mt-4 grid grid-cols-3 gap-3 sm:grid-cols-4">
                  {pages.slice(0, 8).map((page, index) => (
                    <button
                      key={page.id}
                      type="button"
                      onClick={onOpenPages}
                      className="group relative flex flex-col overflow-hidden rounded-xl border border-[#E2E5E9] bg-[#F9FAFB] transition-colors hover:border-[#0F6B56] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F6B56]"
                      aria-label={`${index + 1}ページ目を確認`}
                    >
                      <div className="aspect-[3/4] w-full overflow-hidden bg-white p-1">
                        <img
                          src={page.thumbnailUrl}
                          alt={`スキャン済み ${index + 1}ページ目`}
                          className="h-full w-full object-contain"
                        />
                      </div>
                      <div className="border-t border-[#E2E5E9] bg-white py-1 text-center text-xs font-medium text-[#374151] tabular-nums">
                        {index + 1}
                      </div>
                    </button>
                  ))}
                </div>

                {pages.length > 8 && (
                  <p className="mt-2.5 text-right text-xs text-[#6B7280] tabular-nums">
                    ほか {pages.length - 8} ページ
                  </p>
                )}

                <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={onOpenPages}
                    className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-[#D1D5DB] bg-white px-4 text-sm font-medium text-[#111827] transition-colors hover:bg-[#F3F4F6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F6B56] whitespace-nowrap"
                  >
                    <Layers className="h-4 w-4" aria-hidden="true" />
                    ページ管理
                  </button>
                  <button
                    type="button"
                    onClick={onOpenExport}
                    className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#111827] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#1F2937] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F6B56] whitespace-nowrap"
                  >
                    <FileDown className="h-4 w-4" aria-hidden="true" />
                    PDF出力へ
                  </button>
                </div>
              </>
            )}
          </section>
        </div>
      </main>

      <footer className="border-t border-[#E2E5E9] bg-white pb-safe">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3.5 text-xs text-[#6B7280] sm:px-6">
          <span>八百茄子</span>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => onOpenSettings()}
              className="min-h-[36px] underline-offset-4 hover:text-[#111827] hover:underline whitespace-nowrap"
            >
              設定・アプリ情報
            </button>
            <button
              type="button"
              onClick={() => onOpenSettings('license')}
              className="min-h-[36px] underline-offset-4 hover:text-[#111827] hover:underline whitespace-nowrap"
            >
              ライセンス情報
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
