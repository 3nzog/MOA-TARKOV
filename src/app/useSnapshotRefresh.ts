// Keeps the day's data (prices, hideout, ammo, weapons, loot) coming in while
// the app is open: a moment after the start, every few hours, when the window
// comes back after a long time, and when the language changes (its names).
import { useEffect } from 'react';
import { refreshSnapshot } from '../api/snapshotFiles';
import { detectGameLang, i18n } from '../i18n';

// Past the start, which has its own downloads (quests, map positions).
const FIRST_MS = 20_000;
const EVERY_MS = 3 * 60 * 60_000;

/** The files the panels read, in the app's language, the game's (prints) and English. */
export function snapshotNames(lang: string, gameLang: string | null): string[] {
  const langs = [...new Set([lang, gameLang ?? lang, 'en'])];
  return ['progression', 'prices', 'ammo', 'weapons', 'loot', 'map-labels', 'wiki-links', `weapons-${lang}`, ...langs.map((l) => `progression-${l}`)];
}

/** `enabled` is off on a PC that only sends the game's position to another one. */
export function useSnapshotRefresh(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;
    let last = 0;
    const refresh = async () => {
      last = Date.now();
      const gameLang = await detectGameLang().catch(() => null);
      await refreshSnapshot(snapshotNames(i18n.language.slice(0, 2), gameLang));
    };
    const onFocus = () => {
      if (last && Date.now() - last >= EVERY_MS) void refresh();
    };
    const onLang = () => {
      if (last) void refresh();
    };
    const first = window.setTimeout(() => void refresh(), FIRST_MS);
    const id = window.setInterval(() => void refresh(), EVERY_MS);
    window.addEventListener('focus', onFocus);
    i18n.on('languageChanged', onLang);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
      window.removeEventListener('focus', onFocus);
      i18n.off('languageChanged', onLang);
    };
  }, [enabled]);
}
