// localStorage writes that cannot take the app down.
//
// setItem throws when the origin's quota (about 5M characters in WebView2) is
// full, or when storage is unavailable. Most of the app's writes run inside
// React effects, where an uncaught throw unmounts the whole tree: one full
// quota was enough to turn the window white. What fills the quota is the
// tarkov.dev caches (a couple of million characters per language), and those
// can always be downloaded again, so a quota error first asks the registered
// reliefs (src/api/tarkov-dev.ts registers one) to drop what no screen needs,
// then tries once more. A value that still does not fit is skipped: the caller
// gets false and the app goes on with what it has in memory.

/** Frees some storage; true when it removed anything. */
export type QuotaRelief = () => boolean;

const reliefs = new Set<QuotaRelief>();
// A failing key is reported once per session, not on every write (the rail
// width is written on every step of a drag).
const warned = new Set<string>();

/** True for the "storage is full" error, in each engine's spelling. */
export function isQuotaError(err: unknown): boolean {
  const e = err as { name?: unknown; code?: unknown } | null;
  if (!e || typeof e !== 'object') return false;
  return e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED' || e.code === 22;
}

/** Registers a relief for a full quota. Returns the function that removes it. */
export function addQuotaRelief(relief: QuotaRelief): () => void {
  reliefs.add(relief);
  return () => {
    reliefs.delete(relief);
  };
}

/** Runs every relief; true when any of them freed something. */
export function freeStorage(): boolean {
  let freed = false;
  for (const relief of reliefs) {
    try {
      if (relief()) freed = true;
    } catch {
      /* a relief that fails must not turn a skipped write into a crash */
    }
  }
  return freed;
}

function warnOnce(key: string, err: unknown): void {
  if (warned.has(key)) return;
  warned.add(key);
  console.warn(`[storage] could not save "${key}":`, err);
}

/** localStorage.setItem that never throws. False when the value was not stored. */
export function safeSet(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch (err) {
    if (!isQuotaError(err) || !freeStorage()) {
      warnOnce(key, err);
      return false;
    }
  }
  try {
    localStorage.setItem(key, value);
    return true;
  } catch (err) {
    warnOnce(key, err);
    return false;
  }
}

/** localStorage.getItem that never throws (null when unavailable). */
export function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
