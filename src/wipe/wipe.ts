// When the next wipe is. Since Tarkov 1.0 a wipe is the start of a season: the
// seasonal character starts from zero, the normal PvP and the PvE ones stay.
//
// The dates come from data/snapshot/wipe.json, which the repository keeps true
// by itself (scripts/fetch-wipe.mjs, every two hours): the app reads the copy
// on GitHub, else the last one it read, else the one it was built with.
import bundledDoc from '../../data/snapshot/wipe.json';
import { appFetch } from '../api/http';
import { SNAPSHOT_URL } from '../api/snapshot';
import { safeGet, safeSet } from '../util/safeStorage';

/** From sure to unsure; see scripts/lib/wipe-source.mjs. */
export type Certainty = 'done' | 'date' | 'about' | 'estimate';

export interface SeasonSource {
  label: string;
  url: string | null;
  /** The day it was said ("2026-12-15"). */
  date: string | null;
}

export interface Season {
  season: number;
  name: string | null;
  /** "2026-12-24", or with the hour "2026-12-24T07:00:00Z". */
  start: string | null;
  startIs: Certainty | null;
  end: string | null;
  endIs: Certainty | null;
  source: SeasonSource | null;
}

export interface WipeDoc {
  generatedAt: string | null;
  seasons: Season[];
}

const CACHE_KEY = 'tc_wipe_v1';
const FETCH_TIMEOUT_MS = 8000;
const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
/** With the hour known, the last two days count in hours. */
const HOURS_FROM_MS = 48 * HOUR_MS;

const ISO = /^20\d{2}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2})?Z)?$/;
const CERTAINTIES: ReadonlySet<unknown> = new Set(['done', 'date', 'about', 'estimate']);

const text = (v: unknown, max: number): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);

function parseMoment(at: unknown, is: unknown): [string | null, Certainty | null] {
  if (typeof at !== 'string' || !ISO.test(at) || Number.isNaN(Date.parse(at)) || !CERTAINTIES.has(is)) return [null, null];
  return [at, is as Certainty];
}

/** The file as it came, checked: what is malformed is left out. */
export function parseWipeDoc(raw: unknown): WipeDoc | null {
  const o = raw as { generatedAt?: unknown; seasons?: unknown } | null;
  if (!o || typeof o !== 'object' || !Array.isArray(o.seasons)) return null;
  const seasons = o.seasons.flatMap((s: unknown): Season[] => {
    const r = s as Record<string, unknown> | null;
    if (!r || typeof r.season !== 'number' || !Number.isInteger(r.season)) return [];
    const [start, startIs] = parseMoment(r.start, r.startIs);
    const [end, endIs] = parseMoment(r.end, r.endIs);
    const src = r.source as Record<string, unknown> | null;
    const label = text(src?.label, 80);
    const url = text(src?.url, 300);
    return [
      {
        season: r.season,
        name: text(r.name, 60),
        start,
        startIs,
        end,
        endIs,
        source: label ? { label, url: url && /^https:\/\//.test(url) ? url : null, date: text(src?.date, 10) } : null,
      },
    ];
  });
  if (seasons.length === 0) return null;
  seasons.sort((a, b) => a.season - b.season);
  return { generatedAt: text(o.generatedAt, 40), seasons };
}

const stamp = (d: WipeDoc | null): number => (d?.generatedAt ? Date.parse(d.generatedAt) || 0 : 0);

/** The best copy at hand with no network: the last one read, or the built-in. */
export function localWipeDoc(): WipeDoc | null {
  const builtIn = parseWipeDoc(bundledDoc);
  let cached: WipeDoc | null = null;
  try {
    cached = parseWipeDoc(JSON.parse(safeGet(CACHE_KEY) ?? 'null'));
  } catch {
    /* a broken copy: the built-in one stands */
  }
  return stamp(cached) > stamp(builtIn) ? cached : builtIn;
}

/** The copy on GitHub (kept for next time), or null when it cannot be read. */
export async function fetchWipeDoc(): Promise<WipeDoc | null> {
  try {
    const res = await appFetch(`${SNAPSHOT_URL}/wipe.json`, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (!res.ok) return null;
    const doc = parseWipeDoc(await res.json());
    if (doc) safeSet(CACHE_KEY, JSON.stringify(doc));
    return doc;
  } catch {
    return null;
  }
}

/** A day alone is that day here, whatever the time zone; an hour is converted. */
export function momentOf(iso: string): Date {
  if (iso.length > 10) return new Date(iso);
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** Calendar days from one local day to another (a DST change does not count). */
export function daysBetween(from: Date, to: Date): number {
  return Math.round(
    (Date.UTC(to.getFullYear(), to.getMonth(), to.getDate()) - Date.UTC(from.getFullYear(), from.getMonth(), from.getDate())) / DAY_MS,
  );
}

/**
 * The newest season that started. "Started" is the file's word, not this
 * clock's: a season that opened at 01:00 UTC on the 24th is running while it is
 * still the 23rd in Brazil.
 */
const newestStarted = (doc: WipeDoc): Season | null => doc.seasons.filter((s) => s.start && s.startIs === 'done').at(-1) ?? null;

const endedBy = (s: Season, now: Date): boolean => !!s.end && momentOf(s.end).getTime() <= now.getTime();

export interface StartedSeason {
  season: number;
  name: string | null;
  start: Date;
  /** Which day of it today is (1 = the first). */
  day: number;
  /** Still going on. */
  running: boolean;
}

const dayOf = (start: Date, now: Date): number => Math.max(1, daysBetween(start, now) + 1);

/** The season the game is in, or the last one while none is running. */
export function startedSeason(doc: WipeDoc | null, now: Date): StartedSeason | null {
  const s = doc && newestStarted(doc);
  if (!s?.start) return null;
  const start = momentOf(s.start);
  return { season: s.season, name: s.name, start, day: dayOf(start, now), running: !endedBy(s, now) };
}

export interface WipeView {
  /** The season that will start: the next wipe. */
  season: number;
  name: string | null;
  certainty: 'date' | 'about' | 'estimate';
  at: Date;
  /** The hour is known too. */
  hasTime: boolean;
  /** Calendar days from today: 0 today, 1 tomorrow; negative once overdue. */
  days: number;
  /** Hours left (rounded up), in the last two days and with the hour known. */
  hours: number | null;
  /** The day came and nobody confirmed the start: it can open any moment. */
  due: boolean;
  source: SeasonSource | null;
  /** The season running now and which day of it today is (1 = the first). */
  current: { season: number; name: string | null; start: Date; day: number } | null;
  /** The season that ended, while none is running. */
  last: { season: number; name: string | null; end: Date } | null;
  /** How much of the wait is over, 0 to 1. */
  progress: number;
}

/** What to say at `now`. Null when the file tells nothing about a next wipe. */
export function wipeView(doc: WipeDoc | null, now: Date): WipeView | null {
  if (!doc) return null;
  const newest = newestStarted(doc);
  const next = doc.seasons.find((s) => s.start && s.startIs && s.startIs !== 'done' && s.season > (newest?.season ?? 0));
  if (!next?.start || !next.startIs || next.startIs === 'done') return null;

  const at = momentOf(next.start);
  const hasTime = next.start.length > 10;
  const days = daysBetween(now, at);
  const left = at.getTime() - now.getTime();
  const due = hasTime ? left <= 0 : days < 0 || (days === 0 && next.startIs !== 'date');

  const ended = !!newest && endedBy(newest, now);
  const current = newest?.start && !ended ? newest : null;
  // The wait runs from the end of the last season, or from its start while it runs.
  const from = newest ? momentOf(ended ? newest.end! : newest.start!) : null;
  const span = from ? at.getTime() - from.getTime() : 0;
  const progress = from && span > 0 ? Math.min(1, Math.max(0, (now.getTime() - from.getTime()) / span)) : 0;

  return {
    season: next.season,
    name: next.name,
    certainty: next.startIs,
    at,
    hasTime,
    days,
    hours: hasTime && left > 0 && left < HOURS_FROM_MS ? Math.ceil(left / HOUR_MS) : null,
    due,
    source: next.source,
    current: current ? { season: current.season, name: current.name, start: momentOf(current.start!), day: dayOf(momentOf(current.start!), now) } : null,
    last: newest && ended ? { season: newest.season, name: newest.name, end: momentOf(newest.end!) } : null,
    progress,
  };
}

/** How long what `view` says stays true: the next hour step, or local midnight. */
export function msToNextChange(view: WipeView | null, now: Date): number {
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() - now.getTime();
  const left = view ? view.at.getTime() - now.getTime() : 0;
  let wait = midnight;
  if (view?.hasTime && left > 0) {
    // In hours: when the count drops by one. Before that: when hours begin.
    wait = Math.min(wait, view.hours !== null ? left % HOUR_MS || HOUR_MS : left - HOURS_FROM_MS);
  }
  return Math.max(1000, wait + 500);
}

// ---- telling the player -------------------------------------------------------

const TOLD_KEY = 'tc_wipe_told_v1';

/** What was last said about the next wipe (so nothing is said twice). */
export interface WipeTold {
  season: number;
  /** The start as it was then ("2026-12-24"). */
  start: string;
  certainty: 'date' | 'about' | 'estimate';
  /** The last reminder given for it. */
  stage: 'none' | 'tomorrow' | 'today';
}

export type WipeNews = 'started' | 'moved' | 'confirmed' | 'tomorrow' | 'today';

const localDay = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * The news since `told`, if any, and what to remember from now on. The first
 * time nothing is news: the title bar already shows the countdown.
 */
export function wipeNews(view: WipeView, told: WipeTold | null): { news: WipeNews | null; told: WipeTold } {
  const start = localDay(view.at);
  const stage: WipeTold['stage'] =
    view.certainty !== 'date' ? 'none' : view.days <= 0 ? 'today' : view.days === 1 ? 'tomorrow' : 'none';
  const fresh: WipeTold = { season: view.season, start, certainty: view.certainty, stage };
  if (!told) return { news: null, told: fresh };
  // The season waited for is the one running now.
  if (view.season > told.season) return { news: view.current?.season === told.season ? 'started' : null, told: fresh };
  if (view.season < told.season) return { news: null, told: fresh };
  // An estimate moves with every new fact: not worth a word.
  if (view.certainty === 'estimate') return { news: null, told: fresh };
  if (told.start !== start) return { news: 'moved', told: fresh };
  if (told.certainty !== 'date' && view.certainty === 'date') return { news: 'confirmed', told: fresh };
  const rank = { none: 0, tomorrow: 1, today: 2 } as const;
  if (stage !== 'none' && rank[stage] > rank[told.stage]) return { news: stage, told: fresh };
  return { news: null, told: rank[stage] < rank[told.stage] ? { ...fresh, stage: told.stage } : fresh };
}

export function readTold(): WipeTold | null {
  try {
    const o = JSON.parse(safeGet(TOLD_KEY) ?? 'null') as Partial<WipeTold> | null;
    if (!o || typeof o.season !== 'number' || typeof o.start !== 'string') return null;
    return {
      season: o.season,
      start: o.start,
      certainty: o.certainty === 'date' || o.certainty === 'about' ? o.certainty : 'estimate',
      stage: o.stage === 'tomorrow' || o.stage === 'today' ? o.stage : 'none',
    };
  } catch {
    return null;
  }
}

export function writeTold(told: WipeTold): void {
  safeSet(TOLD_KEY, JSON.stringify(told));
}
