// Transforms tarkov.dev per-map data (MapPoiData) into the unified Poi model.
// All the judgment lives here (extract classification, the boss "join", loot
// bucketing) so the render layer stays dumb.
//
// Data realities baked in (verified against the live tarkov.dev schema + data):
//  - Extracts carry coords + faction + switches + transferItem → we classify
//    visual variants (car / switch-gated / item-required / plain); color comes
//    from the faction facet at render time. Live per-raid availability is NOT
//    knowable, so we show all and let the faction filter hide Scav-only exits.
//  - Bosses have NO coordinates of their own; their spawnLocations are display
//    names ("Dorms", "Stronghold") that do NOT match the internal spawn
//    zoneName codes. So boss markers are placed at boss-category SPAWN coords
//    and labeled generically, with the map's boss roster + chances in the note.
//  - Loot containers are numerous → we bucket them by name so a type sub-filter
//    (medbag/safe/computer/ammo/…) can thin the set.
import { canonicalMapId } from "../map/canonicalMap";
import type { Poi } from "./types";
import type {
  MapPoiData,
  MapExtractRaw,
  MapTransitRaw,
  MapSpawnRaw,
  BossSpawnRaw,
  MapHazardRaw,
  LootContainerPositionRaw,
  MapPosition,
  MapLockRaw,
  MapNamedPointRaw,
} from "../api/types";

function hasPos(p?: MapPosition | null): p is MapPosition {
  return !!p && typeof p.x === "number" && typeof p.z === "number";
}

function pos(p: MapPosition): { x: number; y: number; z: number } {
  return { x: p.x, y: typeof p.y === "number" ? p.y : 0, z: p.z };
}

// ---- Extracts -------------------------------------------------------------
/** The rouble item: what the car exits are paid with. */
export const ROUBLES = "5449016a4bdc2d6f028b456f";

// Glyph by special-requirement variant. Color is not set here: the render
// layer colors every tarkov.dev POI by facet (registry.colorForFacet).

function extractToPoi(mapId: string, e: MapExtractRaw): Poi | null {
  if (!hasPos(e.position)) return null;
  const faction = (e.faction ?? "shared").toLowerCase();
  const requiresSwitch = !!(e.switches && e.switches.length > 0);
  const requiresItem = !!(e.transferItem && e.transferItem.item);
  const payItem = e.transferItem?.item?.id;
  const payCount = e.transferItem?.count;
  // The paid car exits (V-Ex and the like) are the ones paid in roubles; the
  // name alone misses them in languages where it has no "car" in it.
  const isCar = payItem === ROUBLES || /\bcar\b|v-?ex/i.test(e.name ?? "");

  // Visual variant priority: car > switch > item > plain. Drives the glyph.
  const glyph = isCar ? "C" : requiresSwitch ? "S" : requiresItem ? "$" : "E";
  const variant = isCar ? "car" : requiresSwitch ? "switch" : requiresItem ? "item" : "plain";

  const notes: string[] = [
    faction === "pmc" ? "PMC exit" : faction === "scav" ? "Scav-only exit" : "Shared (co-op) exit",
  ];
  if (isCar) notes.push("car extract");
  if (requiresSwitch) {
    const names = (e.switches ?? []).map((s) => s.name).filter(Boolean).join(", ");
    notes.push(names ? `needs switch: ${names}` : "needs switch");
  }
  if (requiresItem) {
    const itemName = e.transferItem?.item?.name;
    notes.push(itemName ? `requires: ${itemName}` : "requires item/payment");
  }

  return {
    id: `extract:${e.id}`,
    category: "extract",
    subtype: variant,
    mapId,
    position: pos(e.position),
    label: e.name ?? "Extract",
    note: notes.join(" · "),
    source: "tarkov-dev",
    meta: {
      faction,
      requiresSwitch,
      requiresItem,
      isCar,
      glyph,
      payItem,
      payCount,
      switches: (e.switches ?? []).map((s) => s.name).filter(Boolean),
      payName: e.transferItem?.item?.name,
    },
  };
}

// ---- Transits -------------------------------------------------------------
function transitToPoi(mapId: string, t: MapTransitRaw): Poi | null {
  if (!hasPos(t.position)) return null;
  const dest = t.map?.name;
  return {
    id: `transit:${t.id}`,
    category: "transit",
    subtype: "transit",
    mapId,
    position: pos(t.position),
    label: dest ? `Transit → ${dest}` : t.description || "Transit",
    note: [t.description, t.conditions].filter(Boolean).join(" · ") || undefined,
    source: "tarkov-dev",
    meta: { destMapId: t.map?.id, destMapName: dest, conditions: t.conditions },
  };
}

// ---- Spawns + Bosses ------------------------------------------------------
function catMatch(cats: string[] | undefined, re: RegExp): boolean {
  return !!cats && cats.some((c) => re.test(c));
}

interface RosterEntry {
  name: string;
  normalizedName: string;
  /** Chance the boss is in the raid at all. */
  chance: number;
  /** Where it appears when it does: spawn zone and the share of raids it uses it. */
  zones: { zone: string; chance: number }[];
}

function bossRoster(bosses?: BossSpawnRaw[]): RosterEntry[] {
  if (!bosses) return [];
  return bosses
    .filter((b) => b.boss?.name)
    .map((b) => {
      const zones = (b.spawnLocations ?? [])
        .filter((l) => !!l.name)
        .map((l) => ({ zone: l.name!, chance: l.chance ?? 0 }));
      // The boss's own chance; a zone's chance is where it goes once it is in
      // the raid (a zone at 100% does not make the boss certain).
      const chance = b.spawnChance ?? zones.reduce((m, z) => Math.max(m, z.chance), 0);
      return {
        name: b.boss!.name,
        normalizedName: b.boss!.normalizedName ?? "",
        chance,
        zones,
      };
    });
}

function spawnsToPois(
  mapId: string,
  spawns: MapSpawnRaw[] | undefined,
  bosses?: BossSpawnRaw[],
): Poi[] {
  if (!spawns) return [];
  const roster = bossRoster(bosses);
  const rosterNote = roster.length
    ? "Map bosses: " +
      roster.map((r) => `${r.name} ${Math.round(r.chance * 100)}%`).join(", ")
    : undefined;
  // Boss-category spawns can't be identified per-coordinate, so we label them by
  // the map roster. Only call them "cultist" when the roster is cultist-EXCLUSIVE
  // — otherwise a map like Customs (Reshala + cultists) would fold every boss
  // spawn into the cultist facet, leaving the Boss facet empty (the v0.7 bug).
  const isCultist = (r: RosterEntry) => /cultist|sektant|sectant/i.test(r.normalizedName);
  const onlyCultist = roster.length > 0 && roster.every(isCultist);

  const out: Poi[] = [];
  spawns.forEach((s, i) => {
    if (!hasPos(s.position)) return;
    const p = pos(s.position);
    const isBoss = catMatch(s.categories, /boss/i);
    // Scav snipers ("marksman") spawn in zones named ZoneSnipe… / …Sniper;
    // only some maps also tag them with a "sniper" category.
    const isSniper = catMatch(s.categories, /sniper/i) || /snipe/i.test(s.zoneName ?? "");

    if (isBoss) {
      // Coords are real; the specific boss is unknowable per-coordinate (see
      // header note), so label generically and carry the roster in the tooltip.
      // Which bosses use this spot's zone, and how likely each is to be here.
      const here = roster
        .map((r) => ({ name: r.name, chance: r.chance * (r.zones.find((z) => z.zone === s.zoneName)?.chance ?? 0) }))
        .filter((h) => h.chance > 0)
        .sort((a, b) => b.chance - a.chance);
      out.push({
        id: `boss:${mapId}:${i}`,
        category: "boss",
        subtype: onlyCultist ? "cultist" : "boss",
        mapId,
        position: p,
        label: "Boss spawn",
        note: rosterNote,
        source: "tarkov-dev",
        meta: { zoneName: s.zoneName, categories: s.categories, roster, here },
      });
      return;
    }

    if (isSniper) {
      out.push({
        id: `sniper:spawn:${mapId}:${i}`,
        category: "sniper",
        subtype: "spawn",
        mapId,
        position: p,
        label: "Sniper Scav",
        note: s.zoneName || undefined,
        source: "tarkov-dev",
        meta: { labelKey: "map.poi.sniper", zoneName: s.zoneName },
      });
      return;
    }
    const sides = (s.sides ?? []).map((x) => x.toLowerCase());
    const subtype = isSniper
      ? "sniper"
      : sides.includes("pmc")
        ? "pmc"
        : sides.includes("scav")
          ? "scav"
          : "all";
    out.push({
      id: `spawn:${mapId}:${i}`,
      category: "spawn",
      subtype,
      mapId,
      position: p,
      label: isSniper ? "Sniper spawn" : `${subtype.toUpperCase()} spawn`,
      note: s.zoneName || undefined,
      source: "tarkov-dev",
      meta: { sides: s.sides, categories: s.categories, zoneName: s.zoneName },
    });
  });
  return out;
}

// ---- Hazards --------------------------------------------------------------
function hazardToPoi(mapId: string, h: MapHazardRaw, i: number): Poi | null {
  if (!hasPos(h.position)) return null;
  const type = (h.hazardType ?? "hazard").toLowerCase();
  const outline = (h.outline ?? []).filter(hasPos).map((o) => ({ x: o.x, z: o.z }));
  // "ScavRole/Marksman": the zone a Scav sniper holds.
  if (type === "sniper") {
    return {
      id: `sniper:zone:${mapId}:${i}`,
      category: "sniper",
      subtype: "zone",
      mapId,
      position: pos(h.position),
      label: "Sniper Scav",
      source: "tarkov-dev",
      meta: { labelKey: "map.poi.sniper", outline },
    };
  }
  if (type === "minefield") {
    return {
      id: `minefield:${mapId}:${i}`,
      category: "minefield",
      subtype: "minefield",
      mapId,
      position: pos(h.position),
      label: "Minefield",
      source: "tarkov-dev",
      meta: { labelKey: "map.poi.minefield", outline },
    };
  }
  return {
    id: `hazard:${mapId}:${i}`,
    category: "hazard",
    subtype: (h.hazardType ?? "hazard").toLowerCase(),
    mapId,
    position: pos(h.position),
    label: h.name || h.hazardType || "Hazard",
    note: h.hazardType,
    source: "tarkov-dev",
    meta: { hazardType: h.hazardType },
  };
}

// ---- Locks, mounted guns, BTR stops, switches -------------------------------
function lockToPoi(mapId: string, l: MapLockRaw, i: number): Poi | null {
  if (!hasPos(l.position)) return null;
  const trunk = l.lockType === "trunk";
  return {
    id: `lock:${mapId}:${i}`,
    category: "lock",
    subtype: trunk ? "trunk" : "door",
    mapId,
    position: pos(l.position),
    label: l.keyName || (trunk ? "Locked trunk" : "Locked door"),
    source: "tarkov-dev",
    meta: { labelKey: l.keyName ? undefined : trunk ? "map.poi.lockedTrunk" : "map.poi.lockedDoor", keyId: l.keyId, needsPower: l.needsPower, trunk },
  };
}

function namedToPoi(
  mapId: string,
  category: "stationary" | "btr" | "switch",
  n: MapNamedPointRaw,
  i: number,
): Poi | null {
  if (!hasPos(n.position)) return null;
  // Some names come through untranslated as internal keys; fall back to a generic label.
  const raw = (n.name ?? "").trim();
  const usable = raw && !/^[0-9a-f]{24}\b|\/|^switch_|_/i.test(raw) ? raw : "";
  return {
    id: `${category}:${mapId}:${i}`,
    category,
    subtype: category,
    mapId,
    position: pos(n.position),
    label: usable || category,
    source: "tarkov-dev",
    meta: { labelKey: usable ? undefined : `map.poi.${category}` },
  };
}

// ---- Loot containers ------------------------------------------------------
// Bucket by container name so the loot type sub-filter can thin the large set.
export function lootBucket(normalizedName?: string, name?: string): string {
  const s = `${normalizedName ?? ""} ${name ?? ""}`.toLowerCase();
  // Buried barrel / ground caches — split out of "other" so they get their own
  // (coin) marker. Checked first: "cache"/"buried" don't collide with the rules
  // below.
  if (/cache|buried/.test(s)) return "stash";
  if (/med|aid|first/.test(s)) return "medbag";
  if (/safe/.test(s)) return "safe";
  if (/pc|computer|tech|server/.test(s)) return "computer";
  if (/ammo|cartridge|grenade/.test(s)) return "ammo";
  if (/cash|money|register/.test(s)) return "cash";
  if (/weapon|gun|rack/.test(s)) return "weapon";
  if (/jacket/.test(s)) return "jacket";
  if (/duffle|duffel|sport|bag/.test(s)) return "bag";
  if (/drawer|cabinet|filing|wooden|crate|box|case/.test(s)) return "container";
  return "other";
}

function lootToPoi(mapId: string, lc: LootContainerPositionRaw, i: number): Poi | null {
  if (!hasPos(lc.position)) return null;
  const name = lc.lootContainer?.name;
  const bucket = lootBucket(lc.lootContainer?.normalizedName, name);
  return {
    id: `loot:${mapId}:${i}`,
    category: "loot",
    subtype: bucket,
    mapId,
    position: pos(lc.position),
    label: name || "Container",
    source: "tarkov-dev",
    meta: { bucket, normalizedName: lc.lootContainer?.normalizedName },
  };
}

// ---- Scav snipers: inside the map or on its edge ---------------------------
// tarkov.dev's marksman zones include the ones past the map's edge (they shoot
// whoever crosses the boundary). Players care about the ones inside: there is
// loot and spawns all around them. Sniper spawn points are always inside.
const NEAR_50 = 12;
const NEAR_100 = 80;

export function markInnerSnipers(pois: Poi[]): void {
  const around = pois.filter(
    (p) => p.category === "loot" || (p.category === "spawn" && (p.subtype === "pmc" || p.subtype === "scav")),
  );
  for (const s of pois) {
    if (s.category !== "sniper") continue;
    let inner = s.subtype !== "zone";
    if (!inner) {
      let n50 = 0;
      let n100 = 0;
      for (const p of around) {
        const d = Math.hypot(p.position.x - s.position.x, p.position.z - s.position.z);
        if (d <= 50) n50 += 1;
        if (d <= 100) n100 += 1;
      }
      inner = n50 >= NEAR_50 || n100 >= NEAR_100;
    }
    s.meta = { ...(s.meta ?? {}), inner };
  }
}

// ---- Public API -----------------------------------------------------------
export function mapDataToPois(map: MapPoiData): Poi[] {
  const id = map.id;
  const out: Poi[] = [];
  for (const e of map.extracts ?? []) {
    const p = extractToPoi(id, e);
    if (p) out.push(p);
  }
  for (const t of map.transits ?? []) {
    const p = transitToPoi(id, t);
    if (p) out.push(p);
  }
  out.push(...spawnsToPois(id, map.spawns, map.bosses));
  (map.hazards ?? []).forEach((h, i) => {
    const p = hazardToPoi(id, h, i);
    if (p) out.push(p);
  });
  (map.lootContainers ?? []).forEach((lc, i) => {
    const p = lootToPoi(id, lc, i);
    if (p) out.push(p);
  });
  (map.locks ?? []).forEach((l, i) => {
    const p = lockToPoi(id, l, i);
    if (p) out.push(p);
  });
  for (const [category, list] of [
    ["stationary", map.stationaryWeapons],
    ["btr", map.btrStops],
    ["switch", map.switches],
  ] as const) {
    (list ?? []).forEach((n, i) => {
      const p = namedToPoi(id, category, n, i);
      if (p) out.push(p);
    });
  }
  markInnerSnipers(out);
  return out;
}

// Index all maps' POIs by CANONICAL mapId — convenient for App to slice the
// current map.
//
// Indexing by the raw id was a silent bug: App selects by canonical id, so
// anything stored under a variant id (Night Factory, Ground Zero 21+, Ground
// Zero Tutorial) was unreachable and those maps simply had no POIs.
//
// Variants are NOT merged in. Upstream reports them as the same physical map
// with a fresh id on every object — Factory and Night Factory each have 9
// extracts and 167 loot containers with zero ids in common — so concatenating
// would draw every extract and container twice. The canonical map's own copy
// wins; a variant only fills the slot when the canonical map is absent.
export function poisByMap(maps: MapPoiData[]): Record<string, Poi[]> {
  const byMap: Record<string, Poi[]> = {};
  for (const m of maps) {
    const canonical = canonicalMapId(m.id);
    if (byMap[canonical] && m.id !== canonical) continue;
    byMap[canonical] = mapDataToPois(m);
  }
  return byMap;
}

// Distinct loot buckets present in a POI list (for the loot type sub-filter UI).
export function lootBucketsOf(pois: Poi[]): string[] {
  const set = new Set<string>();
  for (const p of pois) if (p.category === "loot" && p.subtype) set.add(p.subtype);
  return Array.from(set).sort();
}
