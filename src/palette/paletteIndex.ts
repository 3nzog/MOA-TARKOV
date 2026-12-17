// The search behind Ctrl+K: one list of everything the app can show or do
// (actions, maps, quests, exits, cartridges, items), found by any of its names.
// Pure, so it is tested without a screen.
import { norm } from '../util/norm';

export type PaletteKind = 'action' | 'map' | 'quest' | 'exit' | 'boss' | 'ammo' | 'item';

export interface PaletteEntry {
  /** "item:<id>": unique, and what the recent ones are remembered by. */
  key: string;
  kind: PaletteKind;
  id: string;
  label: string;
  /** Other names it goes by: the short one, the English one, the trader's. */
  also?: string[];
  /** Shown small beside the label (a quest's trader, an exit's map). */
  hint?: string;
  /** Put before others that match as well (your own quests). */
  boost?: number;
}

export interface Indexed {
  entry: PaletteEntry;
  name: string;
  words: string[];
  also: string[];
}

export function buildIndex(entries: PaletteEntry[]): Indexed[] {
  const out: Indexed[] = [];
  for (const entry of entries) {
    const name = norm(entry.label);
    if (!name) continue;
    const also = [...new Set((entry.also ?? []).map(norm))].filter((a) => a && a !== name);
    out.push({ entry, name, words: name.split(' '), also });
  }
  return out;
}

/** A match inside a word ("gpu" in "Magpul") scores below this. */
const WEAK = 20;

/** How well one typed word fits (0: not at all). The name itself beats its other names. */
function wordScore(w: string, x: Indexed): number {
  if (x.name === w) return 100;
  if (x.name.startsWith(w)) return 60;
  let best = 0;
  for (const n of x.words) {
    if (n === w) best = Math.max(best, 50);
    else if (n.startsWith(w)) best = Math.max(best, 40);
  }
  if (best === 0 && x.name.includes(w)) best = 15;
  for (const a of x.also) {
    if (a === w) best = Math.max(best, 90);
    else if (a.startsWith(w)) best = Math.max(best, 45);
    else if (a.includes(` ${w}`)) best = Math.max(best, 30);
    else if (a.includes(w)) best = Math.max(best, 10);
  }
  return best;
}

/** The entries that have every word typed, the best first. */
export function searchPalette(index: Indexed[], query: string, limit = 40): PaletteEntry[] {
  const words = norm(query).split(' ').filter(Boolean);
  if (words.length === 0) return [];
  let hits: { entry: PaletteEntry; score: number; weak: boolean }[] = [];
  for (const x of index) {
    let score = 0;
    let weak = false;
    for (const w of words) {
      const s = wordScore(w, x);
      if (s === 0) {
        score = -1;
        break;
      }
      score += s;
      // Two or three letters turn up inside any long word: not what was meant.
      if (s < WEAK && w.length <= 3) weak = true;
    }
    if (score > 0) hits.push({ entry: x.entry, score: score + (x.entry.boost ?? 0) - x.name.length * 0.05, weak });
  }
  if (hits.some((h) => !h.weak)) hits = hits.filter((h) => !h.weak);
  hits.sort((a, b) => b.score - a.score || a.entry.label.localeCompare(b.entry.label));
  return hits.slice(0, limit).map((h) => h.entry);
}

export interface PaletteGroup {
  kind: PaletteKind;
  entries: PaletteEntry[];
}

/** The hits by kind, the kind with the best hit first; `per` of each at most (the only kind gets them all). */
export function groupHits(hits: PaletteEntry[], per = 6): PaletteGroup[] {
  const groups: PaletteGroup[] = [];
  for (const entry of hits) {
    const g = groups.find((x) => x.kind === entry.kind);
    if (g) g.entries.push(entry);
    else groups.push({ kind: entry.kind, entries: [entry] });
  }
  return groups.length > 1 ? groups.map((g) => ({ ...g, entries: g.entries.slice(0, per) })) : groups;
}

const RECENT_KEY = 'tc_palette_recent_v1';
const RECENT_MAX = 6;

/** The last things picked, newest first. */
export function recentKeys(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]') as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, RECENT_MAX) : [];
  } catch {
    return [];
  }
}

export function rememberKey(key: string): void {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify([key, ...recentKeys().filter((k) => k !== key)].slice(0, RECENT_MAX)));
  } catch {
    /* storage unavailable: no recents */
  }
}
