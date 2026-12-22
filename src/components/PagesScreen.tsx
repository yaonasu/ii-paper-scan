import React, {useEffect, useRef, useState} from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Crop,
  FileDown,
  ImagePlus,
  Pencil,
  Trash2,
  X,
} from 'lucide-react';
import {ConfirmDialog} from '@/src/components/ConfirmDialog';
import {SubHeader} from '@/src/components/SubHeader';
import type {ScanPage} from '@/src/types';
import {ENHANCE_MODE_LABELS, formatBytes} from '@/src/utils/format';

interface PagesScreenProps {
  pages: ScanPage[];
  onAddCamera: () => void;
  onAddFile: (file: File) => void;
  onMovePage: (index: number, direction: -1 | 1) => void;
  onDeletePage: (id: string) => void;
  onClearAll: () => void;
  onReEditEnhance: (id: string) => void;
  onReEditCrop: (id: string) => void;
  onOpenExport: () => void;
  onBack: () => void;
}

export const PagesScreen: React.FC<PagesScreenProps> = ({
  pages,
  onAddCamera,
  onAddFile,
  onMovePage,
  onDeletePage,
  onClearAll,
  onReEditEnhance,
  onReEditCrop,
  onOpenExport,
  onBack,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [previewPage, setPreviewPage] = useState<ScanPage | null>(null);
  const [previewBlobUrl, setPreviewBlobUrl] = useState<string | null>(null);

  // Manage full-res preview Object URL cleanly
  useEffect(() => {
    if (!previewPage) {
      setPreviewBlobUrl(null);
      return;
    }
    const url = URL.createObjectURL(previewPage.processedBlob);
    setPreviewBlobUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [previewPage]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) onAddFile(file);
  };

  return (
    <div className="flex min-h-dvh flex-col bg-[#F5F6F7] text-[#111827]">
      <SubHeader
        title={`ページ一覧（${pages.length}）`}
        onBack={onBack}
        backLabel="ホーム"
        right={
          pages.length > 0 ? (
            <button
              type="button"
              onClick={() => setConfirmClearOpen(true)}
              className="min-h-[40px] rounded-lg px-2.5 text-xs font-medium text-red-700 transition-colors hover:bg-red-50 whitespace-nowrap"
            >
              全削除
            </button>
          ) : null
        }
      />

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 sm:px-6">
        {pages.length === 0 ? (
          <div className="mx-auto mt-10 flex max-w-sm flex-col items-center rounded-2xl border border-dashed border-[#D1D5DB] bg-white px-6 py-12 text-center">
            <p className="text-base font-semibold text-[#111827]">ページがありません</p>
            <p className="mt-2 text-sm leading-relaxed text-[#6B7280]">
              カメラで撮影するか、端末内の画像ファイルを読み込んで追加してください。
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {pages.map((page, index) => (
              <article
                key={page.id}
                className="flex flex-col overflow-hidden rounded-2xl border border-[#E2E5E9] bg-white"
              >
                <button
                  type="button"
                  onClick={() => setPreviewPage(page)}
                  className="relative flex aspect-[4/5] w-full items-center justify-center bg-[#F3F4F6] p-3 transition-colors hover:bg-[#EBEEF1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0F6B56]"
                  aria-label={`${index + 1}ページ目を拡大プレビュー`}
                >
                  <img
                    src={page.thumbnailUrl}
                    alt={`${index + 1}ページ目`}
                    className="max-h-full max-w-full rounded-sm object-contain shadow-sm"
                  />
                </button>

                <div className="flex flex-col gap-3 border-t border-[#E2E5E9] p-3.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <h2 className="text-sm font-semibold text-[#111827] tabular-nums">
                      {index + 1} / {pages.length} ページ
                    </h2>
                    <span className="truncate text-xs text-[#6B7280] tabular-nums">
                      {ENHANCE_MODE_LABELS[page.enhance.mode]} · {formatBytes(page.processedBlob.size)}
                    </span>
                  </div>

                  {/* Reorder + Edit + Delete Controls */}
                  <div className="grid grid-cols-5 gap-1.5">
                    <button
                      type="button"
                      disabled={index === 0}
                      onClick={() => onMovePage(index, -1)}
                      aria-label={`${index + 1}ページ目を前へ移動`}
                      className="flex min-h-[42px] items-center justify-center rounded-xl border border-[#E2E5E9] text-[#374151] transition-colors hover:bg-[#F3F4F6] disabled:opacity-30"
                    >
                      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={index === pages.length - 1}
                      onClick={() => onMovePage(index, 1)}
                      aria-label={`${index + 1}ページ目を次へ移動`}
                      className="flex min-h-[42px] items-center justify-center rounded-xl border border-[#E2E5E9] text-[#374151] transition-colors hover:bg-[#F3F4F6] disabled:opacity-30"
                    >
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onReEditCrop(page.id)}
                      aria-label={`${index + 1}ページ目の四隅を再調整`}
                      title="四隅調整"
                      className="flex min-h-[42px] items-center justify-center rounded-xl border border-[#E2E5E9] text-[#374151] transition-colors hover:bg-[#F3F4F6]"
                    >
                      <Crop className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onReEditEnhance(page.id)}
                      aria-label={`${index + 1}ページ目を画像補正`}
                      title="画像補正"
                      className="flex min-h-[42px] items-center justify-center rounded-xl border border-[#E2E5E9] text-[#0F6B56] transition-colors hover:bg-[#ECF5F2]"
                    >
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTargetId(page.id)}
                      aria-label={`${index + 1}ページ目を削除`}
                      title="削除"
                      className="flex min-h-[42px] items-center justify-center rounded-xl border border-[#E2E5E9] text-red-700 transition-colors hover:bg-red-50"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </main>

      {/* Sticky Bottom Thumb Action Bar */}
      <div className="sticky bottom-0 z-20 border-t border-[#E2E5E9] bg-white/95 px-4 py-3 backdrop-blur-md pb-safe">
        <div className="mx-auto flex w-full max-w-6xl items-center gap-2.5">
          <button
            type="button"
            onClick={onAddCamera}
            className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-[#D1D5DB] bg-white px-3.5 text-sm font-medium text-[#111827] transition-colors hover:bg-[#F3F4F6] whitespace-nowrap"
          >
            <Camera className="h-4 w-4" aria-hidden="true" />
            <span>撮影追加</span>
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-[#D1D5DB] bg-white px-3.5 text-sm font-medium text-[#111827] transition-colors hover:bg-[#F3F4F6] whitespace-nowrap"
          >
            <ImagePlus className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">画像追加</span>
            <span className="sm:hidden">読込</span>
          </button>
          <button
            type="button"
            disabled={pages.length === 0}
            onClick={onOpenExport}
            className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#0F6B56] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#0B5242] disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
          >
            <FileDown className="h-4 w-4" aria-hidden="true" />
            <span>PDF出力へ</span>
          </button>
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileChange}
        className="sr-only"
      />

      {/* Fullscreen Preview Modal */}
      {previewPage && previewBlobUrl && (
        <div
          className="fixed inset-0 z-50 flex flex-col bg-black/95 text-white"
          role="dialog"
          aria-modal="true"
          aria-label="ページプレビュー"
        >
          <div className="flex h-[52px] items-center justify-between px-4 pt-safe">
            <span className="text-sm font-medium tabular-nums">
              {pages.findIndex((p) => p.id === previewPage.id) + 1} / {pages.length} ページ ·{' '}
              {previewPage.processedWidth}×{previewPage.processedHeight} px
            </span>
            <button
              type="button"
              onClick={() => setPreviewPage(null)}
              aria-label="プレビューを閉じる"
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl hover:bg-white/10"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
          <div className="flex min-h-0 flex-1 items-center justify-center p-4 pb-safe">
            <img
              src={previewBlobUrl}
              alt="拡大プレビュー"
              className="max-h-full max-w-full object-contain"
            />
          </div>
        </div>
      )}

      <ConfirmDialog
        open={deleteTargetId !== null}
        title="このページを削除しますか？"
        description="削除したページは元に戻せません。"
        confirmLabel="削除する"
        danger
        onConfirm={() => {
          if (deleteTargetId) onDeletePage(deleteTargetId);
          setDeleteTargetId(null);
        }}
        onCancel={() => setDeleteTargetId(null)}
      />

      <ConfirmDialog
        open={confirmClearOpen}
        title="保存データをすべて削除しますか？"
        description={`全ページ（${pages.length} ページ）と端末内の保存済み作業データを削除します。この操作は取り消せません。`}
        confirmLabel="すべて削除"
        danger
        onConfirm={() => {
          onClearAll();
          setConfirmClearOpen(false);
        }}
        onCancel={() => setConfirmClearOpen(false)}
      />
    </div>
  );
};
