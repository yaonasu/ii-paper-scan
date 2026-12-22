import type {
  AspectPreset,
  EnhanceSettings,
  OrientationMode,
  PdfExportOptions,
  PdfMarginMm,
  PdfPaperSize,
  PdfQuality,
  Point,
  Quad,
  ScanPage,
} from '@/src/types';
import {DEFAULT_ENHANCE} from '@/src/types';
import {buildDefaultPdfFilename} from '@/src/utils/format';
import {detectQuadOrientation} from '@/src/utils/geometry';

const DB_NAME = 'ii-paper-scan-db';
const DB_VERSION = 1;
const LOAD_TIMEOUT_MS = 10_000;

const STORE_PAGES = 'pages';
const STORE_DRAFT = 'draft';
const STORE_SETTINGS = 'settings';

const KEY_ACTIVE_DRAFT = 'active';
const KEY_PREFS = 'prefs';

export type SaveCategory = 'pages' | 'draft' | 'pdfOptions';

export interface CategorySaveState {
  state: 'idle' | 'saving' | 'saved' | 'error';
  errorMessage: string | null;
  dirty: boolean;
}

export type HydrationState = 'loading' | 'ready' | 'error' | 'unavailable';

export type StorageOverallState =
  | 'loading'
  | 'saving'
  | 'saved'
  | 'error'
  | 'unavailable'
  | 'disabled'
  | 'paused'
  | 'idle';

export interface StorageStatus {
  hydration: HydrationState;
  writesPaused: boolean;
  state: StorageOverallState;
  savedPageCount: number;
  hasSavedDraft: boolean;
  savedPagesBytes: number;
  savedDraftBytes: number;
  savedBytes: number;
  lastSavedAt: number | null;
  errorMessage: string | null;
  deleteErrorMessage: string | null;
  persisted: boolean | null;
  categories: Record<SaveCategory, CategorySaveState>;
}

export interface StoredPageRecord {
  id: string;
  order: number;
  originalBlob: Blob;
  originalWidth: number;
  originalHeight: number;
  quad: Quad;
  detectedQuad: Quad | null;
  aspectPreset: AspectPreset;
  orientation: OrientationMode;
  warpedBlob: Blob;
  warpedWidth: number;
  warpedHeight: number;
  enhance: EnhanceSettings;
  processedBlob: Blob;
  processedWidth: number;
  processedHeight: number;
  thumbnailUrl: string;
  createdAt: number;
}

export interface StoredDraftRecord {
  editingPageId: string | null;
  originalBlob: Blob;
  originalWidth: number;
  originalHeight: number;
  detectedQuad: Quad | null;
  quad: Quad;
  aspectPreset: AspectPreset;
  orientation: OrientationMode;
  warpedBlob: Blob | null;
  enhance: EnhanceSettings;
  sourceKind: 'camera' | 'file';
  activeScreen: 'crop' | 'enhance';
  updatedAt: number;
}

export interface StoredSettingsRecord {
  autoSaveEnabled: boolean;
  /** Omitted completely when autoSaveEnabled is false (R28-4). */
  pdfOptions?: PdfExportOptions;
  updatedAt: number;
}

export interface LoadedWorkspace {
  ok: boolean;
  hydration: Exclude<HydrationState, 'loading'>;
  autoSaveEnabled: boolean;
  pages: ScanPage[];
  draft: StoredDraftRecord | null;
  pdfOptions: PdfExportOptions;
  hasStoredPdfOptions: boolean;
  savedPageCount: number;
  hasSavedDraft: boolean;
  savedPagesBytes: number;
  savedDraftBytes: number;
  lastSavedAt: number | null;
  persisted: boolean | null;
  corruptSkipped: boolean;
  errorMessage: string | null;
}

export interface SaveResult {
  ok: boolean;
  skipped?: boolean;
  unavailable?: boolean;
  errorMessage?: string;
  persisted?: boolean | null;
  pagesSaved?: boolean;
  draftSaved?: boolean;
  pdfOptionsSaved?: boolean;
  savedPageCount?: number;
  hasSavedDraft?: boolean;
  savedPagesBytes?: number;
  savedDraftBytes?: number;
  lastSavedAt?: number;
}

export function createDefaultPdfOptions(): PdfExportOptions {
  return {
    filename: buildDefaultPdfFilename(),
    paperSize: 'a4',
    marginMm: 0,
    quality: 'standard',
  };
}

export function createEmptyCategories(): Record<SaveCategory, CategorySaveState> {
  return {
    pages: {state: 'idle', errorMessage: null, dirty: false},
    draft: {state: 'idle', errorMessage: null, dirty: false},
    pdfOptions: {state: 'idle', errorMessage: null, dirty: false},
  };
}

export function computeOverallStorageState(params: {
  hydration: HydrationState;
  autoSaveEnabled: boolean;
  writesPaused: boolean;
  savedPageCount: number;
  hasSavedDraft: boolean;
  deleteErrorMessage: string | null;
  categories: Record<SaveCategory, CategorySaveState>;
}): {state: StorageOverallState; errorMessage: string | null} {
  const {
    hydration,
    autoSaveEnabled,
    writesPaused,
    savedPageCount,
    hasSavedDraft,
    deleteErrorMessage,
    categories,
  } = params;

  if (hydration === 'loading') {
    return {state: 'loading', errorMessage: null};
  }
  if (deleteErrorMessage) {
    return {state: 'error', errorMessage: deleteErrorMessage};
  }
  if (hydration === 'unavailable') {
    return {
      state: 'unavailable',
      errorMessage:
        'この環境ではIndexedDBが利用できないため、作業データの自動保存は無効です。作業はメモリ内で継続されます。',
    };
  }
  if (writesPaused) {
    const firstErr =
      categories.pages.errorMessage ??
      categories.draft.errorMessage ??
      categories.pdfOptions.errorMessage;
    return {
      state: 'paused',
      errorMessage:
        firstErr ??
        '保存データの復元に失敗したため、既存データ保護のため端末内保存を一時停止しています。',
    };
  }
  if (!autoSaveEnabled) {
    return {state: 'disabled', errorMessage: null};
  }

  const catList: CategorySaveState[] = [
    categories.pages,
    categories.draft,
    categories.pdfOptions,
  ];
  const errored = catList.find((c) => c.state === 'error');
  if (errored) {
    return {
      state: 'error',
      errorMessage:
        errored.errorMessage ??
        '一部の作業データを自動保存できませんでした。PDFを出力して保存することをおすすめします。',
    };
  }

  const savingOrDirty = catList.some((c) => c.state === 'saving' || c.dirty);
  if (savingOrDirty) {
    return {state: 'saving', errorMessage: null};
  }

  const hasCommittedData =
    savedPageCount > 0 || hasSavedDraft || categories.pdfOptions.state === 'saved';
  if (hasCommittedData) {
    return {state: 'saved', errorMessage: null};
  }

  return {state: 'idle', errorMessage: null};
}

function isFinitePoint(value: unknown): value is Point {
  if (!value || typeof value !== 'object') return false;
  const p = value as Record<string, unknown>;
  return (
    typeof p.x === 'number' &&
    Number.isFinite(p.x) &&
    typeof p.y === 'number' &&
    Number.isFinite(p.y)
  );
}

function isValidQuad(value: unknown): value is Quad {
  return Array.isArray(value) && value.length === 4 && value.every(isFinitePoint);
}

function isBlob(value: unknown): value is Blob {
  return typeof Blob !== 'undefined' && value instanceof Blob && value.size > 0;
}

export function normalizeOrientation(value: unknown, fallbackQuad?: Quad | null): OrientationMode {
  if (value === 'portrait' || value === 'landscape') {
    return value;
  }
  if (fallbackQuad && isValidQuad(fallbackQuad)) {
    return detectQuadOrientation(fallbackQuad);
  }
  return 'portrait';
}

function normalizeEnhance(value: unknown): EnhanceSettings {
  if (!value || typeof value !== 'object') return {...DEFAULT_ENHANCE};
  const v = value as Record<string, unknown>;
  const mode =
    v.mode === 'original' || v.mode === 'color' || v.mode === 'grayscale' || v.mode === 'bw'
      ? v.mode
      : DEFAULT_ENHANCE.mode;
  const brightness =
    typeof v.brightness === 'number' && Number.isFinite(v.brightness)
      ? Math.max(-50, Math.min(50, v.brightness))
      : 0;
  const contrast =
    typeof v.contrast === 'number' && Number.isFinite(v.contrast)
      ? Math.max(-50, Math.min(50, v.contrast))
      : 0;
  const rotation =
    v.rotation === 0 || v.rotation === 90 || v.rotation === 180 || v.rotation === 270
      ? v.rotation
      : 0;
  return {mode, brightness, contrast, rotation};
}

function normalizePdfOptions(value: unknown): PdfExportOptions {
  const defaults = createDefaultPdfOptions();
  if (!value || typeof value !== 'object') return defaults;
  const v = value as Record<string, unknown>;
  const filename =
    typeof v.filename === 'string' && v.filename.trim().length > 0 ? v.filename : defaults.filename;
  const paperSize: PdfPaperSize =
    v.paperSize === 'fit' ||
    v.paperSize === 'a4' ||
    v.paperSize === 'a5' ||
    v.paperSize === 'b4' ||
    v.paperSize === 'b5'
      ? v.paperSize
      : defaults.paperSize;
  const marginMm: PdfMarginMm =
    v.marginMm === 0 || v.marginMm === 5 || v.marginMm === 10 ? v.marginMm : defaults.marginMm;
  const quality: PdfQuality =
    v.quality === 'high' || v.quality === 'standard' || v.quality === 'compact'
      ? v.quality
      : defaults.quality;
  return {filename, paperSize, marginMm, quality};
}

export function pageRecordBytes(record: StoredPageRecord): number {
  return (
    record.originalBlob.size +
    record.warpedBlob.size +
    record.processedBlob.size +
    record.thumbnailUrl.length
  );
}

export function draftRecordBytes(record: StoredDraftRecord | null): number {
  if (!record) return 0;
  return record.originalBlob.size + (record.warpedBlob ? record.warpedBlob.size : 0);
}

export function estimatePagesBytes(pages: ScanPage[]): number {
  return pages.reduce(
    (sum, p) =>
      sum +
      p.originalBlob.size +
      p.warpedBlob.size +
      p.processedBlob.size +
      p.thumbnailUrl.length,
    0,
  );
}

export function isIndexedDBSupported(): boolean {
  try {
    return (
      typeof window !== 'undefined' &&
      typeof window.indexedDB !== 'undefined' &&
      window.indexedDB !== null
    );
  } catch {
    return false;
  }
}

function classifyStorageError(err: unknown): string {
  const name = err instanceof DOMException || err instanceof Error ? err.name : '';
  if (name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED') {
    return '端末の保存容量が不足しているため、作業データを自動保存できませんでした。PDFを出力して保存することをおすすめします。';
  }
  if (name === 'SecurityError' || name === 'InvalidStateError') {
    return 'ブラウザの制限により、この環境では自動保存を利用できません。作業はメモリ内で継続されます。';
  }
  return '端末内への自動保存に失敗しました。現在の作業はメモリ内で継続されますが、PDFを出力して保存することをおすすめします。';
}

function isUnavailableError(err: unknown): boolean {
  const name = err instanceof DOMException || err instanceof Error ? err.name : '';
  return name === 'SecurityError';
}

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new DOMException(message, 'TimeoutError'));
    }, ms);
    promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        window.clearTimeout(timer);
        reject(err);
      },
    );
  });
}

let dbPromise: Promise<IDBDatabase> | null = null;
let opQueue: Promise<void> = Promise.resolve();
let workDataGeneration = 0;
let pagesRevision = 0;
let draftRevision = 0;
let pdfOptionsRevision = 0;
let persistRequested = false;

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const next = opQueue.then(task, task);
  opQueue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

export function flushStorageQueue(): Promise<void> {
  return opQueue;
}

export function getWorkDataGeneration(): number {
  return workDataGeneration;
}

export function bumpWorkDataGeneration(): number {
  workDataGeneration += 1;
  return workDataGeneration;
}

function openDatabase(): Promise<IDBDatabase> {
  if (!isIndexedDBSupported()) {
    return Promise.reject(new DOMException('IndexedDB is unavailable', 'SecurityError'));
  }
  if (dbPromise) {
    return dbPromise;
  }
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    let request: IDBOpenDBRequest;
    try {
      request = window.indexedDB.open(DB_NAME, DB_VERSION);
    } catch (err) {
      dbPromise = null;
      reject(err);
      return;
    }

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_PAGES)) {
        db.createObjectStore(STORE_PAGES, {keyPath: 'id'});
      }
      if (!db.objectStoreNames.contains(STORE_DRAFT)) {
        db.createObjectStore(STORE_DRAFT);
      }
      if (!db.objectStoreNames.contains(STORE_SETTINGS)) {
        db.createObjectStore(STORE_SETTINGS);
      }
    };

    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      db.onclose = () => {
        dbPromise = null;
      };
      resolve(db);
    };

    request.onerror = () => {
      dbPromise = null;
      reject(request.error ?? new Error('Failed to open IndexedDB'));
    };

    request.onblocked = () => {
      dbPromise = null;
      reject(new DOMException('IndexedDB open blocked', 'AbortError'));
    };
  });

  return dbPromise;
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () =>
      reject(tx.error ?? new DOMException('IndexedDB transaction aborted', 'AbortError'));
  });
}

function reqResult<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
  });
}

function safeAbortTransaction(tx: IDBTransaction | null): void {
  if (!tx) return;
  try {
    tx.abort();
  } catch {
    // Already aborted, committed, or finished — ignore safely.
  }
}

/**
 * R28-9: Execute an IndexedDB readwrite transaction safely.
 * Listeners are attached immediately before running work(tx) to prevent unhandled rejections,
 * and any synchronous exception inside work(tx) explicitly calls tx.abort() so partial
 * writes (e.g. a prior clear()) are always rolled back.
 */
async function runReadWriteTx<T>(
  storeNames: string | string[],
  work: (tx: IDBTransaction) => T,
): Promise<T> {
  const db = await openDatabase();
  const tx = db.transaction(storeNames, 'readwrite');
  const donePromise = txDone(tx);
  // Prevent unhandled rejection when we abort and await/rethrow the original sync error.
  donePromise.catch(() => undefined);

  let result: T;
  try {
    result = work(tx);
  } catch (syncErr) {
    safeAbortTransaction(tx);
    await donePromise.catch(() => undefined);
    throw syncErr;
  }

  await donePromise;
  return result;
}

export async function requestPersistentStorageBestEffort(): Promise<boolean | null> {
  if (persistRequested) return null;
  persistRequested = true;
  if (typeof navigator === 'undefined' || !navigator.storage) {
    return null;
  }
  try {
    if (typeof navigator.storage.persisted === 'function') {
      const already = await navigator.storage.persisted();
      if (already) return true;
    }
    if (typeof navigator.storage.persist === 'function') {
      return await navigator.storage.persist();
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Trigger best-effort persistence check without EVER blocking the IndexedDB save queue (R28-7).
 */
function triggerPersistentStorageCheck(): void {
  void requestPersistentStorageBestEffort().catch(() => null);
}

export async function getPersistedFlag(): Promise<boolean | null> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persisted) {
    return null;
  }
  try {
    return await navigator.storage.persisted();
  } catch {
    return null;
  }
}

export async function loadWorkspace(): Promise<LoadedWorkspace> {
  const defaultPdfOptions = createDefaultPdfOptions();
  if (!isIndexedDBSupported()) {
    return {
      ok: false,
      hydration: 'unavailable',
      autoSaveEnabled: true,
      pages: [],
      draft: null,
      pdfOptions: defaultPdfOptions,
      hasStoredPdfOptions: false,
      savedPageCount: 0,
      hasSavedDraft: false,
      savedPagesBytes: 0,
      savedDraftBytes: 0,
      lastSavedAt: null,
      persisted: null,
      corruptSkipped: false,
      errorMessage:
        'この環境ではIndexedDBが利用できないため、作業データの自動保存は無効です。作業はメモリ内で継続されます。',
    };
  }

  try {
    const loaded = await withTimeout(
      (async () => {
        const db = await openDatabase();
        const tx = db.transaction([STORE_SETTINGS, STORE_PAGES, STORE_DRAFT], 'readonly');
        const donePromise = txDone(tx);
        donePromise.catch(() => undefined);
        const settingsReq = tx.objectStore(STORE_SETTINGS).get(KEY_PREFS);
        const pagesReq = tx.objectStore(STORE_PAGES).getAll();
        const draftReq = tx.objectStore(STORE_DRAFT).get(KEY_ACTIVE_DRAFT);

        const [rawSettings, rawPages, rawDraft] = await Promise.all([
          reqResult(settingsReq),
          reqResult(pagesReq),
          reqResult(draftReq),
          donePromise,
        ]);
        // Never block hydration on navigator.storage.persisted() (R28-7).
        return {persisted: null as boolean | null, rawSettings, rawPages, rawDraft};
      })(),
      LOAD_TIMEOUT_MS,
      'IndexedDBの初期化がタイムアウトしました。',
    );

    const {persisted, rawSettings, rawPages, rawDraft} = loaded;
    const settingsObj =
      rawSettings && typeof rawSettings === 'object'
        ? (rawSettings as Partial<StoredSettingsRecord>)
        : null;
    const autoSaveEnabled =
      settingsObj && typeof settingsObj.autoSaveEnabled === 'boolean'
        ? settingsObj.autoSaveEnabled
        : true;

    // Inspect actual stored page/draft counts & bytes even if autoSaveEnabled is false
    let skippedCorrupt = false;
    const validRecords: StoredPageRecord[] = [];
    if (Array.isArray(rawPages)) {
      for (const item of rawPages) {
        if (!item || typeof item !== 'object') {
          skippedCorrupt = true;
          continue;
        }
        const rec = item as Partial<StoredPageRecord>;
        if (
          typeof rec.id !== 'string' ||
          !isBlob(rec.originalBlob) ||
          !isBlob(rec.warpedBlob) ||
          !isBlob(rec.processedBlob) ||
          !isValidQuad(rec.quad) ||
          typeof rec.originalWidth !== 'number' ||
          typeof rec.originalHeight !== 'number' ||
          typeof rec.warpedWidth !== 'number' ||
          typeof rec.warpedHeight !== 'number' ||
          typeof rec.processedWidth !== 'number' ||
          typeof rec.processedHeight !== 'number' ||
          typeof rec.thumbnailUrl !== 'string'
        ) {
          skippedCorrupt = true;
          continue;
        }
        validRecords.push({
          id: rec.id,
          order: typeof rec.order === 'number' && Number.isFinite(rec.order) ? rec.order : 0,
          originalBlob: rec.originalBlob,
          originalWidth: rec.originalWidth,
          originalHeight: rec.originalHeight,
          quad: rec.quad,
          detectedQuad: isValidQuad(rec.detectedQuad) ? rec.detectedQuad : null,
          aspectPreset: 'a4',
          orientation: normalizeOrientation(rec.orientation, rec.quad),
          warpedBlob: rec.warpedBlob,
          warpedWidth: rec.warpedWidth,
          warpedHeight: rec.warpedHeight,
          enhance: normalizeEnhance(rec.enhance),
          processedBlob: rec.processedBlob,
          processedWidth: rec.processedWidth,
          processedHeight: rec.processedHeight,
          thumbnailUrl: rec.thumbnailUrl,
          createdAt: typeof rec.createdAt === 'number' ? rec.createdAt : Date.now(),
        });
      }
    }

    validRecords.sort((a, b) => a.order - b.order || a.createdAt - b.createdAt);

    let parsedDraft: StoredDraftRecord | null = null;
    if (rawDraft && typeof rawDraft === 'object') {
      const d = rawDraft as Partial<StoredDraftRecord>;
      if (
        isBlob(d.originalBlob) &&
        isValidQuad(d.quad) &&
        typeof d.originalWidth === 'number' &&
        typeof d.originalHeight === 'number'
      ) {
        const activeScreen: 'crop' | 'enhance' =
          d.activeScreen === 'enhance' && isBlob(d.warpedBlob) ? 'enhance' : 'crop';
        parsedDraft = {
          editingPageId: typeof d.editingPageId === 'string' ? d.editingPageId : null,
          originalBlob: d.originalBlob,
          originalWidth: d.originalWidth,
          originalHeight: d.originalHeight,
          detectedQuad: isValidQuad(d.detectedQuad) ? d.detectedQuad : null,
          quad: d.quad,
          aspectPreset: 'a4',
          orientation: normalizeOrientation(d.orientation, d.quad),
          warpedBlob: isBlob(d.warpedBlob) ? d.warpedBlob : null,
          enhance: normalizeEnhance(d.enhance),
          sourceKind: d.sourceKind === 'camera' ? 'camera' : 'file',
          activeScreen,
          updatedAt: typeof d.updatedAt === 'number' ? d.updatedAt : Date.now(),
        };
      } else {
        skippedCorrupt = true;
      }
    }

    const storedPagesBytes = validRecords.reduce((sum, r) => sum + pageRecordBytes(r), 0);
    const storedDraftBytes = draftRecordBytes(parsedDraft);

    // R28-4: When auto-save is OFF, NEVER restore previous work images, filename, or PDF options.
    if (!autoSaveEnabled) {
      return {
        ok: true,
        hydration: 'ready',
        autoSaveEnabled: false,
        pages: [],
        draft: null,
        pdfOptions: defaultPdfOptions,
        hasStoredPdfOptions: false,
        savedPageCount: validRecords.length,
        hasSavedDraft: parsedDraft !== null,
        savedPagesBytes: storedPagesBytes,
        savedDraftBytes: storedDraftBytes,
        lastSavedAt: settingsObj?.updatedAt ?? null,
        persisted,
        corruptSkipped: false,
        errorMessage: null,
      };
    }

    const hasStoredPdfOptions = Boolean(settingsObj?.pdfOptions && typeof settingsObj.pdfOptions === 'object');
    const pdfOptions = hasStoredPdfOptions ? normalizePdfOptions(settingsObj?.pdfOptions) : defaultPdfOptions;
    const pages: ScanPage[] = validRecords.map(({order: _order, ...page}) => page);

    return {
      ok: true,
      hydration: 'ready',
      autoSaveEnabled: true,
      pages,
      draft: parsedDraft,
      pdfOptions,
      hasStoredPdfOptions,
      savedPageCount: validRecords.length,
      hasSavedDraft: parsedDraft !== null,
      savedPagesBytes: storedPagesBytes,
      savedDraftBytes: storedDraftBytes,
      lastSavedAt: settingsObj?.updatedAt ?? (validRecords.length > 0 || parsedDraft ? Date.now() : null),
      persisted,
      corruptSkipped: skippedCorrupt,
      errorMessage: skippedCorrupt
        ? '一部の破損した保存データをスキップしました。必要に応じてPDFを出力して保存してください。'
        : null,
    };
  } catch (err) {
    const unavailable = isUnavailableError(err);
    const isTimeout = err instanceof DOMException && err.name === 'TimeoutError';
    return {
      ok: false,
      hydration: unavailable ? 'unavailable' : 'error',
      autoSaveEnabled: true,
      pages: [],
      draft: null,
      pdfOptions: defaultPdfOptions,
      hasStoredPdfOptions: false,
      savedPageCount: 0,
      hasSavedDraft: false,
      savedPagesBytes: 0,
      savedDraftBytes: 0,
      lastSavedAt: null,
      persisted: null,
      corruptSkipped: false,
      errorMessage: unavailable
        ? 'ブラウザの制限により、保存データを読み込めませんでした。既存データ保護のため自動保存を停止し、メモリ内で作業できます。'
        : isTimeout
          ? '保存データの読み込みがタイムアウトしました。既存データ保護のため自動保存を一時停止しています。再試行またはメモリ内での作業継続を選択できます。'
          : '保存データの復元に失敗しました。既存データ保護のため自動保存を一時停止しています。再試行またはメモリ内での作業継続を選択できます。',
    };
  }
}

export function savePages(pages: ScanPage[], expectedGen?: number): Promise<SaveResult> {
  const gen = expectedGen ?? workDataGeneration;
  const rev = ++pagesRevision;

  return enqueue(async () => {
    if (gen !== workDataGeneration || rev !== pagesRevision) {
      return {ok: true, skipped: true};
    }
    try {
      const totalBytes = await runReadWriteTx(STORE_PAGES, (tx) => {
        const store = tx.objectStore(STORE_PAGES);
        store.clear();
        let bytes = 0;
        for (let i = 0; i < pages.length; i++) {
          const rec: StoredPageRecord = {
            ...pages[i],
            aspectPreset: 'a4',
            orientation: normalizeOrientation(pages[i].orientation, pages[i].quad),
            order: i,
          };
          bytes += pageRecordBytes(rec);
          store.put(rec);
        }
        return bytes;
      });
      if (pages.length > 0) triggerPersistentStorageCheck();
      return {
        ok: true,
        pagesSaved: true,
        savedPageCount: pages.length,
        savedPagesBytes: totalBytes,
        lastSavedAt: Date.now(),
      };
    } catch (err) {
      return {
        ok: false,
        unavailable: isUnavailableError(err),
        errorMessage: classifyStorageError(err),
      };
    }
  });
}

export function saveDraft(draft: StoredDraftRecord | null, expectedGen?: number): Promise<SaveResult> {
  const gen = expectedGen ?? workDataGeneration;
  const rev = ++draftRevision;

  return enqueue(async () => {
    if (gen !== workDataGeneration || rev !== draftRevision) {
      return {ok: true, skipped: true};
    }
    try {
      await runReadWriteTx(STORE_DRAFT, (tx) => {
        const store = tx.objectStore(STORE_DRAFT);
        if (draft === null) {
          store.delete(KEY_ACTIVE_DRAFT);
        } else {
          store.put(draft, KEY_ACTIVE_DRAFT);
        }
      });
      if (draft !== null) triggerPersistentStorageCheck();
      return {
        ok: true,
        draftSaved: true,
        hasSavedDraft: draft !== null,
        savedDraftBytes: draftRecordBytes(draft),
        lastSavedAt: Date.now(),
      };
    } catch (err) {
      return {
        ok: false,
        unavailable: isUnavailableError(err),
        errorMessage: classifyStorageError(err),
      };
    }
  });
}

/**
 * R28-2 / R28-7 / R28-9:
 * Atomically commit confirmed pages AND remove the active draft inside a SINGLE
 * IndexedDB readwrite transaction.
 * - If a newer draft was created while this request waited in the queue (dRev !== draftRevision),
 *   we STILL commit the pages write and MUST NOT drop it or delete the newer draft!
 * - Any synchronous exception or async error aborts the entire transaction and rolls back.
 */
export function commitPagesAndClearDraft(
  nextPages: ScanPage[],
  expectedGen?: number,
): Promise<SaveResult> {
  const gen = expectedGen ?? workDataGeneration;
  const pRev = ++pagesRevision;
  const dRev = ++draftRevision;

  return enqueue(async () => {
    if (gen !== workDataGeneration) {
      return {ok: true, skipped: true};
    }
    const shouldWritePages = pRev === pagesRevision;
    const shouldDeleteDraft = dRev === draftRevision;

    if (!shouldWritePages && !shouldDeleteDraft) {
      return {ok: true, skipped: true};
    }

    const storeNames: string[] = [];
    if (shouldWritePages) storeNames.push(STORE_PAGES);
    if (shouldDeleteDraft) storeNames.push(STORE_DRAFT);

    try {
      const totalPagesBytes = await runReadWriteTx(storeNames, (tx) => {
        let bytes = 0;
        if (shouldWritePages) {
          const pagesStore = tx.objectStore(STORE_PAGES);
          pagesStore.clear();
          for (let i = 0; i < nextPages.length; i++) {
            const rec: StoredPageRecord = {
              ...nextPages[i],
              aspectPreset: 'a4',
              orientation: normalizeOrientation(nextPages[i].orientation, nextPages[i].quad),
              order: i,
            };
            bytes += pageRecordBytes(rec);
            pagesStore.put(rec);
          }
        }
        if (shouldDeleteDraft) {
          tx.objectStore(STORE_DRAFT).delete(KEY_ACTIVE_DRAFT);
        }
        return bytes;
      });
      if (shouldWritePages && nextPages.length > 0) triggerPersistentStorageCheck();
      return {
        ok: true,
        pagesSaved: shouldWritePages,
        draftSaved: shouldDeleteDraft,
        ...(shouldWritePages
          ? {savedPageCount: nextPages.length, savedPagesBytes: totalPagesBytes}
          : {}),
        ...(shouldDeleteDraft
          ? {hasSavedDraft: false, savedDraftBytes: 0}
          : {}),
        lastSavedAt: Date.now(),
      };
    } catch (err) {
      return {
        ok: false,
        pagesSaved: shouldWritePages,
        draftSaved: shouldDeleteDraft,
        unavailable: isUnavailableError(err),
        errorMessage: classifyStorageError(err),
      };
    }
  });
}

export function savePdfOptions(
  pdfOptions: PdfExportOptions,
  expectedGen?: number,
): Promise<SaveResult> {
  const gen = expectedGen ?? workDataGeneration;
  const rev = ++pdfOptionsRevision;

  return enqueue(async () => {
    if (gen !== workDataGeneration || rev !== pdfOptionsRevision) {
      return {ok: true, skipped: true};
    }
    try {
      const updatedAt = Date.now();
      await runReadWriteTx(STORE_SETTINGS, (tx) => {
        const rec: StoredSettingsRecord = {
          autoSaveEnabled: true,
          pdfOptions,
          updatedAt,
        };
        tx.objectStore(STORE_SETTINGS).put(rec, KEY_PREFS);
      });
      return {ok: true, pdfOptionsSaved: true, lastSavedAt: updatedAt};
    } catch (err) {
      return {
        ok: false,
        unavailable: isUnavailableError(err),
        errorMessage: classifyStorageError(err),
      };
    }
  });
}

/**
 * R28-4 / R28-5 / R28-9: Turn auto-save OFF and delete ALL work data from IndexedDB
 * (pages, draft, PDF filename, PDF options) in a single atomic transaction,
 * keeping ONLY `{ autoSaveEnabled: false }`.
 */
export function disableAutoSaveAndDeleteWorkData(): Promise<SaveResult> {
  bumpWorkDataGeneration();
  pagesRevision += 1;
  draftRevision += 1;
  pdfOptionsRevision += 1;

  return enqueue(async () => {
    if (!isIndexedDBSupported()) {
      return {
        ok: true,
        savedPageCount: 0,
        hasSavedDraft: false,
        savedPagesBytes: 0,
        savedDraftBytes: 0,
      };
    }
    try {
      const updatedAt = Date.now();
      await runReadWriteTx([STORE_PAGES, STORE_DRAFT, STORE_SETTINGS], (tx) => {
        tx.objectStore(STORE_PAGES).clear();
        tx.objectStore(STORE_DRAFT).clear();
        const rec: StoredSettingsRecord = {
          autoSaveEnabled: false,
          updatedAt,
        };
        tx.objectStore(STORE_SETTINGS).put(rec, KEY_PREFS);
      });
      return {
        ok: true,
        savedPageCount: 0,
        hasSavedDraft: false,
        savedPagesBytes: 0,
        savedDraftBytes: 0,
        lastSavedAt: updatedAt,
      };
    } catch (err) {
      return {
        ok: false,
        unavailable: isUnavailableError(err),
        errorMessage:
          '端末内の保存済み作業データ（画像・編集中データ・PDF出力設定）の削除に失敗しました。保存済みデータが残っている可能性があります。再試行してください。',
      };
    }
  });
}

/**
 * R28-5 / R28-9: Delete ALL work data (pages, draft, PDF filename, PDF options) from IndexedDB
 * while preserving the user's autoSaveEnabled preference.
 */
export function clearWorkData(autoSaveEnabled: boolean): Promise<SaveResult> {
  bumpWorkDataGeneration();
  pagesRevision += 1;
  draftRevision += 1;
  pdfOptionsRevision += 1;

  return enqueue(async () => {
    if (!isIndexedDBSupported()) {
      return {
        ok: true,
        savedPageCount: 0,
        hasSavedDraft: false,
        savedPagesBytes: 0,
        savedDraftBytes: 0,
      };
    }
    try {
      const updatedAt = Date.now();
      await runReadWriteTx([STORE_PAGES, STORE_DRAFT, STORE_SETTINGS], (tx) => {
        tx.objectStore(STORE_PAGES).clear();
        tx.objectStore(STORE_DRAFT).clear();
        const rec: StoredSettingsRecord = {
          autoSaveEnabled,
          updatedAt,
        };
        tx.objectStore(STORE_SETTINGS).put(rec, KEY_PREFS);
      });
      return {
        ok: true,
        savedPageCount: 0,
        hasSavedDraft: false,
        savedPagesBytes: 0,
        savedDraftBytes: 0,
        lastSavedAt: updatedAt,
      };
    } catch (err) {
      return {
        ok: false,
        unavailable: isUnavailableError(err),
        errorMessage:
          '保存データの削除に失敗しました。端末内に保存済みデータが残っている可能性があります。再試行するか、ブラウザのサイトデータ設定から削除してください。',
      };
    }
  });
}

/**
 * R28-7 / R28-9: Save workspace snapshot atomically per non-superseded store.
 * A newer edit in one category (e.g. draft or pdfOptions) NEVER discards pending writes
 * for other categories (e.g. pages).
 */
export function saveWorkspaceSnapshot(
  pages: ScanPage[],
  draft: StoredDraftRecord | null,
  pdfOptions: PdfExportOptions,
  expectedGen?: number,
): Promise<SaveResult> {
  const gen = expectedGen ?? workDataGeneration;
  const pRev = ++pagesRevision;
  const dRev = ++draftRevision;
  const oRev = ++pdfOptionsRevision;

  return enqueue(async () => {
    if (gen !== workDataGeneration) {
      return {ok: true, skipped: true};
    }
    const shouldWritePages = pRev === pagesRevision;
    const shouldWriteDraft = dRev === draftRevision;
    const shouldWriteOptions = oRev === pdfOptionsRevision;

    if (!shouldWritePages && !shouldWriteDraft && !shouldWriteOptions) {
      return {ok: true, skipped: true};
    }

    const storeNames: string[] = [];
    if (shouldWritePages) storeNames.push(STORE_PAGES);
    if (shouldWriteDraft) storeNames.push(STORE_DRAFT);
    if (shouldWriteOptions) storeNames.push(STORE_SETTINGS);

    try {
      const updatedAt = Date.now();
      const {pagesBytes, dBytes} = await runReadWriteTx(storeNames, (tx) => {
        let pBytes = 0;
        let draftBytes = 0;
        if (shouldWritePages) {
          const pagesStore = tx.objectStore(STORE_PAGES);
          pagesStore.clear();
          for (let i = 0; i < pages.length; i++) {
            const rec: StoredPageRecord = {
              ...pages[i],
              aspectPreset: 'a4',
              orientation: normalizeOrientation(pages[i].orientation, pages[i].quad),
              order: i,
            };
            pBytes += pageRecordBytes(rec);
            pagesStore.put(rec);
          }
        }
        if (shouldWriteDraft) {
          const draftStore = tx.objectStore(STORE_DRAFT);
          if (draft) {
            draftStore.put(draft, KEY_ACTIVE_DRAFT);
            draftBytes = draftRecordBytes(draft);
          } else {
            draftStore.delete(KEY_ACTIVE_DRAFT);
          }
        }
        if (shouldWriteOptions) {
          const settingsRec: StoredSettingsRecord = {
            autoSaveEnabled: true,
            pdfOptions,
            updatedAt,
          };
          tx.objectStore(STORE_SETTINGS).put(settingsRec, KEY_PREFS);
        }
        return {pagesBytes: pBytes, dBytes: draftBytes};
      });

      if ((shouldWritePages && pages.length > 0) || (shouldWriteDraft && draft !== null)) {
        triggerPersistentStorageCheck();
      }

      return {
        ok: true,
        pagesSaved: shouldWritePages,
        draftSaved: shouldWriteDraft,
        pdfOptionsSaved: shouldWriteOptions,
        ...(shouldWritePages
          ? {savedPageCount: pages.length, savedPagesBytes: pagesBytes}
          : {}),
        ...(shouldWriteDraft
          ? {hasSavedDraft: draft !== null, savedDraftBytes: dBytes}
          : {}),
        lastSavedAt: updatedAt,
      };
    } catch (err) {
      return {
        ok: false,
        pagesSaved: shouldWritePages,
        draftSaved: shouldWriteDraft,
        pdfOptionsSaved: shouldWriteOptions,
        unavailable: isUnavailableError(err),
        errorMessage: classifyStorageError(err),
      };
    }
  });
}
