// What an exit asks for, from the wiki's extraction table ("Requirements"
// column, in English): turned into short tags the app shows in the player's
// language (paracord, ice pick, no armour, no backpack, green flare, a code
// note, the minefield map, power, a lever, co-op, paying), with the wiki's
// own words kept for the details.
import { useEffect, useMemo, useState } from 'react';
import type { Poi } from '../poi/types';
import { DOUBT } from '../route/exits';
import { fetchWikiExtracts, findInWikiIndex, indexWikiExtracts, type WikiExtract } from './wikiExtracts';

export type ReqTag =
  | 'paracord'
  | 'redRebel'
  | 'noArmor'
  | 'noBackpack'
  | 'flareZone'
  | 'greenFlare'
  | 'redFlare'
  | 'codeNote'
  | 'minefieldMap'
  | 'coop'
  | 'pay'
  | 'power'
  | 'lever'
  | 'keyItem'
  | 'notAlways'
  | 'singleUse'
  | 'other';

export interface ExitReqs {
  tags: { tag: ReqTag; arg?: string }[];
  /** The wiki's words ("" when it lists nothing). */
  text: string;
}

const RULES: [RegExp, ReqTag][] = [
  [/paracord/i, 'paracord'],
  [/red rebel|ice pick/i, 'redRebel'],
  [/no (body )?armou?r/i, 'noArmor'],
  [/no backpack/i, 'noBackpack'],
  [/signal flare area|shoot a green flare/i, 'flareZone'],
  [/green flare/i, 'greenFlare'],
  [/red flare/i, 'redFlare'],
  [/minefield map/i, 'minefieldMap'],
  [/scav \+ pmc|co-?op/i, 'coop'],
  [/per player|roubles|₽|\bpay/i, 'pay'],
  [/\bpower\b/i, 'power'],
  [/lever|button|switch|urinal/i, 'lever'],
  [/keycard|\bkey\b|utility plan/i, 'keyItem'],
];

/** The tags for one exit's wiki row (pure, for tests). */
export function exitReqs(row: Pick<WikiExtract, 'requirements' | 'always' | 'singleUse'> | null): ExitReqs | null {
  if (!row) return null;
  const text = (row.requirements ?? '').trim();
  const real = text && text !== '-' ? text : '';
  const tags: ExitReqs['tags'] = [];
  const code = /code word ([\p{L}\p{N}-]+)/iu.exec(real);
  if (code) tags.push({ tag: 'codeNote', arg: code[1] });
  for (const [re, tag] of RULES) {
    // "Shoot a green flare … flare area" is the flare zone, not "green flare = open".
    if (tag === 'greenFlare' && tags.some((x) => x.tag === 'flareZone')) continue;
    if (re.test(real) && !tags.some((x) => x.tag === tag)) tags.push({ tag });
  }
  if (real && tags.length === 0) tags.push({ tag: 'other' });
  if (row.always === false) tags.push({ tag: 'notAlways' });
  if (row.singleUse === true) tags.push({ tag: 'singleUse' });
  return tags.length === 0 ? null : { tags, text: real };
}

// Distinct name lists one lookup remembers (a map has a few dozen exits).
const LOOKUP_MAX = 512;

/**
 * A map's exits' requirements from its wiki table, by any of an exit's names
 * (null: the wiki has no row for that exit; a row asking for nothing gives no
 * tags). The rows are keyed once and each list of names is answered once: the
 * map asks for every exit on each render. The answers are shared, read-only.
 */
export function exitReqsLookup(rows: WikiExtract[]): (names: string[]) => ExitReqs | null {
  const index = indexWikiExtracts(rows);
  const known = new Map<string, ExitReqs | null>();
  return (names) => {
    const key = names.join('\u0001');
    const hit = known.get(key);
    if (hit !== undefined) return hit;
    const row = findInWikiIndex(index, names);
    const reqs = row ? (exitReqs(row) ?? { tags: [], text: '' }) : null;
    if (known.size >= LOOKUP_MAX) known.clear();
    known.set(key, reqs);
    return reqs;
  };
}

/** The exits' requirements on a map (from the wiki, cached a few days); a lookup by any of an exit's names (null: no wiki row). */
export function useExitReqs(mapId: string | null): ((names: string[]) => ExitReqs | null) | null {
  const [rows, setRows] = useState<{ mapId: string; rows: WikiExtract[] } | null>(null);
  useEffect(() => {
    if (!mapId) return;
    let alive = true;
    fetchWikiExtracts(mapId)
      .then((r) => alive && setRows({ mapId, rows: r }))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [mapId]);
  return useMemo(() => (rows && rows.mapId === mapId ? exitReqsLookup(rows.rows) : null), [rows, mapId]);
}

/**
 * `fn` answered once per POI and kept while the caller keeps the returned
 * function (rebuild it when what `fn` reads changes). Keyed by the POI object,
 * not its id: a language switch reloads the POIs with the same ids and new
 * localized names, and those get fresh answers.
 */
export function oncePerPoi<T>(fn: (poi: Poi) => T): (poi: Poi) => T {
  const known = new WeakMap<Poi, { v: T }>();
  return (poi) => {
    let hit = known.get(poi);
    if (!hit) {
      hit = { v: fn(poi) };
      known.set(poi, hit);
    }
    return hit.v;
  };
}

const DOUBT_OF: Partial<Record<ReqTag, number>> = {
  coop: DOUBT.coop,
  paracord: DOUBT.item,
  redRebel: DOUBT.item,
  flareZone: DOUBT.item,
  greenFlare: DOUBT.item,
  redFlare: DOUBT.item,
  codeNote: DOUBT.item,
  minefieldMap: DOUBT.item,
  keyItem: DOUBT.item,
  noArmor: DOUBT.outfit,
  noBackpack: DOUBT.outfit,
  notAlways: DOUBT.maybeClosed,
  pay: DOUBT.pay,
  other: DOUBT.pay,
};

/**
 * How much farther an exit counts when one is chosen for you (seconds), from
 * what it asks for. `listed`: the game's own list has it, so it is open.
 */
export function exitDoubt(reqs: ExitReqs, listed: boolean): number {
  return reqs.tags.reduce((most, { tag }) => Math.max(most, tag === 'notAlways' && listed ? 0 : (DOUBT_OF[tag] ?? 0)), 0);
}

/**
 * What the map data itself says an exit needs, in the player's language: for
 * the exits the wiki does not list, and until its table was read.
 */
export function dataLabels(p: Poi, t: (key: string, opts?: Record<string, unknown>) => string): string[] {
  const m = (p.meta ?? {}) as {
    isCar?: boolean;
    requiresSwitch?: boolean;
    requiresItem?: boolean;
    switches?: (string | null | undefined)[];
    payName?: string;
    payCount?: number;
  };
  const out: string[] = [];
  if (m.isCar) out.push(t('exitReq.pay'));
  else if (m.requiresItem) out.push(m.payName ? [m.payCount && m.payCount > 1 ? `${m.payCount}×` : '', m.payName].filter(Boolean).join(' ') : t('exitReq.keyItem'));
  if (m.requiresSwitch) out.push([t('exitReq.lever'), (m.switches ?? []).filter(Boolean).join(', ')].filter(Boolean).join(': '));
  return out;
}

/** The tags in the player's language (one short line per tag). */
export function reqLabels(reqs: ExitReqs | null, t: (key: string, opts?: Record<string, unknown>) => string): string[] {
  return reqs ? reqs.tags.map((x) => t(`exitReq.${x.tag}`, { arg: x.arg ?? '' })) : [];
}
