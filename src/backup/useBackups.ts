// The daily copy, and the offer to bring one back when the app finds itself
// empty with copies beside it (a wiped Windows profile, a cleaned-up disk).
import { useEffect, useState } from 'react';
import { safeGet } from '../util/safeStorage';
import { contentsOf, dayName, listCopies, nothingIn, readCopy, saveToday, type Backup } from './backup';

const inTauri = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

/** After the start settled, then every few hours while the app stays open. */
const FIRST_MS = 2 * 60_000;
const EVERY_MS = 4 * 3600_000;

/** Keeps today's copy fresh while the app is open. */
export function useDailyCopy(version: string | null, on: boolean): void {
  useEffect(() => {
    if (!inTauri() || !on) return;
    const run = () => void saveToday(version).catch((e) => console.warn('[backup] not saved:', e));
    const first = window.setTimeout(run, FIRST_MS);
    const every = window.setInterval(run, EVERY_MS);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(every);
    };
  }, [version, on]);
}

// Read before anything renders: the app writes both a moment later.
const EMPTY_AT_START = safeGet('tc_local_progress_v1') === null && safeGet('tc_onboarded_v1') === null;

export type Lost =
  /** Still looking (a few milliseconds, only on an empty start). */
  | { state: 'looking' }
  | { state: 'found'; copy: Backup }
  | { state: 'none' };

/** The newest copy with something in it, when this start has nothing. */
export function useLostProgress(emptyAtStart: boolean = EMPTY_AT_START): [Lost, () => void] {
  const [lost, setLost] = useState<Lost>(() => ({ state: emptyAtStart && inTauri() ? 'looking' : 'none' }));
  useEffect(() => {
    if (!emptyAtStart || !inTauri()) return;
    let alive = true;
    void (async () => {
      let copy: Backup | null = null;
      for (const c of await listCopies()) {
        copy = await readCopy(c.name).catch(() => null);
        if (copy && !nothingIn(contentsOf(copy))) break;
        copy = null;
      }
      if (alive) setLost(copy ? { state: 'found', copy } : { state: 'none' });
    })().catch(() => {
      if (alive) setLost({ state: 'none' });
    });
    return () => {
      alive = false;
    };
  }, [emptyAtStart]);
  return [lost, () => setLost({ state: 'none' })];
}

/** Whether the newest copy is from today. */
export const isToday = (at: number, now: number = Date.now()): boolean => dayName(at) === dayName(now);
