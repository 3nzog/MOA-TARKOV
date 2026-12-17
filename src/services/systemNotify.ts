// A Windows notification: for what the player should know while the app is
// hidden in the tray or behind the game. Silent where there is none (a plain
// browser, or the permission refused).
const inTauri = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

export async function systemNotify(title: string, body: string): Promise<void> {
  if (!inTauri()) return;
  try {
    const n = await import('@tauri-apps/plugin-notification');
    let ok = await n.isPermissionGranted();
    if (!ok) ok = (await n.requestPermission()) === 'granted';
    if (ok) n.sendNotification({ title, body });
  } catch {
    /* no notifications here */
  }
}

/** True while nobody is looking at the app: a toast alone would be missed. */
export const outOfSight = (): boolean => document.hidden || !document.hasFocus();
