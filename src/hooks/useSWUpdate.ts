import {useCallback, useEffect, useRef, useState} from 'react';

/**
 * Prompt-mode Service Worker update registration.
 * Never force-reloads while the user is actively scanning or editing pages.
 */
export function useSWUpdate() {
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [offlineReady, setOfflineReady] = useState(false);
  const updateFnRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(null);

  useEffect(() => {
    let active = true;

    // Only register in production builds where virtual:pwa-register is active
    if (import.meta.env.DEV) {
      return;
    }

    import('virtual:pwa-register')
      .then(({registerSW}) => {
        if (!active) return;
        const updateSW = registerSW({
          immediate: true,
          onNeedRefresh() {
            if (active) setUpdateAvailable(true);
          },
          onOfflineReady() {
            if (active) setOfflineReady(true);
          },
          onRegisterError(err: unknown) {
            // Silently ignore in restricted preview iframes
            if (import.meta.env.DEV) {
              console.warn('SW register error:', err);
            }
          },
        });
        updateFnRef.current = updateSW;
      })
      .catch(() => {
        // virtual:pwa-register unavailable in dev
      });

    return () => {
      active = false;
    };
  }, []);

  const applyUpdate = useCallback(async () => {
    if (updateFnRef.current) {
      await updateFnRef.current(true);
    }
  }, []);

  const dismissOfflineReady = useCallback(() => {
    setOfflineReady(false);
  }, []);

  return {
    updateAvailable,
    offlineReady,
    applyUpdate,
    dismissOfflineReady,
  };
}
