import { check, type Update } from '@tauri-apps/plugin-updater';
import { relaunch } from '@tauri-apps/plugin-process';
import { invoke } from '@tauri-apps/api/core';

/** Why a version did not build on this PC (the .bat's `:build_reason`). */
const BUILD_REASONS = ['disk', 'memory', 'blocked', 'sdk', 'busy', 'network'];

/**
 * A newer version: a signed release (installer download), or new commits on
 * GitHub for a folder built from the code by "Abrir Tarkov MoA.bat" (the .bat
 * downloads them, rebuilds and reopens the app). `failed`: the .bat tried it
 * less than a day ago and it did not build here.
 */
export type AvailableUpdate =
  | { kind: 'release'; version: string; notes: string | null; update: Update }
  | { kind: 'source'; count: number; subject: string; failed: string | null };

export type UpdateCheck =
  | { state: 'available'; update: AvailableUpdate }
  | { state: 'upToDate' }
  /** Nobody answered: there may be a new version, there may not. */
  | { state: 'offline' };

/** What src-tauri/src/self_update.rs answers. */
type SourceCheck =
  | { state: 'available'; count: number; subject: string; failed: string | null }
  | { state: 'upToDate' | 'offline' | 'notSource' };

const inTauri = (): boolean => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

/** New commits on GitHub for what runs here; null outside a folder the .bat updates. */
export async function checkForSourceUpdate(): Promise<UpdateCheck | null> {
  if (!inTauri()) return null;
  const u = await invoke<SourceCheck>('source_update_check').catch(() => null);
  if (!u || u.state === 'notSource') return null;
  if (u.state !== 'available') return { state: u.state };
  return { state: 'available', update: { kind: 'source', count: u.count, subject: u.subject, failed: u.failed } };
}

export interface DownloadProgress {
  downloaded: number;
  total: number | null;
}

/**
 * Folders the .bat keeps up to date compare their commits with GitHub's; an
 * installed app asks the updater endpoint for a newer signed build. Never
 * throws, so callers can fire-and-forget.
 */
export async function checkForUpdate(): Promise<UpdateCheck> {
  const source = await checkForSourceUpdate();
  if (source) return source;
  try {
    const update = await check();
    if (!update) return { state: 'upToDate' };
    return { state: 'available', update: { kind: 'release', version: update.version, notes: update.body ?? null, update } };
  } catch (e) {
    console.warn('[updater] check failed (running outside Tauri or offline?):', e);
    return { state: 'offline' };
  }
}

type T = (key: string, opts?: Record<string, unknown>) => string;

/** What to say about it: what is new, or why it could not be built last time. */
export function updateMessage(u: AvailableUpdate, t: T): string {
  if (u.kind === 'release') return t('settings.updateAvailable', { version: u.version });
  if (u.failed === null) return t('settings.sourceUpdateFound', { count: u.count });
  return t(`settings.buildFailed.${BUILD_REASONS.includes(u.failed) ? u.failed : 'other'}`);
}

/**
 * Download + install the update (Tauri verifies its signature against the
 * baked-in public key), then relaunch into the new version. The relaunch
 * terminates the current process, so code after this call only runs on failure.
 */
export async function applyUpdate(
  available: AvailableUpdate,
  onProgress?: (p: DownloadProgress) => void,
): Promise<void> {
  if (available.kind === 'source') {
    // The .bat opens in its own window; the app closes and comes back updated.
    await invoke('source_update_apply');
    return;
  }
  const { update } = available;
  let downloaded = 0;
  let total: number | null = null;

  await update.downloadAndInstall((event) => {
    switch (event.event) {
      case 'Started':
        total = event.data.contentLength ?? null;
        onProgress?.({ downloaded, total });
        break;
      case 'Progress':
        downloaded += event.data.chunkLength;
        onProgress?.({ downloaded, total });
        break;
      case 'Finished':
        onProgress?.({ downloaded, total });
        break;
    }
  });

  await relaunch();
}
