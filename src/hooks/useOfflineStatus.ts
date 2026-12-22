import {useCallback, useEffect, useState} from 'react';

export type OfflineReadinessState = 'preparing' | 'ready' | 'incomplete';

interface PrecacheEntry {
  url: string;
  revision: string | null;
  self?: boolean;
}

interface EmbeddedPrecacheManifest {
  entries: PrecacheEntry[];
}

export interface OfflineReadinessInfo {
  state: OfflineReadinessState;
  label: string;
  detail: string;
  swRegistered: boolean;
  opencvCached: boolean;
  cachedCoreCount: number;
  totalCoreCount: number;
  missingResources: string[];
  checkMessage: string | null;
  checking: boolean;
  recheck: () => Promise<void>;
}

const MANIFEST_SCRIPT_ID = 'offline-precache-manifest';

function resolveBaseUrl(): string {
  const base = import.meta.env.BASE_URL || './';
  const normalized = base.endsWith('/') ? base : `${base}/`;
  return new URL(normalized, window.location.href).href;
}

/**
 * Read the precache manifest embedded directly into the currently running index.html at build time.
 * Works 100% offline with zero network requests and always verifies the RUNNING app version
 * (never a newer server-side sw.js).
 */
function readEmbeddedPrecacheEntries(): PrecacheEntry[] | null {
  if (typeof document === 'undefined') {
    return null;
  }
  const el = document.getElementById(MANIFEST_SCRIPT_ID);
  if (!el || !el.textContent) {
    return null;
  }
  try {
    const parsed = JSON.parse(el.textContent) as Partial<EmbeddedPrecacheManifest>;
    if (!Array.isArray(parsed.entries) || parsed.entries.length === 0) {
      return null;
    }
    return parsed.entries.filter(
      (item): item is PrecacheEntry =>
        typeof item === 'object' &&
        item !== null &&
        typeof item.url === 'string' &&
        (typeof item.revision === 'string' || item.revision === null),
    );
  } catch {
    return null;
  }
}

function buildWorkboxCacheKey(entryUrl: string, revision: string | null, baseHref: string): string {
  const u = new URL(entryUrl, baseHref);
  if (revision) {
    u.searchParams.set('__WB_REVISION__', revision);
  }
  return u.href;
}

function stripRevisionParam(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    u.searchParams.delete('__WB_REVISION__');
    return u.href;
  } catch {
    return rawUrl;
  }
}

/**
 * Find Workbox's precache cache matching the current registration scope.
 */
async function findCurrentPrecacheCacheName(scopeUrl: string): Promise<string | null> {
  const names = await window.caches.keys();
  const exact = names.find((n) => n === `workbox-precache-v2-${scopeUrl}`);
  if (exact) return exact;
  return names.find((n) => n.startsWith('workbox-precache-v2-') && n.endsWith(scopeUrl)) ?? null;
}

/**
 * Purely local verification of Cache Storage against the RUNNING build's embedded manifest.
 * Never fetches sw.js or writes unverified server responses into the Workbox precache cache.
 */
async function inspectOfflineCache(): Promise<
  Omit<OfflineReadinessInfo, 'checking' | 'recheck' | 'checkMessage'>
> {
  if (import.meta.env.DEV) {
    return {
      state: 'incomplete',
      label: 'オフライン利用準備未完了',
      detail:
        '開発プレビュー環境ではService Workerが無効のため、キャッシュ検証は本番ビルド（GitHub Pages等）で行われます。',
      swRegistered: false,
      opencvCached: false,
      cachedCoreCount: 0,
      totalCoreCount: 0,
      missingResources: [],
    };
  }

  if (
    typeof navigator === 'undefined' ||
    !('serviceWorker' in navigator) ||
    typeof window === 'undefined' ||
    !('caches' in window)
  ) {
    return {
      state: 'incomplete',
      label: 'オフライン利用準備未完了',
      detail:
        'このブラウザまたは接続環境（HTTPなど）ではService Worker / Cache Storageを利用できません。',
      swRegistered: false,
      opencvCached: false,
      cachedCoreCount: 0,
      totalCoreCount: 0,
      missingResources: [],
    };
  }

  try {
    const requiredEntries = readEmbeddedPrecacheEntries();
    if (!requiredEntries || requiredEntries.length === 0) {
      return {
        state: 'incomplete',
        label: 'オフライン利用準備未完了',
        detail:
          '現在のアプリに埋め込まれた必須リソース一覧を読み取れませんでした。オンライン環境でページを再読み込みしてください。',
        swRegistered: Boolean(await navigator.serviceWorker.getRegistration()),
        opencvCached: false,
        cachedCoreCount: 0,
        totalCoreCount: 0,
        missingResources: [],
      };
    }

    const registration = await navigator.serviceWorker.getRegistration();
    if (!registration) {
      return {
        state: 'preparing',
        label: 'オフライン利用準備中',
        detail: 'Service Workerを登録しています。完了までしばらくお待ちください。',
        swRegistered: false,
        opencvCached: false,
        cachedCoreCount: 0,
        totalCoreCount: requiredEntries.length,
        missingResources: requiredEntries.map((e) => e.url),
      };
    }

    const swInstalling = Boolean(registration.installing);
    const precacheCacheName = await findCurrentPrecacheCacheName(registration.scope);
    if (!precacheCacheName) {
      return {
        state: swInstalling ? 'preparing' : 'incomplete',
        label: swInstalling ? 'オフライン利用準備中' : 'オフライン利用準備未完了',
        detail: swInstalling
          ? 'オフライン用リソース（OpenCV.jsを含む）をダウンロード・保存中です。'
          : '現バージョンに対応するキャッシュが見つかりませんでした。編集中のデータをPDF保存したあと、オンライン環境でページを再読み込みしてください。',
        swRegistered: true,
        opencvCached: false,
        cachedCoreCount: 0,
        totalCoreCount: requiredEntries.length,
        missingResources: requiredEntries.map((e) => e.url),
      };
    }

    const cache = await window.caches.open(precacheCacheName);
    const cacheRequests = await cache.keys();
    const cachedExactUrls = new Set(cacheRequests.map((r) => r.url));
    const cachedPlainUrls = new Set(cacheRequests.map((r) => stripRevisionParam(r.url)));
    const baseHref = resolveBaseUrl();

    const missingUrls: string[] = [];
    let cachedCount = 0;
    let opencvCached = false;

    for (const entry of requiredEntries) {
      const exactKey = buildWorkboxCacheKey(entry.url, entry.revision, baseHref);
      const plainUrl = new URL(entry.url, baseHref).href;
      // Revisioned entries MUST match exact __WB_REVISION__ key so older versions cannot pass as ready.
      // index.html cannot embed its own content hash, so it is verified by plain URL presence in the current cache.
      const present = entry.self
        ? cachedPlainUrls.has(plainUrl)
        : entry.revision
          ? cachedExactUrls.has(exactKey)
          : cachedExactUrls.has(plainUrl) || cachedPlainUrls.has(plainUrl);

      if (present) {
        cachedCount += 1;
        if (entry.url.endsWith('vendor/opencv.js')) {
          opencvCached = true;
        }
      } else {
        missingUrls.push(entry.url);
      }
    }

    if (missingUrls.length === 0 && opencvCached) {
      return {
        state: 'ready',
        label: 'オフライン利用可能',
        detail:
          '現在表示中のアプリバージョンに必要な全リソース（OpenCV.js・JS/CSS・アイコン・ライセンス文書を含む）がキャッシュ済みです。',
        swRegistered: true,
        opencvCached: true,
        cachedCoreCount: cachedCount,
        totalCoreCount: requiredEntries.length,
        missingResources: [],
      };
    }

    if (swInstalling) {
      return {
        state: 'preparing',
        label: 'オフライン利用準備中',
        detail: `現バージョンの必須リソースを保存中です（${cachedCount}/${requiredEntries.length} 件確認済み）。`,
        swRegistered: true,
        opencvCached,
        cachedCoreCount: cachedCount,
        totalCoreCount: requiredEntries.length,
        missingResources: missingUrls,
      };
    }

    const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;
    return {
      state: 'incomplete',
      label: 'オフライン利用準備未完了',
      detail: !opencvCached
        ? isOffline
          ? '画像処理エンジン（OpenCV.js）を含む必須リソースが未キャッシュです。現在オフラインのため、接続回復後に編集データをPDF保存してページを再読み込みしてください。'
          : '画像処理エンジン（OpenCV.js）を含む必須リソースが未キャッシュです。編集データをPDF保存したあと、ページを再読み込みしてください。'
        : isOffline
          ? `必須リソースが一部未キャッシュです（不足 ${missingUrls.length} 件）。接続回復後に編集データをPDF保存してページを再読み込みしてください。`
          : `必須リソースが一部未キャッシュです（不足 ${missingUrls.length} 件）。編集データをPDF保存したあと、ページを再読み込みしてください。`,
      swRegistered: true,
      opencvCached,
      cachedCoreCount: cachedCount,
      totalCoreCount: requiredEntries.length,
      missingResources: missingUrls,
    };
  } catch {
    return {
      state: 'incomplete',
      label: 'オフライン利用準備未完了',
      detail:
        'キャッシュ状態の確認に失敗しました。ブラウザのストレージ容量や設定をご確認のうえ再確認してください。',
      swRegistered: false,
      opencvCached: false,
      cachedCoreCount: 0,
      totalCoreCount: 0,
      missingResources: [],
    };
  }
}

export function useOfflineStatus(): OfflineReadinessInfo {
  const [info, setInfo] = useState<Omit<OfflineReadinessInfo, 'checking' | 'recheck' | 'checkMessage'>>({
    state: 'preparing',
    label: 'オフライン利用準備中',
    detail: 'キャッシュ状態を確認しています…',
    swRegistered: false,
    opencvCached: false,
    cachedCoreCount: 0,
    totalCoreCount: 0,
    missingResources: [],
  });
  const [checkMessage, setCheckMessage] = useState<string | null>(null);
  const [checking, setChecking] = useState(true);

  const runCheck = useCallback(async () => {
    setChecking(true);
    const result = await inspectOfflineCache();
    setInfo(result);
    setChecking(false);
    return result;
  }, []);

  useEffect(() => {
    runCheck();
    if (import.meta.env.DEV || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
      return;
    }

    const onControllerChange = () => {
      runCheck();
    };
    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);

    let trackedWorker: ServiceWorker | null = null;
    const onStateChange = () => {
      runCheck();
    };
    navigator.serviceWorker.getRegistration().then((reg) => {
      if (!reg) return;
      trackedWorker = reg.installing || reg.waiting;
      trackedWorker?.addEventListener('statechange', onStateChange);
      reg.addEventListener('updatefound', () => {
        runCheck();
        reg.installing?.addEventListener('statechange', onStateChange);
      });
    });

    return () => {
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
      trackedWorker?.removeEventListener('statechange', onStateChange);
    };
  }, [runCheck]);

  /**
   * Purely local re-verification of Cache Storage for the running app version.
   * Does NOT fetch sw.js, does NOT write into Workbox caches, does NOT clear pages,
   * and does NOT force a reload.
   */
  const recheck = useCallback(async () => {
    setCheckMessage(null);
    const result = await runCheck();
    if (result.state === 'ready') {
      setCheckMessage('現在表示中のアプリバージョンの必須リソースがすべて保存されていることを確認しました。');
    } else if (result.state === 'preparing') {
      setCheckMessage('Service Workerによる保存処理が進行中です。少し待ってから再度確認してください。');
    } else if (!import.meta.env.DEV) {
      setCheckMessage(
        'バージョン混在を防ぐため、このボタンからの自動再取得は行いません。不足がある場合は、編集中のデータをPDF保存したあとオンライン環境でページを再読み込みしてください。',
      );
    }
  }, [runCheck]);

  return {
    ...info,
    checkMessage,
    checking,
    recheck,
  };
}
