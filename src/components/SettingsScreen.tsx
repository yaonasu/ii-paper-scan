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

interface SettingsScreenProps {
  pages: ScanPage[];
  initialSection?: 'license';
  updateAvailable: boolean;
  onApplyUpdate: () => void;
  onClearAll: () => void;
  onBack: () => void;
}

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  pages,
  initialSection,
  updateAvailable,
  onApplyUpdate,
  onClearAll,
  onBack,
}) => {
  const {isInstallable, isInstalled, isIOS, isAndroid, install} = usePWAInstall();
  const offlineInfo = useOfflineStatus();
  const [expandedLib, setExpandedLib] = useState<string | null>(null);
  const [appLicenseExpanded, setAppLicenseExpanded] = useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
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
                新しいバージョンが利用可能です。更新するとページが再読み込みされ、編集中のデータはクリアされます。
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
          <p className="mt-1.5 text-sm leading-relaxed text-[#4B5563]">
            撮影画像・台形補正画像・補正済み画像はすべてブラウザのメモリ内のみで保持しており、永続ストレージへの自動保存は行いません。
          </p>
          <p className="mt-2 text-xs text-[#6B7280] tabular-nums">
            現在の保持状況：{pages.length} ページ（画像データ合計 約 {formatBytes(totalBlobBytes)}）
          </p>
          <div className="mt-4">
            <button
              type="button"
              disabled={pages.length === 0}
              onClick={() => setConfirmClearOpen(true)}
              className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 text-sm font-medium text-red-800 transition-colors hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              編集データをすべて削除
            </button>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-[#6B7280]">
            ※ アプリ終了時やタブを閉じた際のメモリ消去タイミングはブラウザ・OSの仕様に依存するため、特定の時点での完全な消去を保証するものではありません。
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
            <li>・外部AI、OCRサービス、アクセス解析、広告、外部CDN、外部フォントサービスを利用しません。</li>
            <li>・アプリの取得・更新時には配信サーバーとの通信が発生し、GitHub Pages等の配信サービスがセキュリティ目的でIPアドレス等の一般的なアクセス情報を記録する場合があります。</li>
            <li>・カメラへのアクセスは「書類を撮影」画面でのみ行い、画面を離れるとストリームを停止・解放します。</li>
            <li>・PDF共有は、利用者が明示的に「PDFを共有」ボタンを押した場合のみ実行されます。</li>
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
        open={confirmClearOpen}
        title="編集データをすべて削除しますか？"
        description={`メモリ内の全ページ（${pages.length} ページ）を削除します。この操作は取り消せません。`}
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
