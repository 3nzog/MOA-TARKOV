// What Ctrl+K can find, made from the app's data. Pure: each list on its own,
// so the big one (items) is only made again when its data changes.
import type { TarkovTask } from '../api/types';
import type { AmmoData } from '../ballistics/data';
import { canonicalMapId } from '../map/canonicalMap';
import { SUPPORTED_MAP_NAMES } from '../map/mapDefs';
import type { ExitAliases } from '../poi/extractPanel';
import type { Poi } from '../poi/types';
import type { QuestInfo, QuestStatus } from '../progression/status';
import type { ProgressionData } from '../progression/types';
import { objectivePosition } from '../route/plan';
import { norm } from '../util/norm';
import type { PaletteEntry } from './paletteIndex';

/** The English names, for who knows things by them while the app speaks another language. */
export interface EnglishNames {
  items: Record<string, string[]>;
  quests: Record<string, string>;
}

const mapName = (id: string): string => SUPPORTED_MAP_NAMES[canonicalMapId(id)] ?? '';

export function mapEntries(): PaletteEntry[] {
  return Object.entries(SUPPORTED_MAP_NAMES).map(([id, label]) => ({ key: `map:${id}`, kind: 'map', id, label, boost: 10 }));
}

/** Your own quests come first, the ones you are done with last. */
const QUEST_BOOST: Partial<Record<QuestStatus, number>> = { active: 25, available: 10, complete: -15, failed: -15 };

export function questEntries(tasks: TarkovTask[], statuses: Map<string, QuestInfo>, english: EnglishNames | null): PaletteEntry[] {
  return tasks.map((task) => ({
    key: `quest:${task.id}`,
    kind: 'quest',
    id: task.id,
    label: task.name,
    also: [english?.quests[task.id] ?? '', task.trader?.name ?? ''],
    hint: task.trader?.name,
    boost: QUEST_BOOST[statuses.get(task.id)?.status ?? 'locked'],
  }));
}

/**
 * Every map's ways out, one per name: the game has some twice on the same spot
 * (one for PMCs, one for Scavs). The map on screen first.
 */
export function exitEntries(poisByMapId: Record<string, Poi[]>, aliases: ExitAliases, selectedMapId: string | null) {
  const entries: PaletteEntry[] = [];
  const byId = new Map<string, Poi[]>();
  const here = selectedMapId ? canonicalMapId(selectedMapId) : null;
  for (const [mapId, pois] of Object.entries(poisByMapId)) {
    const map = canonicalMapId(mapId);
    if (!SUPPORTED_MAP_NAMES[map]) continue;
    for (const poi of pois) {
      if (poi.category !== 'extract') continue;
      const id = `${map}|${norm(poi.label)}`;
      const same = byId.get(id);
      if (same) {
        same.push(poi);
        continue;
      }
      byId.set(id, [poi]);
      entries.push({
        key: `exit:${id}`,
        kind: 'exit',
        id,
        label: poi.label,
        also: [...(aliases[poi.id] ?? []), mapName(map)],
        hint: mapName(map),
        boost: map === here ? 20 : 0,
      });
    }
  }
  return { entries, byId };
}

/** Where a boss may be: each map, how likely, and the most likely spot there. */
export interface BossPlace {
  mapId: string;
  chance: number;
  at: { x: number; z: number } | null;
}

interface RosterMeta {
  roster?: { name: string; chance: number }[];
  here?: { name: string; chance: number }[];
}

export function bossEntries(poisByMapId: Record<string, Poi[]>) {
  const byName = new Map<string, BossPlace[]>();
  for (const [mapId, pois] of Object.entries(poisByMapId)) {
    const map = canonicalMapId(mapId);
    if (!SUPPORTED_MAP_NAMES[map]) continue;
    const best = new Map<string, { chance: number; at: BossPlace['at']; spot: number }>();
    for (const poi of pois) {
      if (poi.category !== 'boss') continue;
      const meta = (poi.meta ?? {}) as RosterMeta;
      for (const b of meta.roster ?? []) {
        if (!best.has(b.name)) best.set(b.name, { chance: b.chance, at: null, spot: 0 });
      }
      for (const h of meta.here ?? []) {
        const cur = best.get(h.name);
        if (cur && h.chance > cur.spot) best.set(h.name, { ...cur, at: { x: poi.position.x, z: poi.position.z }, spot: h.chance });
      }
    }
    for (const [name, b] of best) {
      const list = byName.get(name) ?? [];
      if (!byName.has(name)) byName.set(name, list);
      if (!list.some((p) => p.mapId === map)) list.push({ mapId: map, chance: b.chance, at: b.at });
    }
  }
  const entries: PaletteEntry[] = [];
  for (const [name, places] of byName) {
    places.sort((a, b) => b.chance - a.chance);
    entries.push({
      key: `boss:${name}`,
      kind: 'boss',
      id: name,
      label: name,
      also: places.map((p) => mapName(p.mapId)),
      hint: places.map((p) => mapName(p.mapId)).slice(0, 3).join(', '),
      boost: 5,
    });
  }
  return { entries, byName };
}

/** Every door and trunk a key opens, by the key's item id. */
export function lockPlaces(poisByMapId: Record<string, Poi[]>): Map<string, Poi[]> {
  const out = new Map<string, Poi[]>();
  for (const [mapId, pois] of Object.entries(poisByMapId)) {
    const map = canonicalMapId(mapId);
    // The night and the 21+ versions of a map have the same doors.
    if (!SUPPORTED_MAP_NAMES[map] || map !== mapId) continue;
    for (const poi of pois) {
      const key = poi.category === 'lock' ? poi.meta?.keyId : undefined;
      if (typeof key !== 'string') continue;
      const list = out.get(key);
      if (list) list.push(poi);
      else out.set(key, [poi]);
    }
  }
  return out;
}

/** Cartridges and every other item, by full, short and English name. */
export function itemEntries(data: ProgressionData, ammo: AmmoData | null, english: EnglishNames | null): PaletteEntry[] {
  const out: PaletteEntry[] = [];
  for (const [id, n] of Object.entries(data.names.items)) {
    const round = ammo?.ammo[id];
    const kind = round && !round.g ? 'ammo' : 'item';
    out.push({ key: `${kind}:${id}`, kind, id, label: n.name, also: [n.short, ...(english?.items[id] ?? [])] });
  }
  return out;
}

/** Where a quest can be worked on: an open objective with a place, on the map on screen if there is one. */
export function questPlace(
  task: TarkovTask,
  ticked: ReadonlySet<string>,
  selectedMapId: string | null,
): { mapId: string; x: number; z: number; objectiveId: string } | null {
  const maps = Object.keys(SUPPORTED_MAP_NAMES);
  const here = selectedMapId ? canonicalMapId(selectedMapId) : null;
  const order = here && maps.includes(here) ? [here, ...maps.filter((m) => m !== here)] : maps;
  const objectives = task.objectives ?? [];
  // What is left first; a quest with everything ticked still shows where it was.
  for (const list of [objectives.filter((o) => !ticked.has(o.id)), objectives]) {
    for (const mapId of order) {
      for (const o of list) {
        const at = objectivePosition(o, mapId);
        if (at) return { mapId, x: at.x, z: at.z, objectiveId: o.id };
      }
    }
  }
  return null;
}
