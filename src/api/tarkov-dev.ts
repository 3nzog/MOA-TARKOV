import type { APICache, TarkovTask, MapPoiData } from "./types";
import { remoteSnapshot, bundledSnapshot, type SnapshotField } from "./snapshot";
import { appFetch } from "./http";
import { adaptMapPois, type LocaleDoc, type MapsDoc } from "./adapt";
import { addQuotaRelief, safeSet } from "../util/safeStorage";

// tarkov.dev's GraphQL API has been returning 422 "GraphQL server unavailable"
// since 2026-07-21 (the-hideout/tarkov-api#474 — open, unanswered, and the repo
// has seen nothing but dependabot bumps since). This is the JSON API the
// tarkov.dev site itself is served from: same data, same BSG ids, actively
// updated. It answers with two documents per dataset — a language-independent
// base, and a { key: string } dictionary per language — which src/api/adapt.ts
// joins back into the domain types.
//
// Only POIs are read from here at runtime; /regular/maps answers every client.
// Quests come from the snapshot CI builds — see getTasks for why.
const BASE_URL = 'https://json.tarkov.dev';
const GAME_MODE = 'regular';
// Generous on purpose. The maps document alone is ~9.5 MB, which is over a
// minute on a slow residential link, and when this was 20s the abort fired
// mid-download: Tauri's HTTP plugin frees the request resource on abort, so the
// body read that followed failed with "The resource id N is invalid" instead of
// anything resembling a network error. A timeout still belongs here — the
// GraphQL path had none at all — but it has to be longer than the largest
// payload, not shorter.
const FETCH_TIMEOUT_MS = 120_000;

// Bumped from v4/v1: the payload shape changed with the upstream, and loadCache
// only checks that `data` exists — without a new key it would hand a v4-shaped
// blob to a v5-shaped consumer and fail somewhere far away from here.
const TASKS_CACHE_KEY = 'td_tasks_cache_v6';
const MAP_POIS_CACHE_KEY = 'td_map_pois_cache_v3';
// Wiped by clearCache and pruneLanguageCaches so an upgrade doesn't strand dead
// blobs in localStorage.
const LEGACY_CACHE_KEYS = ['td_tasks_cache_v4', 'td_tasks_cache_v5', 'td_maps_cache_v3', 'td_map_pois_cache_v1', 'td_map_pois_cache_v2'];

const CACHE_DURATION = 24 * 60 * 60 * 1000; // 24h — data is largely static between patches.

export type ApiLang = 'en' | 'pt' | 'ru' | 'ja' | 'zh' | 'es';
const ALL_LANGS: readonly ApiLang[] = ['en', 'pt', 'ru', 'ja', 'zh', 'es'];

// Caches are keyed per language, so a switch never serves one language's names
// in another. Only the language on screen keeps its copies, though: one
// language's worth is ~2.2M characters (POIs 1.8M, tasks 0.4M) against a quota
// of about 5M, so the second language a player tried used to fill it for good.
// From then on the POI cache never saved, and every start downloaded the maps
// document again. See pruneLanguageCaches.
const cacheKey = (base: string, lang: ApiLang): string => `${base}_${lang}`;
const LANG_CACHE_KEYS: readonly string[] = [TASKS_CACHE_KEY, MAP_POIS_CACHE_KEY];

// The language on screen: the app builds a client with the UI language for
// every load, so the newest client's language is the one whose caches matter.
let activeLang: ApiLang | null = null;

function storedKeys(): Set<string> {
  const keys = new Set<string>();
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k !== null) keys.add(k);
    }
  } catch {
    /* storage unavailable */
  }
  return keys;
}

/**
 * Removes what no screen needs: the pre-migration cache keys of every
 * language, and the cached datasets of every language but `keep` (only the
 * `onlyBase` dataset's, when given; none at all when `keep` is null). Returns
 * how many entries went.
 */
export function pruneLanguageCaches(keep: ApiLang | null, onlyBase?: string): number {
  const stored = storedKeys();
  let dropped = 0;
  const drop = (key: string): void => {
    if (!stored.has(key)) return;
    try {
      localStorage.removeItem(key);
      dropped += 1;
    } catch {
      /* storage unavailable */
    }
  };
  for (const lang of ALL_LANGS) {
    for (const legacy of LEGACY_CACHE_KEYS) drop(cacheKey(legacy, lang));
    if (keep === null || lang === keep) continue;
    for (const base of LANG_CACHE_KEYS) {
      if (onlyBase === undefined || base === onlyBase) drop(cacheKey(base, lang));
    }
  }
  return dropped;
}

// A full quota anywhere in the app (quest progress, settings, these caches)
// first gives up the other languages' copies; safeSet then tries again.
addQuotaRelief(() => pruneLanguageCaches(activeLang) > 0);

async function getJson<T>(path: string): Promise<T> {
  const res = await appFetch(`${BASE_URL}/${path}`, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  // The path belongs in the message: this call fans out to six URLs, and a bare
  // status tells you nothing about which one broke. The body snippet matters
  // just as much — an edge-served error page explains itself, a bare status
  // does not.
  if (!res.ok) {
    let detail = '';
    try {
      detail = ` :: ${(await res.text()).slice(0, 200)}`;
    } catch {
      /* body already consumed or unreadable */
    }
    throw new Error(`tarkov.dev returned HTTP ${res.status} for /${path}${detail}`);
  }
  return (await res.json()) as T;
}

// A 200 carrying the wrong shape must fail LOUDLY here, not quietly downstream.
// If the adapter were handed an undefined container it would either throw a bare
// TypeError from deep inside a join, or — worse — return an empty array that the
// caller would happily cache for 24h as if the game had no quests. Throwing lets
// the fallback ladder do its job and serve the cache or the snapshot instead.
function expectContainer<T>(doc: unknown, path: string[], what: string): T {
  let node: unknown = doc;
  for (const key of path) {
    if (typeof node !== 'object' || node === null) {
      throw new Error(`tarkov.dev returned an unexpected shape for ${what}`);
    }
    node = (node as Record<string, unknown>)[key];
  }
  if (typeof node !== 'object' || node === null) {
    throw new Error(`tarkov.dev returned an unexpected shape for ${what}`);
  }
  return node as T;
}

// The maps document is ~9.5 MB, and two loads need it: the POIs and the exit
// names in every language (getExitAliases). Both start at boot from separate
// clients, so the request is shared at module scope while it is in flight: one
// download serves every caller asking at the same time. It is NOT kept once it
// has arrived. Held for the session it pinned about 9 MB of heap on every day
// the POI cache was refreshed, to spare a download only a language switch
// would make. There is no HTTP cache behind it either: appFetch goes through
// Tauri's HTTP plugin, which has none.
const mapsDocMemo = new Map<string, Promise<MapsDoc>>();
const mapsLocaleMemo = new Map<ApiLang, Promise<LocaleDoc>>();

/** One request per key while it is in flight; forgotten once it settles, either way. */
function shared<K, V>(memo: Map<K, Promise<V>>, key: K, start: () => Promise<V>): Promise<V> {
  const inFlight = memo.get(key);
  if (inFlight) return inFlight;
  const p: Promise<V> = start().finally(() => {
    // Only this request's own entry: clearCache may have replaced it since.
    if (memo.get(key) === p) memo.delete(key);
  });
  memo.set(key, p);
  return p;
}

// Key and item names for the map (locked doors, extract fees): the bundled
// snapshot (data/snapshot/progression-<lang>.json) already has them.
const itemLocales = import.meta.glob<{ default: { items?: Record<string, [string, string?]> } }>(
  '../../data/snapshot/progression-*.json',
);
async function bundledItemNames(lang: string): Promise<Record<string, string>> {
  const key =
    Object.keys(itemLocales).find((k) => k.endsWith(`progression-${lang}.json`)) ??
    Object.keys(itemLocales).find((k) => k.endsWith('progression-en.json'));
  if (!key) return {};
  try {
    const items = (await itemLocales[key]()).default.items ?? {};
    return Object.fromEntries(Object.entries(items).map(([id, v]) => [id, Array.isArray(v) ? v[0] : String(v)]));
  } catch {
    return {};
  }
}

function mapsDoc(): Promise<MapsDoc> {
  return shared(mapsDocMemo, GAME_MODE, () => getJson<MapsDoc>(`${GAME_MODE}/maps`));
}

function mapsLocale(lang: ApiLang): Promise<LocaleDoc> {
  return shared(mapsLocaleMemo, lang, () => getJson<LocaleDoc>(`${GAME_MODE}/maps_${lang}`));
}

/** A cache hit, plus whether it is past CACHE_DURATION. */
interface CacheHit<T> {
  data: T;
  timestamp: number;
  stale: boolean;
}

// An expired entry is reported as stale but NEVER deleted. Deleting on read was
// a real outage amplifier: when tarkov.dev went down (2026-08-17, GraphQL 422
// for hours), every app that opened past the 24h mark threw away the good copy
// it was holding, then failed to replace it, and showed an empty screen. Quest
// data is near-static between game patches, so an old copy is worth far more
// than nothing. The only writer is saveCache, on a successful fetch.
function loadCache<T>(key: string): CacheHit<T> | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as APICache<T>;
    if (parsed?.data === undefined || typeof parsed.timestamp !== 'number') return null;
    return {
      data: parsed.data,
      timestamp: parsed.timestamp,
      stale: Date.now() - parsed.timestamp >= CACHE_DURATION,
    };
  } catch {
    return null;
  }
}

// A write that fails is skipped: it is a cache, the app works without it.
// safeSet answers a full quota by pruning (the relief registered above) and
// trying once more. True when the entry was stored.
function saveCache<T>(key: string, data: T): boolean {
  let json: string;
  try {
    json = JSON.stringify({ data, timestamp: Date.now() } as APICache<T>);
  } catch {
    return false;
  }
  return safeSet(key, json);
}

/**
 * When a dataset was served from an expired cache because the network attempt
 * failed. `servedAt` is the timestamp of the OLDEST such copy, so the UI can say
 * how far behind the user actually is.
 */
export interface StaleInfo {
  stale: boolean;
  servedAt: number | null;
}

export class TarkovDevClient {
  private lang: ApiLang;
  /** baseKey -> timestamp of the expired copy served for it. */
  private servedStale = new Map<string, number>();

  constructor(lang: ApiLang = 'en') {
    this.lang = lang;
    activeLang = lang;
  }

  /** Whether any dataset fell back past the live API (cache or snapshot). */
  get staleInfo(): StaleInfo {
    if (this.servedStale.size === 0) return { stale: false, servedAt: null };
    return { stale: true, servedAt: Math.min(...this.servedStale.values()) };
  }

  /**
   * Resolution order, best source first:
   *
   *   1. a fresh local cache            — no network at all
   *   2. the dataset's own source        — the live API for POIs, the committed
   *                                        snapshot for tasks (see getTasks)
   *   3. an expired local cache         — your data, just old
   *   4. the snapshot compiled into the binary
   *
   * Steps 3-5 exist because tarkov.dev is the app's only upstream, and when it
   * is down there is nothing the app can do to make it come back. What it can
   * do is refuse to lose what it already had, and refuse to start from nothing.
   * The error only reaches the caller when every tier is empty.
   *
   * Fallback data is never written to the cache: a cached fallback would look
   * fresh for the next 24h and stop the app retrying the real API on launch.
   */
  private async load<T>(
    baseKey: string,
    fetchFresh: () => Promise<T>,
    force: boolean,
    snapshotField?: SnapshotField,
  ): Promise<T> {
    const key = cacheKey(baseKey, this.lang);
    const cached = loadCache<T>(key);

    if (!force && cached && !cached.stale) {
      this.servedStale.delete(baseKey);
      return cached.data;
    }

    try {
      const data = await fetchFresh();
      // A new copy for the language on screen (it changed, or this one
      // expired) leaves the other languages' copies of the dataset as dead
      // weight. Removed only now, once the replacement is stored: a switch
      // made offline keeps the copy it could not replace.
      if (saveCache(key, data) && this.lang === activeLang) pruneLanguageCaches(this.lang, baseKey);
      this.servedStale.delete(baseKey);
      return data;
    } catch (err) {
      const why = err instanceof Error ? err.message : String(err);
      if (cached) {
        const age = Math.round((Date.now() - cached.timestamp) / 3_600_000);
        console.warn(`[tarkov.dev] ${baseKey}: fetch failed, serving cache from ~${age}h ago —`, why);
        this.servedStale.set(baseKey, cached.timestamp);
        return cached.data;
      }

      // Only the bundled tier remains here. The repo snapshot is no longer a
      // fallback for tasks — it IS the primary source now — so retrying it in
      // this catch would just fetch the same URL a second time.
      if (snapshotField) {
        const local = await bundledSnapshot<T>(this.lang, snapshotField);
        if (local) {
          console.warn(`[tarkov.dev] ${baseKey}: offline, serving the bundled snapshot —`, why);
          this.servedStale.set(baseKey, local.generatedAt ?? Date.now());
          return local.data;
        }
      }

      throw err;
    }
  }

  /**
   * Quests come from the committed snapshot, not from the live API.
   *
   * `/regular/tasks` is the one endpoint the app cannot start without, and it is
   * the one endpoint that will not serve this app. Measured 2026-08-26: curl and
   * PowerShell both get 200 over HTTP/1.1 and HTTP/2, with or without every
   * header combination tried; the webview gets a response carrying no
   * Access-Control-Allow-Origin, where its siblings /regular/maps,
   * /regular/traders and every locale file carry it; and Tauri's HTTP plugin —
   * a plain reqwest call from Rust, with no CORS in the picture at all — gets
   * `404 {"error":"Not found"}` for the exact URL curl succeeds on, with no
   * redirect. Whatever the edge rule is, it is not ours to fix and not
   * something to depend on at launch.
   *
   * So the fetch moves to where it works: CI, in Node, once a day, committing
   * the result to data/snapshot. The app reads that over GitHub's CDN. Quest
   * data only moves with game patches — the cache below has always been 24h for
   * exactly that reason — so a daily rebuild costs no meaningful freshness.
   *
   * POIs still come from the live API: /regular/maps answers everyone.
   */
  async getTasks(force = false): Promise<TarkovTask[]> {
    return this.load<TarkovTask[]>(
      TASKS_CACHE_KEY,
      async () => {
        const snap = await remoteSnapshot<TarkovTask[]>(this.lang, 'tasks');
        if (!snap) throw new Error('the committed snapshot is unavailable');
        return snap.data;
      },
      force,
      'tasks',
    );
  }

  // No snapshot tier: POIs are the largest payload by far and the app already
  // renders usefully without them, so they stay out of the committed snapshot.
  async getMapPois(force = false): Promise<MapPoiData[]> {
    return this.load<MapPoiData[]>(
      MAP_POIS_CACHE_KEY,
      async () => {
        const [maps, mapsLoc, itemNames] = await Promise.all([mapsDoc(), mapsLocale(this.lang), bundledItemNames(this.lang)]);
        expectContainer(maps, ['data', 'maps'], 'maps');
        return adaptMapPois({ maps, mapsLocale: mapsLoc, itemNames });
      },
      force,
    );
  }

  clearCache(): void {
    // Clear every per-language slot, current and legacy. This is the explicit
    // user-driven wipe (Settings -> clear cache); expiry alone never deletes.
    for (const lang of ALL_LANGS) {
      localStorage.removeItem(cacheKey(TASKS_CACHE_KEY, lang));
      localStorage.removeItem(cacheKey(MAP_POIS_CACHE_KEY, lang));
      for (const legacy of LEGACY_CACHE_KEYS) {
        localStorage.removeItem(cacheKey(legacy, lang));
      }
    }
    mapsDocMemo.clear();
    mapsLocaleMemo.clear();
    this.servedStale.clear();
  }
}

// ---- Exit names in every language -----------------------------------------
// The O+O list in a screenshot is in whatever language the game runs in, which
// need not be the app's. Every extract and transit gets its name in all six
// languages (transits: the destination map's name), keyed like Poi ids. Small
// (~tens of KB), so it is cached for a week; building it needs the maps
// document once.
const EXIT_ALIASES_KEY = 'td_exit_aliases_v1';
const EXIT_ALIASES_TTL = 7 * 24 * 60 * 60 * 1000;
let exitAliasesMemo: Promise<Record<string, string[]>> | null = null;

export function getExitAliases(): Promise<Record<string, string[]>> {
  if (exitAliasesMemo) return exitAliasesMemo;
  const cached = loadCache<Record<string, string[]>>(EXIT_ALIASES_KEY);
  if (cached && Date.now() - cached.timestamp < EXIT_ALIASES_TTL) {
    exitAliasesMemo = Promise.resolve(cached.data);
    return exitAliasesMemo;
  }
  exitAliasesMemo = (async () => {
    // The six locales go out with the maps document, not after it: a POI load
    // running at the same time (boot) then shares its locale request too, where
    // asking later would download it again (requests are shared only while in
    // flight).
    const [maps, locales] = await Promise.all([
      mapsDoc(),
      Promise.allSettled(ALL_LANGS.map((l) => mapsLocale(l))),
    ]);
    const out: Record<string, Set<string>> = {};
    const add = (id: string, name: string | undefined) => {
      const n = name?.trim();
      if (n) (out[id] ??= new Set()).add(n);
    };
    for (const r of locales) {
      if (r.status !== 'fulfilled') continue;
      for (const m of adaptMapPois({ maps, mapsLocale: r.value })) {
        for (const e of m.extracts ?? []) add(`extract:${e.id}`, e.name);
        for (const t of m.transits ?? []) add(`transit:${t.id}`, t.map?.name);
      }
    }
    const data = Object.fromEntries(Object.entries(out).map(([k, v]) => [k, [...v]]));
    if (Object.keys(data).length > 0) saveCache(EXIT_ALIASES_KEY, data);
    return data;
  })().catch((err: unknown) => {
    exitAliasesMemo = null;
    // An old copy beats nothing; the matcher also works with the app language alone.
    if (cached) return cached.data;
    throw err;
  });
  return exitAliasesMemo;
}

