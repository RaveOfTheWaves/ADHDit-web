import { useRegisterSW } from 'virtual:pwa-register/react';

/**
 * Registers the offline Service Worker. A new version installs in the background and waits:
 * the page never reloads on its own, because that would discard an active drill.
 */
export function useAppUpdate() {
  const {
    needRefresh: [updateReady],
    updateServiceWorker,
  } = useRegisterSW({
    // Fires in every open tab once one tab updates. Only the tab the user tapped may reload.
    onNeedReload: () => {},
  });

  const applyUpdate = async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    if (!registration?.waiting) {
      // Another tab already activated the new version
      window.location.reload();
      return;
    }
    navigator.serviceWorker.addEventListener(
      'controllerchange',
      () => window.location.reload(),
      { once: true },
    );
    void updateServiceWorker();
  };

  return { updateReady, applyUpdate };
}
