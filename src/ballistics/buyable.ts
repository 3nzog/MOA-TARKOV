// Which cartridges you can buy right now, and why not the others.
//
// Two sources, the second wins:
//  - an estimate: each trader offer (data/snapshot/ammo.json "buy") needs a
//    loyalty level and sometimes a quest; the flea needs its player level (and
//    some cartridges cannot be sold there at all). Your loyalty levels are the
//    ones you set in the weapon bench, else what your player level allows.
//  - a screenshot of the market: each cartridge's row says COMPRAR (buy) or
//    FECHADO (locked) in the game itself. Those are kept a few days.
import { useSyncExternalStore } from 'react';
import type { ScreenLine } from '../prices/scan';
import { norm } from './data';

/** [trader id, loyalty level, price RUB, quest that unlocks it or 0] */
export type Offer = [string, number, number, string | 0];

export interface BuyData {
  fleaMinLevel?: number;
  traders?: { id: string; levels: [number, number][] }[];
  buy?: Record<string, Offer[]>;
}

export interface Access {
  /** Your loyalty level per trader (missing: unknown, taken as open). */
  traderLevels: Record<string, number> | null;
  /** The flea market is open to you (null: unknown, taken as open). */
  flea: boolean | null;
  playerLevel: number | null;
  taskDone: ((taskId: string) => boolean) | null;
}

export type LockReason =
  | { kind: 'loyalty'; trader: string; level: number }
  | { kind: 'quest'; trader: string; task: string }
  | { kind: 'flea'; level: number }
  | { kind: 'noFlea' }
  | { kind: 'notSold' }
  | { kind: 'screen' };

export interface Buyable {
  can: boolean;
  /** Read in the game (a market screenshot), not estimated. */
  fromScreen: boolean;
  /** Where it is bought when it can be. */
  via?: { kind: 'trader'; trader: string; level: number; price: number } | { kind: 'flea'; price: number };
  /** The nearest lock when it cannot. */
  why?: LockReason;
}

/** Highest loyalty level a player of this level could have (reputation and spend aside). */
export function levelFor(levels: [number, number][], playerLevel: number): number {
  let best = 0;
  for (const [level, needed] of levels) if (playerLevel >= needed && level > best) best = level;
  return best;
}

/** Saved levels where set, else the estimate from the player level, else unknown. */
export function accessFrom(
  data: BuyData,
  saved: { levels: Record<string, number>; flea: boolean | null; set: boolean },
  playerLevel: number | null,
  taskDone: ((id: string) => boolean) | null,
): Access {
  let traderLevels: Record<string, number> | null = null;
  if (saved.set || playerLevel !== null) {
    traderLevels = {};
    for (const t of data.traders ?? []) {
      const own = saved.set ? saved.levels[t.id] : undefined;
      traderLevels[t.id] = own ?? (playerLevel !== null ? levelFor(t.levels, playerLevel) : 4);
    }
  }
  const flea = saved.flea ?? (playerLevel !== null ? playerLevel >= (data.fleaMinLevel ?? 15) : null);
  return { traderLevels, flea, playerLevel, taskDone };
}

export function buyable(
  id: string,
  data: BuyData,
  price: { a?: number; l?: number; nf?: boolean; fl?: number } | undefined,
  access: Access,
  screen?: boolean,
): Buyable {
  const offers = data.buy?.[id] ?? [];
  const open = (o: Offer) => {
    const have = access.traderLevels?.[o[0]];
    if (have !== undefined && have < o[1]) return false;
    if (o[3] && access.taskDone && !access.taskDone(o[3])) return false;
    return true;
  };
  const traderOpen = offers.filter(open).sort((a, b) => a[2] - b[2])[0];
  const fleaPrice = price && !price.nf ? (price.a ?? price.l ?? 0) : 0;
  const fleaLevel = Math.max(data.fleaMinLevel ?? 15, price?.fl ?? 0);
  const fleaOpen =
    fleaPrice > 0 && access.flea !== false && (access.playerLevel === null || access.playerLevel >= fleaLevel || (access.flea === true && !price?.fl));

  let via: Buyable['via'];
  if (traderOpen && (!fleaOpen || traderOpen[2] <= fleaPrice)) via = { kind: 'trader', trader: traderOpen[0], level: traderOpen[1], price: traderOpen[2] };
  else if (fleaOpen) via = { kind: 'flea', price: fleaPrice };

  // The game said so on a screenshot.
  if (screen !== undefined) {
    if (screen) return { can: true, fromScreen: true, via };
    return { can: false, fromScreen: true, why: nearestLock(offers, access, fleaPrice, fleaLevel, price) ?? { kind: 'screen' } };
  }
  if (via) return { can: true, fromScreen: false, via };
  return { can: false, fromScreen: false, why: nearestLock(offers, access, fleaPrice, fleaLevel, price) ?? { kind: 'notSold' } };
}

/** The lock closest to opening: a missing quest, then the lowest loyalty level, then the flea. */
function nearestLock(
  offers: Offer[],
  access: Access,
  fleaPrice: number,
  fleaLevel: number,
  price: { nf?: boolean } | undefined,
): LockReason | null {
  const byLevel = [...offers].sort((a, b) => a[1] - b[1]);
  for (const o of byLevel) {
    const have = access.traderLevels?.[o[0]];
    if ((have === undefined || have >= o[1]) && o[3] && access.taskDone && !access.taskDone(o[3])) return { kind: 'quest', trader: o[0], task: o[3] };
  }
  for (const o of byLevel) {
    const have = access.traderLevels?.[o[0]];
    if (have !== undefined && have < o[1]) return { kind: 'loyalty', trader: o[0], level: o[1] };
  }
  if (fleaPrice > 0) return { kind: 'flea', level: fleaLevel };
  if (price?.nf) return { kind: 'noFlea' };
  return null;
}

// ---- what the market screenshots said ----------------------------------------

/** The market's button on each row: buy, or locked (game languages). */
const BUY_WORDS = ['comprar', 'purchase', 'buy', 'купить', '購入', '购买', 'acheter', 'kaufen'];
const LOCK_WORDS = ['fechado', 'locked', 'bloqueado', 'cerrado', 'закрыто', 'заблокировано', 'ロック', '锁定', '未解锁', 'verrouille', 'gesperrt'];

/** The same word, or one letter misread by OCR in a long one ("FECHAD0"). */
const near = (w: string, b: string) => {
  if (w === b) return true;
  if (b.length < 6 || w.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < w.length; i++) if (w[i] !== b[i]) diff++;
  return diff <= 1;
};

const statusOf = (word: string): boolean | null => {
  const w = norm(word).replace(/[^\p{L}]/gu, '');
  if (w.length < 2) return null;
  if (BUY_WORDS.some((b) => near(w, b))) return true;
  if (LOCK_WORDS.some((b) => near(w, b))) return false;
  return null;
};

/**
 * On a market screenshot, each cartridge row (its name line, found by
 * `idOf`) and the buy/locked button on the same row, to its right. A cartridge
 * listed several times (offers of several sellers) can be bought when any row
 * says so.
 */
export function buyStatusOnScreen(lines: ScreenLine[], idOf: (text: string) => string | null): Record<string, boolean> {
  const buttons: { x: number; y: number; can: boolean }[] = [];
  const rows: { id: string; x: number; y: number }[] = [];
  for (const line of lines) {
    for (const w of line.words) {
      const s = statusOf(w.text);
      if (s !== null) buttons.push({ x: w.x, y: w.y + w.h / 2, can: s });
    }
    const id = line.words.length ? idOf(line.text) : null;
    if (id) rows.push({ id, x: line.words[0].x, y: line.words[0].y + line.words[0].h / 2 });
  }
  const out: Record<string, boolean> = {};
  for (const r of rows) {
    // The button sits on the row: a little below the name line (the row is ~70 px tall at 1080p).
    let best: { can: boolean; d: number } | null = null;
    for (const b of buttons) {
      const dy = b.y - r.y;
      if (b.x <= r.x + 100 || dy < -20 || dy > 45) continue;
      const d = Math.abs(dy - 12);
      if (!best || d < best.d) best = { can: b.can, d };
    }
    if (best) out[r.id] = (out[r.id] ?? false) || best.can;
  }
  return out;
}

const KEY = 'tc_ammo_buy_v1';
/** A screenshot's word lasts this long (loyalty and quests move on). */
export const SCREEN_KEEP_MS = 3 * 24 * 3600_000;

type Store = Record<string, [0 | 1, number]>;

function load(): Store {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as unknown;
    if (!raw || typeof raw !== 'object') return {};
    const out: Store = {};
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (Array.isArray(v) && (v[0] === 0 || v[0] === 1) && typeof v[1] === 'number') out[k] = [v[0], v[1]];
    }
    return out;
  } catch {
    return {};
  }
}

let store: Store = load();
const listeners = new Set<() => void>();

function keep(next: Store): void {
  store = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    /* storage unavailable */
  }
  for (const l of listeners) l();
}

/** Remembers what a screenshot said (newest wins). */
export function rememberBuyStatus(found: Record<string, boolean>, now = Date.now()): void {
  if (Object.keys(found).length === 0) return;
  const next: Store = {};
  for (const [k, v] of Object.entries(store)) if (now - v[1] < SCREEN_KEEP_MS) next[k] = v;
  for (const [k, can] of Object.entries(found)) next[k] = [can ? 1 : 0, now];
  keep(next);
}

/** A new character: what the old one could buy says nothing about it. */
export const forgetBuyStatus = (): void => keep({});

/** What the screenshots said, still fresh: id → can buy. */
export function screenStatus(s: Store, now = Date.now()): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  for (const [k, v] of Object.entries(s)) if (now - v[1] < SCREEN_KEEP_MS) out[k] = v[0] === 1;
  return out;
}

export function useScreenBuyStatus(): Store {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => store,
    () => store,
  );
}

/** Forgets what the screenshots said. */
export function clearBuyStatus(): void {
  store = {};
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* storage unavailable */
  }
  for (const l of listeners) l();
}
