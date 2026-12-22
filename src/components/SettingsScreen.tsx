import React, {useEffect, useRef, useState} from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {ConfirmDialog} from '@/src/components/ConfirmDialog';
import {SubHeader} from '@/src/components/SubHeader';
import APP_LICENSE_TEXT from '@/LICENSE?raw';
import {THIRD_PARTY_LICENSES} from '@/src/data/licenses';
import {useOfflineStatus} from '@/src/hooks/useOfflineStatus';
import {usePWAInstall} from '@/src/hooks/usePWAInstall';
import type {ScanPage} from '@/src/types';
import {formatBytes} from '@/src/utils/format';
import type {StorageStatus} from '@/src/utils/storage';

interface SettingsScreenProps {
  pages: ScanPage[];
  hasDraft: boolean;
  autoSaveEnabled: boolean;
  storageStatus: StorageStatus;
  pendingDeleteAction: 'clear' | 'disable' | null;
  initialSection?: 'license';
  updateAvailable: boolean;
  onApplyUpdate: () => void;
  onToggleAutoSave: (nextEnabled: boolean) => void;
  onRetrySave: () => void;
  onRetryDelete: () => void;
  onClearAll: () => void;
  onBack: () => void;
}

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  pages,
  hasDraft,
  autoSaveEnabled,
  storageStatus,
  pendingDeleteAction,
  initialSection,
  updateAvailable,
  onApplyUpdate,
  onToggleAutoSave,
  onRetrySave,
  onRetryDelete,
  onClearAll,
  onBack,
}) => {
  const {isInstallable, isInstalled, isIOS, isAndroid, install} = usePWAInstall();
  const offlineInfo = useOfflineStatus();
  const [expandedLib, setExpandedLib] = useState<string | null>(null);
  const [appLicenseExpanded, setAppLicenseExpanded] = useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [confirmDisableAutoSaveOpen, setConfirmDisableAutoSaveOpen] = useState(false);
  const licenseSectionRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (initialSection === 'license' && licenseSectionRef.current) {
      licenseSectionRef.current.scrollIntoView({behavior: 'smooth', block: 'start'});
    }
  }, [initialSection]);

  const totalBlobBytes = pages.reduce(
    (sum, p) => sum + p.originalBlob.size + p.warpedBlob.size + p.processedBlob.size,
    0,
  );
  const canClearData =
    pages.length > 0 ||
    hasDraft ||
    storageStatus.savedPageCount > 0 ||
    storageStatus.hasSavedDraft ||
    storageStatus.savedBytes > 0 ||
    storageStatus.categories.pdfOptions.state === 'saved' ||
    Boolean(storageStatus.deleteErrorMessage);

  const autoSaveStatusLabel = (() => {
    if (storageStatus.deleteErrorMessage) return '削除に失敗（残存の可能性あり）';
    if (storageStatus.hydration === 'unavailable') return '自動保存未対応（メモリ内のみ）';
    if (storageStatus.writesPaused) return '自動保存一時停止（復元失敗・保護中）';
    if (!autoSaveEnabled) return '自動保存オフ（メモリ内のみ）';
    switch (storageStatus.state) {
      case 'saving':
        return '保存中…';
      case 'saved':
        return '端末内に保存済み';
      case 'error':
        return '一部の保存に失敗しました';
      case 'loading':
        return '読み込み中…';
      default:
        return '自動保存オン（保存データなし）';
    }
  })();

  const hasUnsavedRisk =
    (pages.length > 0 || hasDraft) &&
    (!autoSaveEnabled ||
      storageStatus.writesPaused ||
      storageStatus.state === 'error' ||
      storageStatus.state === 'unavailable' ||
      storageStatus.state === 'saving');

  const categoryBadge = (label: string, cat: StorageStatus['categories']['pages']) => {
    const text =
      cat.state === 'error'
        ? '失敗'
        : cat.state === 'saving' || cat.dirty
          ? '未完了'
          : cat.state === 'saved'
            ? '済'
            : '—';
    const cls =
      cat.state === 'error'
        ? 'text-red-700 font-semibold'
        : cat.state === 'saving' || cat.dirty
          ? 'text-amber-700 font-medium'
          : cat.state === 'saved'
            ? 'text-[#0B5242] font-medium'
            : 'text-[#6B7280]';
    return (
      <span className="inline-flex items-center gap-1">
        <span className="text-[#6B7280]">{label}:</span>
        <span className={cls}>{text}</span>
      </span>
    );
  };

  return (
    <div className="flex min-h-dvh flex-col bg-[#F5F6F7] text-[#111827]">
      <SubHeader title="設定・アプリ情報" onBack={onBack} backLabel="ホーム" />

      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 px-4 py-5 sm:px-6 sm:py-8">
        {/* PWA Installation */}
        <section className="rounded-2xl border border-[#E2E5E9] bg-white p-5">
          <h2 className="text-base font-semibold text-[#111827]">アプリとしてインストール（PWA）</h2>
          <p className="mt-1.5 text-sm leading-relaxed text-[#4B5563]">
            ホーム画面に追加すると、オフライン環境でも通常のアプリと同じように素早く起動できます。
          </p>

          {isInstalled ? (
            <p className="mt-4 rounded-xl bg-[#ECF5F2] px-4 py-3 text-sm font-medium text-[#0B5242]">
              この端末にインストール済みです（スタンドアロン表示）。
            </p>
          ) : isInstallable ? (
            <button
              type="button"
              onClick={install}
              className="mt-4 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#0F6B56] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#0B5242] sm:w-auto"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              ホーム画面にインストール
            </button>
          ) : isIOS ? (
            <div className="mt-4 rounded-xl bg-[#F3F4F6] px-4 py-3 text-xs leading-relaxed text-[#374151]">
              <p className="font-semibold text-[#111827]">iPhone / iPad での追加手順</p>
              <ol className="mt-1.5 list-decimal space-y-1 pl-4">
                <li>Safari の画面下部にある「共有」ボタンをタップします。</li>
                <li>「ホーム画面に追加」を選択して「追加」をタップします。</li>
              </ol>
            </div>
          ) : isAndroid ? (
            <div className="mt-4 rounded-xl bg-[#F3F4F6] px-4 py-3 text-xs leading-relaxed text-[#374151]">
              <p className="font-semibold text-[#111827]">Android Chrome での追加手順</p>
              <ol className="mt-1.5 list-decimal space-y-1 pl-4">
                <li>画面右上のメニュー（︙）をタップします。</li>
                <li>「ホーム画面に追加」または「アプリをインストール」を選択します。</li>
              </ol>
            </div>
          ) : (
            <p className="mt-4 rounded-xl bg-[#F3F4F6] px-4 py-3 text-xs leading-relaxed text-[#4B5563]">
              Chrome / Edge などの対応ブラウザでは、アドレスバーのインストールアイコンからデスクトップアプリとして追加できます。
            </p>
          )}

          {updateAvailable && (
            <div className="mt-4 flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs leading-relaxed text-amber-900">
                {hasUnsavedRisk
                  ? '新しいバージョンが利用可能です。未保存の作業データは更新時に失われるため、PDF出力後の更新をおすすめします。'
                  : autoSaveEnabled && (pages.length > 0 || hasDraft)
                    ? '新しいバージョンが利用可能です。更新時はページを再読み込みします（保存済みの作業データは次回起動時に復元されます）。'
                    : '新しいバージョンが利用可能です。更新するとページが再読み込みされます。'}
              </p>
              <button
                type="button"
                onClick={onApplyUpdate}
                className="flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-amber-700 px-3.5 text-xs font-semibold text-white hover:bg-amber-800 whitespace-nowrap"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                今すぐ更新
              </button>
            </div>
          )}
        </section>

        {/* Offline Readiness Status (Verified via actual Cache Storage contents) */}
        <section className="rounded-2xl border border-[#E2E5E9] bg-white p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[#111827]">オフライン利用準備状態</h2>
              <p className="mt-1 text-xs leading-relaxed text-[#6B7280]">
                現在表示中のアプリバージョンに必要なリソース（OpenCV.js・JS/CSS・アイコン・ライセンス文書等）がCache Storageに保存済みかを、サーバー通信を行わずにローカルで確認しています。
              </p>
            </div>
          </div>

          <div
            role="status"
            className={`mt-4 flex items-start gap-3 rounded-xl border px-4 py-3 ${
              offlineInfo.state === 'ready'
                ? 'border-emerald-200 bg-[#ECF5F2] text-[#0B5242]'
                : offlineInfo.state === 'preparing'
                  ? 'border-sky-200 bg-sky-50 text-sky-900'
                  : 'border-amber-200 bg-amber-50 text-amber-950'
            }`}
          >
            {offlineInfo.state === 'ready' ? (
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#0F6B56]" aria-hidden="true" />
            ) : offlineInfo.state === 'preparing' ? (
              <Loader2 className="mt-0.5 h-5 w-5 shrink-0 animate-spin text-sky-700" aria-hidden="true" />
            ) : (
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
            )}
            <div className="min-w-0 flex-1 text-xs leading-relaxed">
              <p className="text-sm font-semibold">{offlineInfo.label}</p>
              <p className="mt-1">{offlineInfo.detail}</p>
              <p className="mt-2 text-[11px] opacity-85 tabular-nums">
                必須リソース確認：{offlineInfo.cachedCoreCount} / {offlineInfo.totalCoreCount} 件 ·
                OpenCV.js：{offlineInfo.opencvCached ? 'キャッシュ済み' : '未確認'} ·
                Service Worker：{offlineInfo.swRegistered ? '登録済み' : '未登録'}
              </p>
              {offlineInfo.missingResources.length > 0 && offlineInfo.state !== 'ready' && (
                <p className="mt-1.5 break-all font-mono text-[10px] opacity-80">
                  未キャッシュ例：{offlineInfo.missingResources.slice(0, 5).join(', ')}
                  {offlineInfo.missingResources.length > 5
                    ? ` 他${offlineInfo.missingResources.length - 5}件`
                    : ''}
                </p>
              )}
            </div>
          </div>

          {offlineInfo.checkMessage && (
            <p
              role="status"
              className="mt-2.5 rounded-xl border border-[#E2E5E9] bg-[#F9FAFB] px-3.5 py-2.5 text-xs leading-relaxed text-[#374151]"
            >
              {offlineInfo.checkMessage}
            </p>
          )}

          {offlineInfo.state !== 'ready' && (
            <div className="mt-3">
              <button
                type="button"
                disabled={offlineInfo.checking}
                onClick={offlineInfo.recheck}
                className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[#D1D5DB] bg-white px-4 text-xs font-medium text-[#111827] transition-colors hover:bg-[#F3F4F6] disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${offlineInfo.checking ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>
                  {offlineInfo.checking ? 'キャッシュ状態を確認中…' : 'キャッシュ状態を再確認'}
                </span>
              </button>
            </div>
          )}
        </section>

        {/* Data Management */}
        <section className="rounded-2xl border border-[#E2E5E9] bg-white p-5">
          <h2 className="text-base font-semibold text-[#111827]">データ管理</h2>

          {/* Auto-save toggle */}
          <div className="mt-3 flex items-start justify-between gap-4 rounded-xl border border-[#E2E5E9] bg-[#F9FAFB] p-4">
            <div className="min-w-0 flex-1">
              <label
                htmlFor="autosave-toggle"
                className="block cursor-pointer text-sm font-semibold text-[#111827]"
              >
                作業データの自動保存
              </label>
              <p className="mt-1 text-xs leading-relaxed text-[#4B5563]">
                アプリを終了しても、次回起動時に作業を再開できます。
              </p>
            </div>
            <button
              id="autosave-toggle"
              type="button"
              role="switch"
              aria-checked={autoSaveEnabled}
              aria-label="作業データの自動保存"
              onClick={() => {
                if (autoSaveEnabled) {
                  setConfirmDisableAutoSaveOpen(true);
                } else {
                  onToggleAutoSave(true);
                }
              }}
              className={`relative mt-0.5 inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F6B56] focus-visible:ring-offset-2 ${
                autoSaveEnabled ? 'bg-[#0F6B56]' : 'bg-[#D1D5DB]'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                  autoSaveEnabled ? 'translate-x-5' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>

          {/* Storage status & saved volume */}
          <dl className="mt-3 divide-y divide-[#EEF0F2] text-xs">
            <div className="flex justify-between gap-4 py-2">
              <dt className="text-[#6B7280]">自動保存状態</dt>
              <dd
                className={`font-medium ${
                  storageStatus.state === 'error' || storageStatus.deleteErrorMessage
                    ? 'text-red-700'
                    : storageStatus.state === 'unavailable' || storageStatus.writesPaused
                      ? 'text-amber-800'
                      : 'text-[#111827]'
                }`}
              >
                {autoSaveStatusLabel}
              </dd>
            </div>
            {autoSaveEnabled && storageStatus.hydration === 'ready' && !storageStatus.writesPaused && (
              <div className="flex flex-wrap items-center justify-between gap-2 py-2">
                <dt className="text-[#6B7280]">項目別状態</dt>
                <dd className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
                  {categoryBadge('ページ', storageStatus.categories.pages)}
                  {categoryBadge('編集中', storageStatus.categories.draft)}
                  {categoryBadge('PDF設定', storageStatus.categories.pdfOptions)}
                </dd>
              </div>
            )}
            <div className="flex justify-between gap-4 py-2">
              <dt className="text-[#6B7280]">端末内保存済み</dt>
              <dd className="text-right font-medium text-[#111827] tabular-nums">
                {storageStatus.savedPageCount} ページ
                {storageStatus.hasSavedDraft ? ' ＋ 編集中1件' : ''}
                （約 {formatBytes(storageStatus.savedBytes)}）
              </dd>
            </div>
            <div className="flex justify-between gap-4 py-2">
              <dt className="text-[#6B7280]">現在の作業データ（メモリ）</dt>
              <dd className="text-right font-medium text-[#111827] tabular-nums">
                {pages.length} ページ
                {hasDraft ? ' ＋ 編集中1件' : ''}
                （画像合計 約 {formatBytes(totalBlobBytes)}）
              </dd>
            </div>
          </dl>

          {storageStatus.errorMessage && (
            <div
              role="alert"
              className="mt-3 flex flex-col gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs leading-relaxed text-red-900"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
                <span>{storageStatus.errorMessage}</span>
              </div>
              {storageStatus.deleteErrorMessage && pendingDeleteAction ? (
                <button
                  type="button"
                  onClick={onRetryDelete}
                  className="flex min-h-[36px] items-center justify-center gap-1.5 self-start rounded-lg bg-red-700 px-3 text-xs font-semibold text-white hover:bg-red-800"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  削除を再試行
                </button>
              ) : (
                storageStatus.hydration !== 'unavailable' &&
                (storageStatus.state === 'error' || storageStatus.writesPaused) && (
                  <button
                    type="button"
                    onClick={onRetrySave}
                    className="flex min-h-[36px] items-center justify-center gap-1.5 self-start rounded-lg bg-red-700 px-3 text-xs font-semibold text-white hover:bg-red-800"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    {storageStatus.writesPaused ? '復元を再試行' : '保存を再試行'}
                  </button>
                )
              )}
            </div>
          )}

          <div className="mt-4">
            <button
              type="button"
              disabled={!canClearData}
              onClick={() => setConfirmClearOpen(true)}
              className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 text-sm font-medium text-red-800 transition-colors hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              保存データをすべて削除
            </button>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-[#6B7280]">
            ※ 作業データはブラウザ内の IndexedDB にのみ保存され、外部サーバーへ送信されません。ただし、ブラウザやOSによる容量整理・プライベートモード終了等で削除される可能性があるため、永続的な保存は保証されません。大切な書類はPDFとして出力・保管してください。
          </p>
          <p className="mt-1.5 text-xs leading-relaxed text-[#6B7280]">
            ※ 自動保存をオフにした場合も、削除対象は作業データ（画像・編集中データ・PDFファイル名・PDF出力設定）のみで、自動保存オフの設定値、オフライン用キャッシュ、ライセンス文書、出力済みPDFは保持されます。
          </p>
        </section>

        {/* Privacy & Security */}
        <section className="rounded-2xl border border-[#E2E5E9] bg-white p-5">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-[#0F6B56]" aria-hidden="true" />
            <h2 className="text-base font-semibold text-[#111827]">プライバシーとセキュリティ</h2>
          </div>
          <ul className="mt-3 space-y-2 text-sm leading-relaxed text-[#4B5563]">
            <li>・本アプリ自体が撮影画像・PDF・利用者情報を外部サーバーへ送信することはありません。</li>
            <li>・自動保存がオンの場合、作業データは端末内のブラウザストレージ（IndexedDB）にのみ保存されます。</li>
            <li>・外部AI、OCRサービス、アクセス解析、広告、外部CDN、外部フォントサービスを利用しません。</li>
            <li>・アプリの取得・更新時には配信サーバーとの通信が発生し、GitHub Pages等の配信サービスがセキュリティ目的でIPアドレス等の一般的なアクセス情報を記録する場合があります。</li>
            <li>・カメラへのアクセスは「書類を撮影」画面でのみ行い、画面を離れるとストリームを停止・解放します。</li>
            <li>・PDF出力・共有は、利用者が明示的に「PDFを出力」ボタンを押した場合のみ実行されます。共有先アプリ・サービスでのデータ取り扱いは各共有先の規定に従います。</li>
            <li>・外部サイト（開発元・関連リンク）への遷移は利用者が明示的にリンクを選択した場合のみ通常のブラウザ通信として行われ、遷移先サイトには各サイトのプライバシーポリシーが適用されます。</li>
          </ul>
        </section>

        {/* App Info */}
        <section className="rounded-2xl border border-[#E2E5E9] bg-white p-5">
          <h2 className="text-base font-semibold text-[#111827]">アプリ情報</h2>
          <dl className="mt-3 divide-y divide-[#EEF0F2] text-sm">
            <div className="flex justify-between gap-4 py-2.5">
              <dt className="text-[#6B7280]">アプリ名</dt>
              <dd className="font-medium text-[#111827]">ii-paper-scan</dd>
            </div>
            <div className="flex justify-between gap-4 py-2.5">
              <dt className="text-[#6B7280]">バージョン</dt>
              <dd className="font-medium text-[#111827] tabular-nums">1.0.0</dd>
            </div>
            <div className="flex justify-between gap-4 py-2.5">
              <dt className="text-[#6B7280]">開発元</dt>
              <dd className="font-medium text-[#111827]">八百茄子</dd>
            </div>
            <div className="flex justify-between gap-4 py-2.5">
              <dt className="text-[#6B7280]">配布文書</dt>
              <dd className="text-right text-xs text-[#4B5563]">
                LICENSE / THIRD_PARTY_LICENSES.md / THIRD_PARTY_NOTICES.txt / LICENSE_AUDIT.md / PRIVACY.md
              </dd>
            </div>
          </dl>
        </section>

        {/* Developer & Related Links (explicit click only, zero preconnect/prefetch/external assets) */}
        <section className="rounded-2xl border border-[#E2E5E9] bg-white p-5">
          <h2 className="text-base font-semibold text-[#111827]">開発元・関連リンク</h2>
          <p className="mt-1.5 text-sm text-[#4B5563]">
            開発元：<span className="font-medium text-[#111827]">八百茄子</span>
          </p>
          <ul className="mt-3 divide-y divide-[#EEF0F2] border-t border-[#EEF0F2]">
            <li>
              <a
                href="https://github.com/yaonasu"
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-[48px] items-center justify-between gap-3 py-2.5 text-sm transition-colors hover:bg-[#F9FAFB]"
              >
                <div className="min-w-0">
                  <p className="font-medium text-[#111827]">GitHub</p>
                  <p className="truncate font-mono text-xs text-[#0F6B56]">
                    https://github.com/yaonasu
                  </p>
                </div>
                <ExternalLink className="h-4 w-4 shrink-0 text-[#6B7280]" aria-hidden="true" />
              </a>
            </li>
            <li>
              <a
                href="https://yaonasu.blogspot.com/"
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-[48px] items-center justify-between gap-3 py-2.5 text-sm transition-colors hover:bg-[#F9FAFB]"
              >
                <div className="min-w-0">
                  <p className="font-medium text-[#111827]">八百茄子ホームページ</p>
                  <p className="truncate font-mono text-xs text-[#0F6B56]">
                    https://yaonasu.blogspot.com/
                  </p>
                </div>
                <ExternalLink className="h-4 w-4 shrink-0 text-[#6B7280]" aria-hidden="true" />
              </a>
            </li>
          </ul>
        </section>

        {/* App Own License (ii-paper-scan) */}
        <section
          ref={licenseSectionRef}
          className="rounded-2xl border border-[#E2E5E9] bg-white p-5"
        >
          <h2 className="text-base font-semibold text-[#111827]">本アプリの利用条件・ライセンス</h2>
          <p className="mt-1.5 text-sm font-medium text-[#111827]">
            Copyright © 2026 八百茄子
          </p>
          <p className="mt-1 text-xs leading-relaxed text-[#6B7280]">
            本アプリ（ii-paper-scan）独自部分には、MITなどの既存のオープンソースライセンスは適用されません。第三者ライブラリには下欄のそれぞれのライセンスが適用されます。
          </p>

          <ul className="mt-3 space-y-1.5 text-sm leading-relaxed text-[#4B5563]">
            <li>・個人・法人を問わず無料で利用できます（業務利用・商用利用可、利用期限なし）。</li>
            <li>・ソースコードの閲覧は可能です。</li>
            <li>・本アプリ独自のソースコード、画像、アイコン等の改変・再配布・再販売は、法令やGitHubの利用規約によって認められる場合を除き、八百茄子の事前許諾が必要です。</li>
            <li>・本アプリは現状有姿で提供し、動作や利用結果を保証しません（免責は適用法令で認められる範囲）。</li>
          </ul>

          <div className="mt-4 border-t border-[#EEF0F2] pt-3">
            <button
              type="button"
              onClick={() => setAppLicenseExpanded((prev) => !prev)}
              aria-expanded={appLicenseExpanded}
              className="flex min-h-[44px] w-full items-center justify-between gap-3 text-left text-xs font-semibold text-[#0F6B56]"
            >
              <span>{appLicenseExpanded ? 'ライセンス全文（LICENSE）を閉じる' : 'ライセンス全文（LICENSE）を表示'}</span>
              {appLicenseExpanded ? (
                <ChevronUp className="h-4 w-4 shrink-0 text-[#6B7280]" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-4 w-4 shrink-0 text-[#6B7280]" aria-hidden="true" />
              )}
            </button>
            {appLicenseExpanded && (
              <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-[#E2E5E9] bg-[#F9FAFB] p-3 font-mono text-[10px] leading-relaxed text-[#374151]">
                {APP_LICENSE_TEXT}
              </pre>
            )}
          </div>
        </section>

        {/* Offline Third-Party Licenses Viewer */}
        <section className="rounded-2xl border border-[#E2E5E9] bg-white p-5">
          <h2 className="text-base font-semibold text-[#111827]">第三者ライブラリ・ライセンス情報</h2>
          <p className="mt-1.5 text-xs leading-relaxed text-[#6B7280]">
            本アプリの本番ビルドに含まれる直接・間接依存ライブラリです（本アプリ自身の利用条件とは異なり、それぞれのライセンスが適用されます）。オフライン状態でも閲覧できます。
          </p>

          <div className="mt-4 divide-y divide-[#EEF0F2] border-t border-[#EEF0F2]">
            {THIRD_PARTY_LICENSES.map((lib) => {
              const isOpen = expandedLib === lib.name;
              return (
                <div key={lib.name} className="py-3">
                  <button
                    type="button"
                    onClick={() => setExpandedLib(isOpen ? null : lib.name)}
                    aria-expanded={isOpen}
                    className="flex min-h-[44px] w-full items-center justify-between gap-3 text-left"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-[#111827]">
                        {lib.name}{' '}
                        <span className="font-normal text-[#6B7280] tabular-nums">
                          v{lib.version}
                        </span>
                      </p>
                      <p className="mt-0.5 text-xs text-[#6B7280]">
                        {lib.license} · {lib.role}
                      </p>
                    </div>
                    {isOpen ? (
                      <ChevronUp className="h-4 w-4 shrink-0 text-[#6B7280]" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-4 w-4 shrink-0 text-[#6B7280]" aria-hidden="true" />
                    )}
                  </button>

                  {isOpen && (
                    <div className="mt-2.5 space-y-2 rounded-xl bg-[#F9FAFB] p-3.5 text-xs leading-relaxed text-[#374151]">
                      <p>
                        <span className="font-semibold text-[#111827]">著作権者：</span>
                        {lib.copyright}
                      </p>
                      <p>
                        <span className="font-semibold text-[#111827]">リポジトリ：</span>
                        <span className="break-all font-mono text-[11px]">{lib.repository}</span>
                      </p>
                      <p>
                        <span className="font-semibold text-[#111827]">再配布時の義務：</span>
                        {lib.obligation}
                      </p>
                      <p>
                        <span className="font-semibold text-[#111827]">NOTICEファイル：</span>
                        {lib.hasNotice ? 'あり' : 'なし'}
                      </p>
                      <pre className="mt-2 max-h-60 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-[#E2E5E9] bg-white p-3 font-mono text-[10px] leading-relaxed text-[#374151]">
                        {lib.licenseText}
                      </pre>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </main>

      <ConfirmDialog
        open={confirmDisableAutoSaveOpen}
        title="自動保存をオフにしますか？"
        description="端末内に保存されている作業データ（元画像・補正画像・サムネイル・編集中データ・PDFファイル名・PDF出力設定）をすべて削除します。現在開いている画面のメモリ内データはこのまま残りますが、アプリを閉じると失われます。自動保存オフの設定・オフライン用キャッシュ・ライセンス文書は保持されます。"
        confirmLabel="オフにして削除"
        danger
        onConfirm={() => {
          onToggleAutoSave(false);
          setConfirmDisableAutoSaveOpen(false);
        }}
        onCancel={() => setConfirmDisableAutoSaveOpen(false)}
      />

      <ConfirmDialog
        open={confirmClearOpen}
        title="保存データをすべて削除しますか？"
        description="現在保持している全ページ・編集中データ・PDF出力設定と、端末内（IndexedDB）の保存データをすべて削除します。自動保存のオン／オフ設定やオフライン用キャッシュ、出力済みPDFは保持されます。"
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
