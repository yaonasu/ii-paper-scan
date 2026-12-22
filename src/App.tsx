import {useCallback, useEffect, useRef, useState} from 'react';
import {AlertCircle, RefreshCw, X} from 'lucide-react';
import {CameraScreen} from '@/src/components/CameraScreen';
import {ConfirmDialog, LoadingOverlay} from '@/src/components/ConfirmDialog';
import {CropScreen} from '@/src/components/CropScreen';
import {EnhanceScreen} from '@/src/components/EnhanceScreen';
import {ExportScreen} from '@/src/components/ExportScreen';
import {HomeScreen} from '@/src/components/HomeScreen';
import {PagesScreen} from '@/src/components/PagesScreen';
import {SettingsScreen} from '@/src/components/SettingsScreen';
import {useSWUpdate} from '@/src/hooks/useSWUpdate';
import type {
  ActiveDraft,
  EnhanceSettings,
  OpenCVStatus,
  OrientationMode,
  PdfExportOptions,
  Quad,
  ScanPage,
  Screen,
} from '@/src/types';
import {DEFAULT_ENHANCE} from '@/src/types';
import {createPageId} from '@/src/utils/format';
import {
  computeWarpedSize,
  createFallbackQuad,
  detectQuadOrientation,
  validateQuad,
} from '@/src/utils/geometry';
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
import {
  clearWorkData,
  commitPagesAndClearDraft,
  computeOverallStorageState,
  createDefaultPdfOptions,
  createEmptyCategories,
  disableAutoSaveAndDeleteWorkData,
  flushStorageQueue,
  getWorkDataGeneration,
  loadWorkspace,
  normalizeOrientation,
  saveDraft,
  savePages,
  savePdfOptions,
  saveWorkspaceSnapshot,
  type CategorySaveState,
  type HydrationState,
  type SaveCategory,
  type SaveResult,
  type StorageStatus,
  type StoredDraftRecord,
} from '@/src/utils/storage';

function releaseCanvas(canvas: HTMLCanvasElement | null | undefined): void {
  if (!canvas) return;
  canvas.width = 0;
  canvas.height = 0;
}

function makeInitialStorageStatus(): StorageStatus {
  return {
    hydration: 'loading',
    writesPaused: false,
    state: 'loading',
    savedPageCount: 0,
    hasSavedDraft: false,
    savedPagesBytes: 0,
    savedDraftBytes: 0,
    savedBytes: 0,
    lastSavedAt: null,
    errorMessage: null,
    deleteErrorMessage: null,
    persisted: null,
    categories: createEmptyCategories(),
  };
}

interface InternalStorageMeta {
  hydration: HydrationState;
  writesPaused: boolean;
  savedPageCount: number;
  hasSavedDraft: boolean;
  savedPagesBytes: number;
  savedDraftBytes: number;
  lastSavedAt: number | null;
  deleteErrorMessage: string | null;
  persisted: boolean | null;
  categories: Record<SaveCategory, CategorySaveState>;
}

function buildStatus(meta: InternalStorageMeta, autoSaveEnabled: boolean): StorageStatus {
  const overall = computeOverallStorageState({
    hydration: meta.hydration,
    autoSaveEnabled,
    writesPaused: meta.writesPaused,
    savedPageCount: meta.savedPageCount,
    hasSavedDraft: meta.hasSavedDraft,
    deleteErrorMessage: meta.deleteErrorMessage,
    categories: meta.categories,
  });
  return {
    hydration: meta.hydration,
    writesPaused: meta.writesPaused,
    state: overall.state,
    savedPageCount: meta.savedPageCount,
    hasSavedDraft: meta.hasSavedDraft,
    savedPagesBytes: meta.savedPagesBytes,
    savedDraftBytes: meta.savedDraftBytes,
    savedBytes: meta.savedPagesBytes + meta.savedDraftBytes,
    lastSavedAt: meta.lastSavedAt,
    errorMessage: overall.errorMessage,
    deleteErrorMessage: meta.deleteErrorMessage,
    persisted: meta.persisted,
    categories: {
      pages: {...meta.categories.pages},
      draft: {...meta.categories.draft},
      pdfOptions: {...meta.categories.pdfOptions},
    },
  };
}

export default function App() {
  const [screen, setScreen] = useState<Screen>('home');
  const [settingsSection, setSettingsSection] = useState<'license' | undefined>(undefined);
  const [pages, setPages] = useState<ScanPage[]>([]);
  const [draft, setDraft] = useState<ActiveDraft | null>(null);
  const [pdfOptions, setPdfOptions] = useState<PdfExportOptions>(() => createDefaultPdfOptions());
  const [autoSaveEnabled, setAutoSaveEnabled] = useState<boolean>(true);
  const [storageStatus, setStorageStatus] = useState<StorageStatus>(() => makeInitialStorageStatus());
  const [opencvStatus, setOpencvStatus] = useState<OpenCVStatus>({state: 'idle'});
  const [busy, setBusy] = useState<{message: string; subMessage?: string} | null>(null);
  const [toastError, setToastError] = useState<string | null>(null);

  // Startup hydration failure recovery dialog (R28-1)
  const [hydrationDialogOpen, setHydrationDialogOpen] = useState(false);
  // Explicit confirmation before retrying hydration when unsaved in-memory work exists (R28-8)
  const [retryHydrationWarning, setRetryHydrationWarning] = useState<{open: boolean; summary: string}>({
    open: false,
    summary: '',
  });
  // Explicit confirmation dialog when updating PWA with unsaved/failed/paused data (R28-6)
  const [updateWarning, setUpdateWarning] = useState<{open: boolean; reason: string}>({
    open: false,
    reason: '',
  });
  // Pending failed delete action for one-tap retry (R28-5)
  const [pendingDeleteAction, setPendingDeleteAction] = useState<'clear' | 'disable' | null>(null);
  // Dismissible compact save-error banner counter so new errors re-appear (R28-3)
  const [errorBannerSeq, setErrorBannerSeq] = useState(0);
  const [dismissedErrorBannerSeq, setDismissedErrorBannerSeq] = useState(0);

  const {updateAvailable, applyUpdate} = useSWUpdate();

  const screenRef = useRef<Screen>('home');
  const pagesRef = useRef<ScanPage[]>([]);
  const draftRef = useRef<ActiveDraft | null>(null);
  const pdfOptionsRef = useRef<PdfExportOptions>(pdfOptions);
  const autoSaveEnabledRef = useRef<boolean>(true);
  const storageMetaRef = useRef<InternalStorageMeta>({
    hydration: 'loading',
    writesPaused: false,
    savedPageCount: 0,
    hasSavedDraft: false,
    savedPagesBytes: 0,
    savedDraftBytes: 0,
    lastSavedAt: null,
    deleteErrorMessage: null,
    persisted: null,
    categories: createEmptyCategories(),
  });
  const storageStatusRef = useRef<StorageStatus>(storageStatus);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const isWarpingRef = useRef(false);
  const isCommittingPageRef = useRef(false);
  const isDeletingRef = useRef(false);
  const isHydratingRef = useRef(false);

  // Track monotonic request sequence per category so older async results never overwrite newer states
  const categoryReqSeqRef = useRef<Record<SaveCategory, number>>({
    pages: 0,
    draft: 0,
    pdfOptions: 0,
  });

  // Track in-flight Blob encodings so PWA update waits for them (R28-6)
  const inFlightEncodesRef = useRef<Set<Promise<unknown>>>(new Set());

  // Cached encoded blobs for the active draft so corner drags & slider tweaks avoid redundant JPEG encoding
  const draftBlobsRef = useRef<{
    originalCanvas: HTMLCanvasElement | null;
    originalBlob: Blob | null;
    warpedCanvas: HTMLCanvasElement | null;
    warpedBlob: Blob | null;
  }>({
    originalCanvas: null,
    originalBlob: null,
    warpedCanvas: null,
    warpedBlob: null,
  });
  const draftBlobSeqRef = useRef(0);
  const enhanceSaveTimerRef = useRef<number | null>(null);
  const pdfOptionsSaveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    screenRef.current = screen;
  }, [screen]);

  useEffect(() => {
    pagesRef.current = pages;
  }, [pages]);

  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  useEffect(() => {
    pdfOptionsRef.current = pdfOptions;
  }, [pdfOptions]);

  useEffect(() => {
    autoSaveEnabledRef.current = autoSaveEnabled;
  }, [autoSaveEnabled]);

  const commitStorageMeta = useCallback((nextAutoSave?: boolean) => {
    const enabled = nextAutoSave ?? autoSaveEnabledRef.current;
    const status = buildStatus(storageMetaRef.current, enabled);
    storageStatusRef.current = status;
    setStorageStatus(status);
    return status;
  }, []);

  const triggerErrorBanner = useCallback(() => {
    setErrorBannerSeq((s) => s + 1);
  }, []);

  const canWriteAutomatically = useCallback((): boolean => {
    const meta = storageMetaRef.current;
    return (
      meta.hydration === 'ready' &&
      !meta.writesPaused &&
      autoSaveEnabledRef.current &&
      !isDeletingRef.current
    );
  }, []);

  const cancelPendingDebouncedSaves = useCallback(() => {
    if (enhanceSaveTimerRef.current !== null) {
      window.clearTimeout(enhanceSaveTimerRef.current);
      enhanceSaveTimerRef.current = null;
    }
    if (pdfOptionsSaveTimerRef.current !== null) {
      window.clearTimeout(pdfOptionsSaveTimerRef.current);
      pdfOptionsSaveTimerRef.current = null;
    }
  }, []);

  const markCategorySaving = useCallback(
    (cats: SaveCategory[]) => {
      const meta = storageMetaRef.current;
      for (const c of cats) {
        meta.categories[c] = {
          state: 'saving',
          errorMessage: meta.categories[c].errorMessage,
          dirty: true,
        };
      }
      commitStorageMeta();
    },
    [commitStorageMeta],
  );

  // R28-3: Strict per-category result application.
  // Success in one category NEVER clears an error in another category.
  const applyCategoryResult = useCallback(
    (
      cat: SaveCategory,
      reqSeq: number,
      res: SaveResult,
      expectedGen: number,
    ) => {
      if (res.skipped || expectedGen !== getWorkDataGeneration()) return;
      if (reqSeq !== categoryReqSeqRef.current[cat]) return;

      const meta = storageMetaRef.current;
      if (!res.ok) {
        if (res.unavailable) {
          meta.hydration = 'unavailable';
          meta.writesPaused = true;
        }
        meta.categories[cat] = {
          state: 'error',
          errorMessage: res.errorMessage ?? '自動保存に失敗しました。',
          dirty: true,
        };
        commitStorageMeta();
        triggerErrorBanner();
        return;
      }

      meta.categories[cat] = {state: 'saved', errorMessage: null, dirty: false};
      if (cat === 'pages') {
        if (typeof res.savedPageCount === 'number') meta.savedPageCount = res.savedPageCount;
        if (typeof res.savedPagesBytes === 'number') meta.savedPagesBytes = res.savedPagesBytes;
      } else if (cat === 'draft') {
        if (typeof res.hasSavedDraft === 'boolean') meta.hasSavedDraft = res.hasSavedDraft;
        if (typeof res.savedDraftBytes === 'number') meta.savedDraftBytes = res.savedDraftBytes;
      }
      if (res.lastSavedAt) meta.lastSavedAt = res.lastSavedAt;
      if (res.persisted !== undefined && res.persisted !== null) {
        meta.persisted = res.persisted;
      }
      commitStorageMeta();
    },
    [commitStorageMeta, triggerErrorBanner],
  );

  const applyAtomicPagesAndDraftResult = useCallback(
    (
      pSeq: number,
      dSeq: number,
      res: SaveResult,
      expectedGen: number,
    ) => {
      if (res.skipped || expectedGen !== getWorkDataGeneration()) return;
      const meta = storageMetaRef.current;

      if (!res.ok) {
        if (res.unavailable) {
          meta.hydration = 'unavailable';
          meta.writesPaused = true;
        }
        const msg = res.errorMessage ?? 'ページ確定データの自動保存に失敗しました。';
        // Preserve last committed savedPageCount/hasSavedDraft/bytes on rollback (R28-2/R28-3)!
        if (res.pagesSaved !== false && pSeq === categoryReqSeqRef.current.pages) {
          meta.categories.pages = {state: 'error', errorMessage: msg, dirty: true};
        }
        if (res.draftSaved !== false && dSeq === categoryReqSeqRef.current.draft) {
          meta.categories.draft = {state: 'error', errorMessage: msg, dirty: true};
        }
        commitStorageMeta();
        triggerErrorBanner();
        return;
      }

      if (res.pagesSaved !== false && pSeq === categoryReqSeqRef.current.pages) {
        meta.categories.pages = {state: 'saved', errorMessage: null, dirty: false};
        if (typeof res.savedPageCount === 'number') meta.savedPageCount = res.savedPageCount;
        if (typeof res.savedPagesBytes === 'number') meta.savedPagesBytes = res.savedPagesBytes;
      }
      if (res.draftSaved !== false && dSeq === categoryReqSeqRef.current.draft) {
        meta.categories.draft = {state: 'saved', errorMessage: null, dirty: false};
        if (typeof res.hasSavedDraft === 'boolean') meta.hasSavedDraft = res.hasSavedDraft;
        if (typeof res.savedDraftBytes === 'number') meta.savedDraftBytes = res.savedDraftBytes;
      }
      if (res.lastSavedAt) meta.lastSavedAt = res.lastSavedAt;
      if (res.persisted !== undefined && res.persisted !== null) {
        meta.persisted = res.persisted;
      }
      commitStorageMeta();
    },
    [commitStorageMeta, triggerErrorBanner],
  );

  const applySnapshotResult = useCallback(
    (
      pSeq: number,
      dSeq: number,
      oSeq: number,
      res: SaveResult,
      expectedGen: number,
    ) => {
      if (res.skipped || expectedGen !== getWorkDataGeneration()) return;
      const meta = storageMetaRef.current;

      if (!res.ok) {
        if (res.unavailable) {
          meta.hydration = 'unavailable';
          meta.writesPaused = true;
        }
        const msg = res.errorMessage ?? '作業データの自動保存に失敗しました。';
        if (res.pagesSaved !== false && pSeq === categoryReqSeqRef.current.pages) {
          meta.categories.pages = {state: 'error', errorMessage: msg, dirty: true};
        }
        if (res.draftSaved !== false && dSeq === categoryReqSeqRef.current.draft) {
          meta.categories.draft = {state: 'error', errorMessage: msg, dirty: true};
        }
        if (res.pdfOptionsSaved !== false && oSeq === categoryReqSeqRef.current.pdfOptions) {
          meta.categories.pdfOptions = {state: 'error', errorMessage: msg, dirty: true};
        }
        commitStorageMeta();
        triggerErrorBanner();
        return;
      }

      if (res.pagesSaved !== false && pSeq === categoryReqSeqRef.current.pages) {
        meta.categories.pages = {state: 'saved', errorMessage: null, dirty: false};
        if (typeof res.savedPageCount === 'number') meta.savedPageCount = res.savedPageCount;
        if (typeof res.savedPagesBytes === 'number') meta.savedPagesBytes = res.savedPagesBytes;
      }
      if (res.draftSaved !== false && dSeq === categoryReqSeqRef.current.draft) {
        meta.categories.draft = {state: 'saved', errorMessage: null, dirty: false};
        if (typeof res.hasSavedDraft === 'boolean') meta.hasSavedDraft = res.hasSavedDraft;
        if (typeof res.savedDraftBytes === 'number') meta.savedDraftBytes = res.savedDraftBytes;
      }
      if (res.pdfOptionsSaved !== false && oSeq === categoryReqSeqRef.current.pdfOptions) {
        meta.categories.pdfOptions = {state: 'saved', errorMessage: null, dirty: false};
      }
      if (res.lastSavedAt) meta.lastSavedAt = res.lastSavedAt;
      if (res.persisted !== undefined && res.persisted !== null) {
        meta.persisted = res.persisted;
      }
      commitStorageMeta();
    },
    [commitStorageMeta, triggerErrorBanner],
  );

  const trackEncode = useCallback(<T,>(promise: Promise<T>): Promise<T> => {
    inFlightEncodesRef.current.add(promise);
    promise.finally(() => {
      inFlightEncodesRef.current.delete(promise);
    });
    return promise;
  }, []);

  const encodeDraftRecord = useCallback(
    async (
      targetDraft: ActiveDraft,
      activeScreen: 'crop' | 'enhance',
      seqCheck?: number,
    ): Promise<StoredDraftRecord | null> => {
      const cache = draftBlobsRef.current;
      let originalBlob =
        cache.originalCanvas === targetDraft.originalCanvas ? cache.originalBlob : null;
      if (!originalBlob) {
        originalBlob = await trackEncode(
          canvasToBlob(targetDraft.originalCanvas, 'image/jpeg', 0.9),
        );
        if (seqCheck !== undefined && seqCheck !== draftBlobSeqRef.current) {
          return null;
        }
        cache.originalCanvas = targetDraft.originalCanvas;
        cache.originalBlob = originalBlob;
      }

      let warpedBlob: Blob | null = null;
      if (targetDraft.warpedCanvas) {
        warpedBlob =
          cache.warpedCanvas === targetDraft.warpedCanvas ? cache.warpedBlob : null;
        if (!warpedBlob) {
          warpedBlob = await trackEncode(
            canvasToBlob(targetDraft.warpedCanvas, 'image/jpeg', 0.94),
          );
          if (seqCheck !== undefined && seqCheck !== draftBlobSeqRef.current) {
            return null;
          }
          cache.warpedCanvas = targetDraft.warpedCanvas;
          cache.warpedBlob = warpedBlob;
        }
      } else {
        cache.warpedCanvas = null;
        cache.warpedBlob = null;
      }

      return {
        editingPageId: targetDraft.editingPageId,
        originalBlob,
        originalWidth: targetDraft.originalWidth,
        originalHeight: targetDraft.originalHeight,
        detectedQuad: targetDraft.detectedQuad,
        quad: targetDraft.quad,
        aspectPreset: 'a4',
        orientation: targetDraft.orientation,
        warpedBlob,
        enhance: {...targetDraft.enhance},
        sourceKind: targetDraft.sourceKind,
        activeScreen: activeScreen === 'enhance' && warpedBlob ? 'enhance' : 'crop',
        updatedAt: Date.now(),
      };
    },
    [trackEncode],
  );

  const persistPages = useCallback(
    (nextPages: ScanPage[]) => {
      if (!canWriteAutomatically()) {
        if (storageMetaRef.current.hydration === 'ready' && autoSaveEnabledRef.current) {
          storageMetaRef.current.categories.pages.dirty = true;
          commitStorageMeta();
        }
        return;
      }
      const gen = getWorkDataGeneration();
      const reqSeq = ++categoryReqSeqRef.current.pages;
      markCategorySaving(['pages']);
      savePages(nextPages, gen).then((res) => applyCategoryResult('pages', reqSeq, res, gen));
    },
    [applyCategoryResult, canWriteAutomatically, commitStorageMeta, markCategorySaving],
  );

  const persistDraft = useCallback(
    (nextDraft: ActiveDraft | null, activeScreen: 'crop' | 'enhance'): Promise<void> => {
      if (enhanceSaveTimerRef.current !== null) {
        window.clearTimeout(enhanceSaveTimerRef.current);
        enhanceSaveTimerRef.current = null;
      }
      const seq = ++draftBlobSeqRef.current;

      if (nextDraft === null) {
        draftBlobsRef.current = {
          originalCanvas: null,
          originalBlob: null,
          warpedCanvas: null,
          warpedBlob: null,
        };
      }

      if (!canWriteAutomatically()) {
        if (storageMetaRef.current.hydration === 'ready' && autoSaveEnabledRef.current) {
          storageMetaRef.current.categories.draft.dirty = true;
          commitStorageMeta();
        }
        return Promise.resolve();
      }

      const gen = getWorkDataGeneration();
      const reqSeq = ++categoryReqSeqRef.current.draft;
      markCategorySaving(['draft']);

      if (nextDraft === null) {
        return saveDraft(null, gen).then((res) =>
          applyCategoryResult('draft', reqSeq, res, gen),
        );
      }

      return encodeDraftRecord(nextDraft, activeScreen, seq)
        .then((record) => {
          if (
            !record ||
            seq !== draftBlobSeqRef.current ||
            gen !== getWorkDataGeneration() ||
            !canWriteAutomatically()
          ) {
            return;
          }
          return saveDraft(record, gen).then((res) =>
            applyCategoryResult('draft', reqSeq, res, gen),
          );
        })
        .catch(() => {
          if (
            seq !== draftBlobSeqRef.current ||
            gen !== getWorkDataGeneration() ||
            reqSeq !== categoryReqSeqRef.current.draft
          ) {
            return;
          }
          storageMetaRef.current.categories.draft = {
            state: 'error',
            errorMessage:
              '編集中のデータを自動保存できませんでした。PDFを出力して保存することをおすすめします。',
            dirty: true,
          };
          commitStorageMeta();
          triggerErrorBanner();
        });
    },
    [
      applyCategoryResult,
      canWriteAutomatically,
      commitStorageMeta,
      encodeDraftRecord,
      markCategorySaving,
      triggerErrorBanner,
    ],
  );

  const schedulePersistDraftEnhance = useCallback(
    (nextDraft: ActiveDraft) => {
      if (storageMetaRef.current.hydration !== 'ready' || !autoSaveEnabledRef.current) return;
      storageMetaRef.current.categories.draft.dirty = true;
      commitStorageMeta();

      if (enhanceSaveTimerRef.current !== null) {
        window.clearTimeout(enhanceSaveTimerRef.current);
      }
      if (!canWriteAutomatically()) return;

      enhanceSaveTimerRef.current = window.setTimeout(() => {
        enhanceSaveTimerRef.current = null;
        if (draftRef.current && canWriteAutomatically()) {
          persistDraft(draftRef.current, 'enhance');
        }
      }, 280);
    },
    [canWriteAutomatically, commitStorageMeta, persistDraft],
  );

  const persistPdfOptionsNow = useCallback(
    (optionsToSave: PdfExportOptions): Promise<void> => {
      if (pdfOptionsSaveTimerRef.current !== null) {
        window.clearTimeout(pdfOptionsSaveTimerRef.current);
        pdfOptionsSaveTimerRef.current = null;
      }
      if (!canWriteAutomatically()) {
        if (storageMetaRef.current.hydration === 'ready' && autoSaveEnabledRef.current) {
          storageMetaRef.current.categories.pdfOptions.dirty = true;
          commitStorageMeta();
        }
        return Promise.resolve();
      }
      const gen = getWorkDataGeneration();
      const reqSeq = ++categoryReqSeqRef.current.pdfOptions;
      markCategorySaving(['pdfOptions']);
      return savePdfOptions(optionsToSave, gen).then((res) =>
        applyCategoryResult('pdfOptions', reqSeq, res, gen),
      );
    },
    [applyCategoryResult, canWriteAutomatically, commitStorageMeta, markCategorySaving],
  );

  const handleChangePdfOptions = useCallback(
    (nextOptions: PdfExportOptions) => {
      if (storageMetaRef.current.hydration === 'loading') return;
      pdfOptionsRef.current = nextOptions;
      setPdfOptions(nextOptions);
      if (
        !autoSaveEnabledRef.current ||
        storageMetaRef.current.hydration === 'unavailable'
      ) {
        return;
      }

      // Mark dirty even when writesPaused after failed startup hydration (R28-8)
      storageMetaRef.current.categories.pdfOptions.dirty = true;
      commitStorageMeta();

      if (pdfOptionsSaveTimerRef.current !== null) {
        window.clearTimeout(pdfOptionsSaveTimerRef.current);
      }
      if (!canWriteAutomatically()) return;

      pdfOptionsSaveTimerRef.current = window.setTimeout(() => {
        pdfOptionsSaveTimerRef.current = null;
        if (canWriteAutomatically()) {
          persistPdfOptionsNow(pdfOptionsRef.current);
        }
      }, 300);
    },
    [canWriteAutomatically, commitStorageMeta, persistPdfOptionsNow],
  );

  // R28-1: Safe startup hydration. Blocks mutating UI until completed or failed/timed out.
  // Never overwrites existing IndexedDB data when hydration fails.
  const runHydration = useCallback(async () => {
    if (isHydratingRef.current) return;
    isHydratingRef.current = true;
    cancelPendingDebouncedSaves();

    storageMetaRef.current.hydration = 'loading';
    commitStorageMeta();

    try {
      const loaded = await loadWorkspace();

      if (!loaded.ok) {
        storageMetaRef.current = {
          ...storageMetaRef.current,
          hydration: loaded.hydration,
          writesPaused: true,
          savedPageCount: loaded.savedPageCount,
          hasSavedDraft: loaded.hasSavedDraft,
          savedPagesBytes: loaded.savedPagesBytes,
          savedDraftBytes: loaded.savedDraftBytes,
          lastSavedAt: loaded.lastSavedAt,
          persisted: loaded.persisted,
          deleteErrorMessage: null,
          categories: {
            pages: {
              state: 'error',
              errorMessage: loaded.errorMessage,
              dirty: pagesRef.current.length > 0,
            },
            draft: {
              state: 'idle',
              errorMessage: null,
              dirty: draftRef.current !== null,
            },
            pdfOptions: {
              state: 'idle',
              errorMessage: null,
              dirty: false,
            },
          },
        };
        commitStorageMeta();
        if (loaded.hydration === 'error') {
          setHydrationDialogOpen(true);
        }
        return;
      }

      // Hydration succeeded! Replace pages, draft, and pdfOptions atomically as one cohesive state (R28-8).
      const prevDraft = draftRef.current;
      if (prevDraft) {
        releaseCanvas(prevDraft.originalCanvas);
        releaseCanvas(prevDraft.warpedCanvas);
      }
      draftRef.current = null;
      setDraft(null);
      draftBlobSeqRef.current += 1;
      draftBlobsRef.current = {
        originalCanvas: null,
        originalBlob: null,
        warpedCanvas: null,
        warpedBlob: null,
      };

      autoSaveEnabledRef.current = loaded.autoSaveEnabled;
      setAutoSaveEnabled(loaded.autoSaveEnabled);
      pdfOptionsRef.current = loaded.pdfOptions;
      setPdfOptions(loaded.pdfOptions);

      pagesRef.current = loaded.autoSaveEnabled ? loaded.pages : [];
      setPages(loaded.autoSaveEnabled ? loaded.pages : []);

      storageMetaRef.current = {
        hydration: 'ready',
        writesPaused: false,
        savedPageCount: loaded.savedPageCount,
        hasSavedDraft: loaded.hasSavedDraft,
        savedPagesBytes: loaded.savedPagesBytes,
        savedDraftBytes: loaded.savedDraftBytes,
        lastSavedAt: loaded.lastSavedAt,
        deleteErrorMessage: null,
        persisted: loaded.persisted,
        categories: {
          pages: {
            state: loaded.corruptSkipped
              ? 'error'
              : loaded.autoSaveEnabled && loaded.savedPageCount > 0
                ? 'saved'
                : 'idle',
            errorMessage: loaded.corruptSkipped ? loaded.errorMessage : null,
            dirty: false,
          },
          draft: {
            state: loaded.autoSaveEnabled && loaded.hasSavedDraft ? 'saved' : 'idle',
            errorMessage: null,
            dirty: false,
          },
          pdfOptions: {
            state: loaded.autoSaveEnabled && loaded.hasStoredPdfOptions ? 'saved' : 'idle',
            errorMessage: null,
            dirty: false,
          },
        },
      };

      if (loaded.autoSaveEnabled && loaded.draft) {
        try {
          const origCanvas = await blobToCanvas(loaded.draft.originalBlob);
          let warpedCanvas: HTMLCanvasElement | null = null;
          if (loaded.draft.warpedBlob && loaded.draft.activeScreen === 'enhance') {
            try {
              warpedCanvas = await blobToCanvas(loaded.draft.warpedBlob);
            } catch {
              warpedCanvas = null;
            }
          }

          draftBlobsRef.current = {
            originalCanvas: origCanvas,
            originalBlob: loaded.draft.originalBlob,
            warpedCanvas,
            warpedBlob: warpedCanvas ? loaded.draft.warpedBlob : null,
          };

          const restoredDraft: ActiveDraft = {
            editingPageId: loaded.draft.editingPageId,
            originalCanvas: origCanvas,
            originalWidth: origCanvas.width,
            originalHeight: origCanvas.height,
            detectedQuad: loaded.draft.detectedQuad,
            quad: loaded.draft.quad,
            aspectPreset: 'a4',
            orientation: normalizeOrientation(loaded.draft.orientation, loaded.draft.quad),
            warpedCanvas,
            enhance: loaded.draft.enhance,
            sourceKind: loaded.draft.sourceKind,
          };

          draftRef.current = restoredDraft;
          setDraft(restoredDraft);
          setScreen(warpedCanvas && loaded.draft.activeScreen === 'enhance' ? 'enhance' : 'crop');
        } catch {
          storageMetaRef.current.categories.draft = {
            state: 'error',
            errorMessage:
              '保存されていた編集中のデータを復元できませんでした。既存データ保護のため再試行するか、ページ一覧を確認してください。',
            dirty: false,
          };
          if (screenRef.current === 'crop' || screenRef.current === 'enhance') {
            setScreen(loaded.pages.length > 0 ? 'pages' : 'home');
          }
          triggerErrorBanner();
        }
      } else if (screenRef.current === 'crop' || screenRef.current === 'enhance') {
        setScreen(loaded.autoSaveEnabled && loaded.pages.length > 0 ? 'pages' : 'home');
      }

      setHydrationDialogOpen(false);
      commitStorageMeta(loaded.autoSaveEnabled);
      if (loaded.corruptSkipped) {
        triggerErrorBanner();
      }
    } finally {
      isHydratingRef.current = false;
    }
  }, [cancelPendingDebouncedSaves, commitStorageMeta, triggerErrorBanner]);

  useEffect(() => {
    runHydration();
    return () => {
      cancelPendingDebouncedSaves();
    };
  }, [cancelPendingDebouncedSaves, runHydration]);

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

  const discardDraft = useCallback(
    (persistRemoval = true) => {
      if (enhanceSaveTimerRef.current !== null) {
        window.clearTimeout(enhanceSaveTimerRef.current);
        enhanceSaveTimerRef.current = null;
      }
      const prev = draftRef.current;
      if (prev) {
        releaseCanvas(prev.originalCanvas);
        releaseCanvas(prev.warpedCanvas);
      }
      draftRef.current = null;
      setDraft(null);
      if (persistRemoval) {
        persistDraft(null, 'crop');
      } else {
        draftBlobSeqRef.current += 1;
        draftBlobsRef.current = {
          originalCanvas: null,
          originalBlob: null,
          warpedCanvas: null,
          warpedBlob: null,
        };
      }
    },
    [persistDraft],
  );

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
      if (storageMetaRef.current.hydration === 'loading') {
        releaseCanvas(canvas);
        return;
      }
      discardDraft(false);
      const detected =
        preDetectedQuad ?? (isOpenCVReady() ? detectPaperQuad(canvas, 640) : null);
      const initialQuad =
        detected && validateQuad(detected, canvas.width, canvas.height).valid
          ? detected
          : createFallbackQuad(canvas.width, canvas.height);
      const initialOrientation = detectQuadOrientation(initialQuad);

      const nextDraft: ActiveDraft = {
        editingPageId: null,
        originalCanvas: canvas,
        originalWidth: canvas.width,
        originalHeight: canvas.height,
        detectedQuad: detected,
        quad: initialQuad,
        aspectPreset: 'a4',
        orientation: initialOrientation,
        warpedCanvas: null,
        enhance: {...DEFAULT_ENHANCE},
        sourceKind,
      };
      draftRef.current = nextDraft;
      setDraft(nextDraft);
      setScreen('crop');
      persistDraft(nextDraft, 'crop');
    },
    [discardDraft, persistDraft],
  );

  const handleCapture = useCallback(
    (canvas: HTMLCanvasElement, detectedQuad: Quad | null) => {
      beginDraftFromCanvas(canvas, 'camera', detectedQuad);
    },
    [beginDraftFromCanvas],
  );

  const handlePickFile = useCallback(
    async (file: File) => {
      if (storageMetaRef.current.hydration === 'loading') return;
      setBusy({message: '画像を読み込んでいます…'});
      try {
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

  const handleConfirmWarp = useCallback(async () => {
    if (!draft || isWarpingRef.current || storageMetaRef.current.hydration === 'loading') return;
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
      const {width, height} = computeWarpedSize(draft.quad, draft.orientation);
      const tSize = performance.now();
      const warped = await warpPerspectiveQuad(
        draft.originalCanvas,
        draft.quad,
        width,
        height,
      );
      const tWarped = performance.now();
      const current = draftRef.current;
      if (!current) {
        releaseCanvas(warped);
        return;
      }
      releaseCanvas(current.warpedCanvas);
      const updatedDraft: ActiveDraft = {...current, warpedCanvas: warped};
      draftRef.current = updatedDraft;
      setDraft(updatedDraft);
      setScreen('enhance');
      persistDraft(updatedDraft, 'enhance');
      if (import.meta.env.DEV) {
        console.debug('[ii-paper-scan][handleConfirmWarp]', {
          input: `${draft.originalWidth}x${draft.originalHeight}`,
          output: `${width}x${height}`,
          orientation: draft.orientation,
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
  }, [draft, ensureOpenCV, persistDraft, showError]);

  // R28-2: Confirm page and delete active draft in a SINGLE atomic IndexedDB transaction.
  const handleConfirmPage = useCallback(async () => {
    if (
      !draft ||
      !draft.warpedCanvas ||
      isCommittingPageRef.current ||
      storageMetaRef.current.hydration === 'loading'
    ) {
      return;
    }
    isCommittingPageRef.current = true;
    setBusy({message: 'ページを仕上げています…'});
    let processedCanvas: HTMLCanvasElement | null = null;
    try {
      processedCanvas = applyImageEnhancement(draft.warpedCanvas, draft.enhance);
      const [originalBlob, warpedBlob, processedBlob] = await trackEncode(
        Promise.all([
          canvasToBlob(draft.originalCanvas, 'image/jpeg', 0.9),
          canvasToBlob(draft.warpedCanvas, 'image/jpeg', 0.94),
          canvasToBlob(processedCanvas, 'image/jpeg', 0.92),
        ]),
      );
      const thumbnailUrl = renderThumbnailDataUrl(processedCanvas, 380);

      const newPage: ScanPage = {
        id: draft.editingPageId ?? createPageId(),
        originalBlob,
        originalWidth: draft.originalWidth,
        originalHeight: draft.originalHeight,
        quad: draft.quad,
        detectedQuad: draft.detectedQuad,
        aspectPreset: 'a4',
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

      const prevPages = pagesRef.current;
      const nextPages = draft.editingPageId
        ? prevPages.map((p) => (p.id === draft.editingPageId ? newPage : p))
        : [...prevPages, newPage];
      pagesRef.current = nextPages;
      setPages(nextPages);

      // Release in-memory draft without firing a separate IndexedDB delete transaction.
      discardDraft(false);
      setScreen('pages');

      if (canWriteAutomatically()) {
        const gen = getWorkDataGeneration();
        const pSeq = ++categoryReqSeqRef.current.pages;
        const dSeq = ++categoryReqSeqRef.current.draft;
        markCategorySaving(['pages', 'draft']);
        commitPagesAndClearDraft(nextPages, gen).then((res) =>
          applyAtomicPagesAndDraftResult(pSeq, dSeq, res, gen),
        );
      } else if (storageMetaRef.current.hydration === 'ready' && autoSaveEnabledRef.current) {
        storageMetaRef.current.categories.pages.dirty = true;
        storageMetaRef.current.categories.draft.dirty = true;
        commitStorageMeta();
      }
    } catch (err) {
      showError(err, 'ページの保存に失敗しました。メモリ不足の可能性があります。');
    } finally {
      releaseCanvas(processedCanvas);
      isCommittingPageRef.current = false;
      setBusy(null);
    }
  }, [
    applyAtomicPagesAndDraftResult,
    canWriteAutomatically,
    commitStorageMeta,
    discardDraft,
    draft,
    markCategorySaving,
    showError,
    trackEncode,
  ]);

  const handleReEditEnhance = useCallback(
    async (id: string) => {
      if (storageMetaRef.current.hydration === 'loading') return;
      const target = pagesRef.current.find((p) => p.id === id);
      if (!target) return;
      setBusy({message: 'ページを開いています…'});
      try {
        const [origCanvas, warpedCanvas] = await Promise.all([
          blobToCanvas(target.originalBlob),
          blobToCanvas(target.warpedBlob),
        ]);
        discardDraft(false);
        draftBlobsRef.current = {
          originalCanvas: origCanvas,
          originalBlob: target.originalBlob,
          warpedCanvas,
          warpedBlob: target.warpedBlob,
        };
        const nextDraft: ActiveDraft = {
          editingPageId: target.id,
          originalCanvas: origCanvas,
          originalWidth: target.originalWidth,
          originalHeight: target.originalHeight,
          detectedQuad: target.detectedQuad,
          quad: target.quad,
          aspectPreset: 'a4',
          orientation: normalizeOrientation(target.orientation, target.quad),
          warpedCanvas,
          enhance: {...target.enhance},
          sourceKind: 'file',
        };
        draftRef.current = nextDraft;
        setDraft(nextDraft);
        setScreen('enhance');
        persistDraft(nextDraft, 'enhance');
      } catch (err) {
        showError(err, '再編集データの読み込みに失敗しました。');
      } finally {
        setBusy(null);
      }
    },
    [discardDraft, persistDraft, showError],
  );

  const handleReEditCrop = useCallback(
    async (id: string) => {
      if (storageMetaRef.current.hydration === 'loading') return;
      const target = pagesRef.current.find((p) => p.id === id);
      if (!target) return;
      setBusy({message: '元画像を開いています…'});
      try {
        const origCanvas = await blobToCanvas(target.originalBlob);
        discardDraft(false);
        draftBlobsRef.current = {
          originalCanvas: origCanvas,
          originalBlob: target.originalBlob,
          warpedCanvas: null,
          warpedBlob: null,
        };
        const nextDraft: ActiveDraft = {
          editingPageId: target.id,
          originalCanvas: origCanvas,
          originalWidth: target.originalWidth,
          originalHeight: target.originalHeight,
          detectedQuad: target.detectedQuad,
          quad: target.quad,
          aspectPreset: 'a4',
          orientation: normalizeOrientation(target.orientation, target.quad),
          warpedCanvas: null,
          enhance: {...target.enhance},
          sourceKind: 'file',
        };
        draftRef.current = nextDraft;
        setDraft(nextDraft);
        setScreen('crop');
        persistDraft(nextDraft, 'crop');
      } catch (err) {
        showError(err, '元画像の読み込みに失敗しました。');
      } finally {
        setBusy(null);
      }
    },
    [discardDraft, persistDraft, showError],
  );

  const handleMovePage = useCallback(
    (index: number, direction: -1 | 1) => {
      if (storageMetaRef.current.hydration === 'loading') return;
      const prev = pagesRef.current;
      const nextIdx = index + direction;
      if (nextIdx < 0 || nextIdx >= prev.length) return;
      const copy = [...prev];
      const tmp = copy[index];
      copy[index] = copy[nextIdx];
      copy[nextIdx] = tmp;
      pagesRef.current = copy;
      setPages(copy);
      persistPages(copy);
    },
    [persistPages],
  );

  const handleDeletePage = useCallback(
    (id: string) => {
      if (storageMetaRef.current.hydration === 'loading') return;
      const nextPages = pagesRef.current.filter((p) => p.id !== id);
      pagesRef.current = nextPages;
      setPages(nextPages);
      persistPages(nextPages);
    },
    [persistPages],
  );

  // R28-5: Never report deleted or zero saved counters until IndexedDB delete tx commits.
  const handleClearAll = useCallback(async () => {
    if (isDeletingRef.current || storageMetaRef.current.hydration === 'loading') return;
    isDeletingRef.current = true;
    cancelPendingDebouncedSaves();
    draftBlobSeqRef.current += 1;

    setBusy({message: '保存データを削除しています…'});
    try {
      const res = await clearWorkData(autoSaveEnabledRef.current);
      if (!res.ok) {
        // Keep existing saved counts/bytes intact because deletion did NOT succeed!
        storageMetaRef.current.deleteErrorMessage =
          res.errorMessage ??
          '保存データの削除に失敗しました。端末内に保存済みデータが残っている可能性があります。';
        setPendingDeleteAction('clear');
        commitStorageMeta();
        triggerErrorBanner();
        setToastError(storageMetaRef.current.deleteErrorMessage);
        return;
      }

      // IndexedDB delete succeeded — now clear in-memory work data and reset counters.
      discardDraft(false);
      pagesRef.current = [];
      setPages([]);
      const freshOptions = createDefaultPdfOptions();
      pdfOptionsRef.current = freshOptions;
      setPdfOptions(freshOptions);

      categoryReqSeqRef.current.pages += 1;
      categoryReqSeqRef.current.draft += 1;
      categoryReqSeqRef.current.pdfOptions += 1;

      storageMetaRef.current = {
        ...storageMetaRef.current,
        hydration: storageMetaRef.current.hydration === 'error' ? 'ready' : storageMetaRef.current.hydration,
        writesPaused: storageMetaRef.current.hydration === 'unavailable',
        savedPageCount: 0,
        hasSavedDraft: false,
        savedPagesBytes: 0,
        savedDraftBytes: 0,
        lastSavedAt: res.lastSavedAt ?? Date.now(),
        deleteErrorMessage: null,
        categories: createEmptyCategories(),
      };
      setPendingDeleteAction(null);
      commitStorageMeta();
    } finally {
      isDeletingRef.current = false;
      setBusy(null);
    }
  }, [cancelPendingDebouncedSaves, commitStorageMeta, discardDraft, triggerErrorBanner]);

  // R28-4 / R28-5: Turn auto-save OFF deleting ALL work data (incl. PDF filename/options),
  // keeping current in-memory work data intact during this session.
  const handleToggleAutoSave = useCallback(
    async (nextEnabled: boolean) => {
      if (isDeletingRef.current || storageMetaRef.current.hydration === 'loading') return;

      if (!nextEnabled) {
        isDeletingRef.current = true;
        cancelPendingDebouncedSaves();
        draftBlobSeqRef.current += 1;
        setBusy({message: '自動保存をオフにし、保存データを削除しています…'});
        try {
          const res = await disableAutoSaveAndDeleteWorkData();
          if (!res.ok) {
            // Do NOT report OFF or zero counts if transaction failed!
            storageMetaRef.current.deleteErrorMessage =
              res.errorMessage ??
              '保存済み作業データの削除に失敗しました。保存データが残っている可能性があります。';
            setPendingDeleteAction('disable');
            commitStorageMeta();
            triggerErrorBanner();
            setToastError(storageMetaRef.current.deleteErrorMessage);
            return;
          }

          autoSaveEnabledRef.current = false;
          setAutoSaveEnabled(false);

          categoryReqSeqRef.current.pages += 1;
          categoryReqSeqRef.current.draft += 1;
          categoryReqSeqRef.current.pdfOptions += 1;

          storageMetaRef.current = {
            ...storageMetaRef.current,
            savedPageCount: 0,
            hasSavedDraft: false,
            savedPagesBytes: 0,
            savedDraftBytes: 0,
            lastSavedAt: res.lastSavedAt ?? null,
            deleteErrorMessage: null,
            categories: createEmptyCategories(),
          };
          setPendingDeleteAction(null);
          commitStorageMeta(false);
        } finally {
          isDeletingRef.current = false;
          setBusy(null);
        }
        return;
      }

      // Turning ON (or re-enabling after OFF): save full current in-memory workspace snapshot.
      if (storageMetaRef.current.hydration === 'unavailable') {
        setToastError('この環境ではIndexedDBが利用できないため、自動保存を有効にできません。');
        return;
      }
      cancelPendingDebouncedSaves();
      autoSaveEnabledRef.current = true;
      setAutoSaveEnabled(true);
      storageMetaRef.current.writesPaused = false;
      storageMetaRef.current.deleteErrorMessage = null;
      setPendingDeleteAction(null);

      const gen = getWorkDataGeneration();
      const pSeq = ++categoryReqSeqRef.current.pages;
      const dSeq = ++categoryReqSeqRef.current.draft;
      const oSeq = ++categoryReqSeqRef.current.pdfOptions;
      markCategorySaving(['pages', 'draft', 'pdfOptions']);

      try {
        const currentDraft = draftRef.current;
        const activeScreen: 'crop' | 'enhance' =
          screenRef.current === 'enhance' && currentDraft?.warpedCanvas ? 'enhance' : 'crop';
        const draftRecord = currentDraft
          ? await encodeDraftRecord(currentDraft, activeScreen)
          : null;
        if (gen !== getWorkDataGeneration()) return;
        const res = await saveWorkspaceSnapshot(
          pagesRef.current,
          draftRecord,
          pdfOptionsRef.current,
          gen,
        );
        applySnapshotResult(pSeq, dSeq, oSeq, res, gen);
      } catch {
        applySnapshotResult(
          pSeq,
          dSeq,
          oSeq,
          {
            ok: false,
            errorMessage:
              '現在の作業データを保存できませんでした。PDFを出力して保存することをおすすめします。',
          },
          gen,
        );
      }
    },
    [
      applySnapshotResult,
      cancelPendingDebouncedSaves,
      commitStorageMeta,
      encodeDraftRecord,
      markCategorySaving,
      triggerErrorBanner,
    ],
  );

  // R28-8: Guard retry hydration when unsaved in-memory work data exists.
  const requestRetryHydration = useCallback(() => {
    const parts: string[] = [];
    if (pagesRef.current.length > 0) parts.push(`${pagesRef.current.length}ページ`);
    if (draftRef.current !== null) parts.push('編集中データ1件');
    if (storageMetaRef.current.categories.pdfOptions.dirty) parts.push('変更済みPDF出力設定');
    if (parts.length > 0) {
      setRetryHydrationWarning({
        open: true,
        summary: parts.join('・'),
      });
      return;
    }
    runHydration();
  }, [runHydration]);

  // Explicit retry for failed saves (R28-3) or paused hydration (R28-8)
  const handleRetrySave = useCallback(async () => {
    if (storageMetaRef.current.hydration === 'loading' || isDeletingRef.current) return;
    if (storageMetaRef.current.writesPaused) {
      requestRetryHydration();
      return;
    }
    if (!autoSaveEnabledRef.current) return;

    cancelPendingDebouncedSaves();
    const gen = getWorkDataGeneration();
    const pSeq = ++categoryReqSeqRef.current.pages;
    const dSeq = ++categoryReqSeqRef.current.draft;
    const oSeq = ++categoryReqSeqRef.current.pdfOptions;
    markCategorySaving(['pages', 'draft', 'pdfOptions']);

    try {
      const currentDraft = draftRef.current;
      const activeScreen: 'crop' | 'enhance' =
        screenRef.current === 'enhance' && currentDraft?.warpedCanvas ? 'enhance' : 'crop';
      const draftRecord = currentDraft
        ? await encodeDraftRecord(currentDraft, activeScreen)
        : null;
      if (gen !== getWorkDataGeneration()) return;
      const res = await saveWorkspaceSnapshot(
        pagesRef.current,
        draftRecord,
        pdfOptionsRef.current,
        gen,
      );
      applySnapshotResult(pSeq, dSeq, oSeq, res, gen);
    } catch {
      applySnapshotResult(
        pSeq,
        dSeq,
        oSeq,
        {
          ok: false,
          errorMessage:
            '再保存に失敗しました。容量不足等の可能性があります。PDFを出力して保存することをおすすめします。',
        },
        gen,
      );
    }
  }, [
    applySnapshotResult,
    cancelPendingDebouncedSaves,
    encodeDraftRecord,
    markCategorySaving,
    requestRetryHydration,
  ]);

  const handleRetryDelete = useCallback(async () => {
    if (pendingDeleteAction === 'disable') {
      await handleToggleAutoSave(false);
    } else if (pendingDeleteAction === 'clear') {
      await handleClearAll();
    }
  }, [handleClearAll, handleToggleAutoSave, pendingDeleteAction]);

  const handleRetakeFromCrop = useCallback(() => {
    if (storageMetaRef.current.hydration === 'loading') return;
    const sourceKind = draftRef.current?.sourceKind ?? 'camera';
    discardDraft(true);
    if (sourceKind === 'camera') {
      setScreen('camera');
    } else {
      fileInputRef.current?.click();
    }
  }, [discardDraft]);

  // R28-6: Safe PWA update check. Flush debounced saves, in-flight encodes, and IDB queue,
  // then verify NO unsaved/errored/paused work data remains before reloading.
  const handleApplyUpdate = useCallback(async () => {
    const hasMemoryData = pagesRef.current.length > 0 || draftRef.current !== null;

    if (canWriteAutomatically()) {
      const pendingFlushes: Promise<void>[] = [];
      if (enhanceSaveTimerRef.current !== null && draftRef.current) {
        const activeScreen: 'crop' | 'enhance' =
          screenRef.current === 'enhance' && draftRef.current.warpedCanvas ? 'enhance' : 'crop';
        pendingFlushes.push(persistDraft(draftRef.current, activeScreen));
      }
      if (pdfOptionsSaveTimerRef.current !== null) {
        pendingFlushes.push(persistPdfOptionsNow(pdfOptionsRef.current));
      }
      if (pendingFlushes.length > 0) {
        await Promise.allSettled(pendingFlushes);
      }
      if (inFlightEncodesRef.current.size > 0) {
        await Promise.allSettled([...inFlightEncodesRef.current]);
      }
      await flushStorageQueue();
    }

    const meta = storageMetaRef.current;
    const catList = [meta.categories.pages, meta.categories.draft, meta.categories.pdfOptions];
    const hasCategoryError = catList.some((c) => c.state === 'error');
    const hasCategoryDirtyOrSaving = catList.some((c) => c.dirty || c.state === 'saving');

    if (hasCategoryError || meta.deleteErrorMessage) {
      setUpdateWarning({
        open: true,
        reason:
          '端末内への自動保存に失敗しているデータがあります。このまま更新すると未保存の作業データが失われる可能性があります。更新をキャンセルし、PDF出力でデータを保護することをおすすめします。',
      });
      return;
    }

    if (meta.writesPaused && hasMemoryData) {
      setUpdateWarning({
        open: true,
        reason:
          '既存データ保護のため自動保存を一時停止しています。このまま更新すると現在のメモリ上の作業データは失われます。必要に応じてPDF出力後に更新してください。',
      });
      return;
    }

    if (!autoSaveEnabledRef.current && hasMemoryData) {
      setUpdateWarning({
        open: true,
        reason:
          '自動保存がオフになっています。このまま更新すると現在の作業データは失われます。PDF出力で保存してから更新することをおすすめします。',
      });
      return;
    }

    if (hasCategoryDirtyOrSaving || inFlightEncodesRef.current.size > 0) {
      setUpdateWarning({
        open: true,
        reason:
          '保存処理がまだ完了していないデータがあります。このまま更新すると未保存の変更が失われる可能性があります。少し待って再試行するか、PDF出力後に更新してください。',
      });
      return;
    }

    await applyUpdate();
  }, [applyUpdate, canWriteAutomatically, persistDraft, persistPdfOptionsNow]);

  // Warn before closing tab only when there is unsaved work risk
  const hasUnsavedRisk =
    (pages.length > 0 || draft !== null) &&
    (!autoSaveEnabled ||
      storageStatus.writesPaused ||
      storageStatus.state === 'error' ||
      storageStatus.state === 'unavailable' ||
      storageStatus.state === 'saving');

  useEffect(() => {
    if (!hasUnsavedRisk) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [hasUnsavedRisk]);

  const showSaveErrorBanner =
    storageStatus.hydration !== 'loading' &&
    !hydrationDialogOpen &&
    screen !== 'settings' &&
    (storageStatus.state === 'error' || Boolean(storageStatus.deleteErrorMessage)) &&
    errorBannerSeq > dismissedErrorBannerSeq;

  const renderScreen = () => {
    switch (screen) {
      case 'home':
        return (
          <HomeScreen
            pages={pages}
            opencvStatus={opencvStatus}
            onStartCamera={() => {
              if (storageMetaRef.current.hydration === 'loading') return;
              setScreen('camera');
            }}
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
            onChangeQuad={(quad: Quad) => {
              const prev = draftRef.current;
              if (!prev) return;
              const next = {...prev, quad};
              draftRef.current = next;
              setDraft(next);
            }}
            onCommitQuad={(quad: Quad) => {
              const prev = draftRef.current;
              if (!prev) return;
              const next = {...prev, quad};
              draftRef.current = next;
              setDraft(next);
              persistDraft(next, 'crop');
            }}
            onChangeOrientation={(orientation: OrientationMode) => {
              const prev = draftRef.current;
              if (!prev) return;
              const next = {...prev, orientation};
              draftRef.current = next;
              setDraft(next);
              persistDraft(next, 'crop');
            }}
            onRetake={handleRetakeFromCrop}
            onConfirmWarp={handleConfirmWarp}
            onBack={() => {
              if (draft.editingPageId) {
                discardDraft(true);
                setScreen('pages');
              } else if (draft.sourceKind === 'camera') {
                discardDraft(true);
                setScreen('camera');
              } else {
                discardDraft(true);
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
            onChangeEnhance={(enhance: EnhanceSettings) => {
              const prev = draftRef.current;
              if (!prev) return;
              const next = {...prev, enhance};
              draftRef.current = next;
              setDraft(next);
              schedulePersistDraftEnhance(next);
            }}
            onConfirmPage={handleConfirmPage}
            onBackToCrop={() => {
              setScreen('crop');
              if (draftRef.current) {
                persistDraft(draftRef.current, 'crop');
              }
            }}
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
        return (
          <ExportScreen
            pages={pages}
            options={pdfOptions}
            onChangeOptions={handleChangePdfOptions}
            onBack={() => setScreen('pages')}
          />
        );

      case 'settings':
        return (
          <SettingsScreen
            pages={pages}
            hasDraft={draft !== null}
            autoSaveEnabled={autoSaveEnabled}
            storageStatus={storageStatus}
            pendingDeleteAction={pendingDeleteAction}
            initialSection={settingsSection}
            updateAvailable={updateAvailable}
            onApplyUpdate={handleApplyUpdate}
            onToggleAutoSave={handleToggleAutoSave}
            onRetrySave={handleRetrySave}
            onRetryDelete={handleRetryDelete}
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

      {/* Initial hydration / busy blocking overlay (R28-1) */}
      <LoadingOverlay
        visible={storageStatus.hydration === 'loading' || busy !== null}
        message={
          storageStatus.hydration === 'loading'
            ? '作業データを読み込んでいます…'
            : (busy?.message ?? '')
        }
        subMessage={
          storageStatus.hydration === 'loading'
            ? '端末内の保存状態を確認しています'
            : busy?.subMessage
        }
      />

      {/* Non-blocking save/delete error banner placed near top so bottom buttons stay tappable (R28-3) */}
      {showSaveErrorBanner && (
        <div
          role="alert"
          className="fixed inset-x-3 top-[60px] z-40 mx-auto flex max-w-lg items-center gap-2 rounded-xl border border-red-200 bg-red-50/95 px-3 py-2 text-xs text-red-900 shadow-md backdrop-blur-sm"
        >
          <AlertCircle className="h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
          <span className="min-w-0 flex-1 leading-snug">
            {storageStatus.deleteErrorMessage
              ? '保存データの削除に失敗しました。'
              : '自動保存に失敗しました（作業は継続できます）。'}
          </span>
          <button
            type="button"
            onClick={() => {
              if (storageStatus.deleteErrorMessage && pendingDeleteAction) {
                handleRetryDelete();
              } else {
                handleRetrySave();
              }
            }}
            className="min-h-[30px] shrink-0 rounded-lg bg-red-700 px-2.5 text-[11px] font-semibold text-white hover:bg-red-800 whitespace-nowrap"
          >
            再試行
          </button>
          <button
            type="button"
            onClick={() => setDismissedErrorBannerSeq(errorBannerSeq)}
            aria-label="保存エラー通知を閉じる"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-red-700 hover:bg-red-100"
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
            {hasUnsavedRisk
              ? '新しいバージョンがあります。未保存データは更新時に失われるため、PDF出力後の更新をおすすめします。'
              : '新しいバージョンがあります。更新するとページを再読み込みします。'}
          </span>
          <button
            type="button"
            onClick={handleApplyUpdate}
            className="flex min-h-[36px] shrink-0 items-center gap-1 rounded-lg bg-amber-700 px-3 font-semibold text-white hover:bg-amber-800 whitespace-nowrap"
          >
            <RefreshCw className="h-3 w-3" aria-hidden="true" />
            更新
          </button>
        </div>
      )}

      {/* Startup hydration failure recovery dialog (R28-1) */}
      <ConfirmDialog
        open={hydrationDialogOpen}
        title="保存データの復元に失敗しました"
        description={`${storageStatus.errorMessage ?? '保存データを読み込めませんでした。'} 既存の保存データは上書きせず保護しています。再試行するか、自動保存を一時停止したままメモリ内で作業を続けられます。`}
        confirmLabel="復元を再試行"
        cancelLabel="メモリ内で作業を続ける"
        onConfirm={() => {
          setHydrationDialogOpen(false);
          requestRetryHydration();
        }}
        onCancel={() => {
          setHydrationDialogOpen(false);
        }}
      />

      {/* Explicit confirmation before retry hydration discards unsaved in-memory work (R28-8) */}
      <ConfirmDialog
        open={retryHydrationWarning.open}
        title="現在の未保存データを破棄して復元しますか？"
        description={`現在メモリ上に未保存の作業データ（${retryHydrationWarning.summary}）があります。保存データの復元を再試行して成功すると、これらの未保存データは失われ、端末内の保存データに置き換わります。先にキャンセルしてPDF出力で保護することをおすすめします。なお、復元が失敗した場合やキャンセルした場合は、現在のメモリ内データは維持されます。`}
        confirmLabel="破棄して復元を再試行"
        cancelLabel="キャンセル"
        danger
        onConfirm={() => {
          setRetryHydrationWarning({open: false, summary: ''});
          runHydration();
        }}
        onCancel={() => setRetryHydrationWarning({open: false, summary: ''})}
      />

      {/* Explicit confirmation before reloading with unsaved/failed/paused data (R28-6) */}
      <ConfirmDialog
        open={updateWarning.open}
        title="未保存のデータがあります"
        description={updateWarning.reason}
        confirmLabel="未保存データの消失を承知で更新"
        cancelLabel="キャンセル"
        danger
        onConfirm={async () => {
          setUpdateWarning({open: false, reason: ''});
          await applyUpdate();
        }}
        onCancel={() => setUpdateWarning({open: false, reason: ''})}
      />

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
