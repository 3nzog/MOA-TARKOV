// A Windows notification: for what the player should know while the app is
// hidden in the tray or behind the game (src-tauri/src/toast.rs). Silent in a
// plain browser.
import { invoke } from '@tauri-apps/api/core';

const inTauri = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

/** `canWait`: news, not something to answer now; never shown over the game. */
export async function systemNotify(title: string, body: string, canWait = false): Promise<void> {
  if (!inTauri()) return;
  await invoke('toast_show', { title, body, canWait }).catch(() => undefined);
}

/** True while nobody is looking at the app: a message in the corner alone would be missed. */
export const outOfSight = (): boolean => document.hidden || !document.hasFocus();
