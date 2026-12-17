import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getVersion } from '@tauri-apps/api/app';
import { invoke } from '@tauri-apps/api/core';
import { checkForUpdate, applyUpdate, updateMessage, type AvailableUpdate } from '../services/updater';
import type { Notify } from '../ui';

/** Checked again while the app stays open, so a long session still learns of a new version. */
const RECHECK_MS = 60 * 60_000;
/** How often a waiting update tries to install itself while nobody looks. */
const QUIET_EVERY_MS = 10 * 60_000;

const inTauri = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

/** The window is hidden (in the tray): nobody would see the update button. */
async function windowHidden(): Promise<boolean> {
  try {
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    return !(await getCurrentWindow().isVisible());
  } catch {
    return false;
  }
}

/** What the "update" button says: the release number, or how many changes wait on GitHub. */
export function updateLabel(u: AvailableUpdate, t: (key: string, opts?: Record<string, unknown>) => string): string {
  return u.kind === 'release' ? t('rail.updateTo', { version: u.version }) : t('rail.updateSource', { count: u.count });
}

// The running version and the self-update. Both no-op outside Tauri.
export function useAppUpdate(notify: Notify) {
  const { t } = useTranslation();
  const [availableUpdate, setAvailableUpdate] = useState<AvailableUpdate | null>(null);
  const [updating, setUpdating] = useState(false);
  const [appVersion, setAppVersion] = useState<string | null>(null);
  const told = useRef(false);
  // A "new version" notice from the group's database asks again at once.
  const [nonce, setNonce] = useState(0);
  const recheck = useCallback(() => setNonce((n) => n + 1), []);

  // On launch and then every hour. No-ops outside Tauri / when offline.
  useEffect(() => {
    let alive = true;
    const run = () =>
      void checkForUpdate().then((c) => {
        if (!alive || c.state !== 'available') return;
        setAvailableUpdate(c.update);
        // Said once: the button stays in the title bar.
        if (!told.current) {
          told.current = true;
          notify(updateMessage(c.update, t), { variant: c.update.kind === 'source' && c.update.failed ? 'warn' : 'info' });
        }
      });
    run();
    const id = window.setInterval(run, RECHECK_MS);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [notify, t, nonce]);

  // A waiting update installs itself when nobody is looking: the window hidden
  // in the tray and the game closed (Rust checks the game; it refuses while it
  // runs). A PC that lives in the tray — the game PC of a 2-PC setup above
  // all — never had its button seen and ran old code for weeks.
  useEffect(() => {
    if (!inTauri() || availableUpdate?.kind !== 'source' || updating) return;
    const id = window.setInterval(() => {
      void windowHidden().then((hidden) => {
        if (hidden) void invoke<boolean>('source_update_quiet').catch(() => false);
      });
    }, QUIET_EVERY_MS);
    return () => window.clearInterval(id);
  }, [availableUpdate, updating]);

  // App version for the footer badge. No-ops outside Tauri.
  useEffect(() => {
    void getVersion().then(setAppVersion).catch(() => {});
  }, []);

  const apply = useCallback(async () => {
    if (!availableUpdate) return;
    setUpdating(true);
    notify(
      availableUpdate.kind === 'source'
        ? t('settings.sourceUpdating')
        : t('settings.downloadingUpdate', { version: availableUpdate.version }),
      { key: 'update' },
    );
    try {
      await applyUpdate(availableUpdate, ({ downloaded, total }) => {
        if (total && availableUpdate.kind === 'release') {
          const pct = Math.round((downloaded / total) * 100);
          notify(t('settings.downloadingUpdateProgress', { version: availableUpdate.version, pct }), { key: 'update' });
        }
      });
      // The app restarts (or closes for the .bat); code below only runs on failure.
    } catch (err) {
      console.warn('[updater] update failed:', err);
      notify(t('errors.updateFailed'), { key: 'update', variant: 'error' });
      setUpdating(false);
    }
  }, [availableUpdate, notify, t]);

  const label = availableUpdate ? updateLabel(availableUpdate, t) : null;
  return { availableUpdate, updating, appVersion, apply, label, recheck };
}
