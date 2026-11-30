// While its window is hidden (tray, minimized, the game PC's relay) the page
// asks WebView2 to keep as little memory as it can (src-tauri/src/perf.rs);
// shown again, back to normal.
import { useEffect } from 'react';
import { invoke } from '@tauri-apps/api/core';

const inTauri = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

let last: boolean | null = null;

/** Tells WebView2 (once per change) whether to keep memory low. */
export function setWebviewMemoryLow(low: boolean): void {
  if (!inTauri() || last === low) return;
  last = low;
  void invoke('webview_memory', { low }).catch(() => {
    last = null;
  });
}

/** Follows the page's visibility. */
export function useWebviewMemory(): void {
  useEffect(() => {
    const set = () => setWebviewMemoryLow(document.hidden);
    document.addEventListener('visibilitychange', set);
    return () => document.removeEventListener('visibilitychange', set);
  }, []);
}

/** For tests. */
export function resetWebviewMemory(): void {
  last = null;
}
