/** Tells the user about new versions. The app never reloads on its own. */
import { toast } from 'sonner';
import { registerSW } from 'virtual:pwa-register';

/** Tabs that stay open ask again for a new version this often. */
const CHECK_EVERY_MS = 60 * 60 * 1000;

/** `save` runs before a reload, so that nothing typed is lost. */
export function watchForUpdates(save: () => Promise<unknown>): void {
  let accepted = false;
  const reload = () => void save().finally(() => window.location.reload());

  const offer = (message: string, onReload: () => void) =>
    toast(message, {
      id: 'update',
      duration: Infinity,
      action: { label: 'Reload', onClick: onReload },
    });

  const update = registerSW({
    onNeedRefresh() {
      offer('Update available', () => {
        accepted = true;
        void save().finally(() => update());
      });
    },
    // The new version has taken over, maybe because another tab asked for it.
    onNeedReload() {
      if (accepted) window.location.reload();
      else offer('Update available', reload);
    },
    onRegisteredSW(_url, registration) {
      if (registration) setInterval(() => void registration.update().catch(() => undefined), CHECK_EVERY_MS);
    },
  });

  // A part of an old version that is no longer on the server.
  window.addEventListener('vite:preloadError', () => {
    if (navigator.onLine) offer('A part of the app could not be loaded. Reload to get the current version.', reload);
  });
}
