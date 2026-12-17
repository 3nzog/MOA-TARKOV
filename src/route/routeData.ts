// What the route needs beyond the map's POIs, loaded once and only when the
// route is turned on: where the loot is, item prices, and the map's place
// names. All from data/snapshot, so it works offline.
import { snapshotFile, snapshotLoader } from '../api/snapshotFiles';
import type { ItemNeed } from '../progression/needs';
import { loadLootSnapshot, type LootSnapshot } from './lootData';
import type { ItemPrice, PlaceLabel } from './targets';

export interface RouteData {
  loot: LootSnapshot | null;
  prices: Record<string, ItemPrice>;
  /** Place names by map id. */
  labels: Record<string, PlaceLabel[]>;
}

export const loadRouteData = snapshotLoader(async (): Promise<RouteData> => {
  const [loot, prices, labels] = await Promise.all([
    loadLootSnapshot().catch(() => null),
    snapshotFile<{ items?: Record<string, ItemPrice> }>('prices')
      .then((p) => p.items ?? {})
      .catch(() => ({})),
    snapshotFile<Record<string, PlaceLabel[]>>('map-labels').catch(() => ({})),
  ]);
  return { loot, prices, labels };
});

/**
 * The item ids the hideout still needs: hideout needs (not money) not yet
 * collected, any of an "any of these" group counting.
 */
export function hideoutNeedIds(needs: ItemNeed[], collected: Record<string, number>): Set<string> {
  const out = new Set<string>();
  for (const n of needs) {
    if (n.currency || !n.sources.some((s) => s.kind === 'hideout')) continue;
    if ((collected[n.key] ?? 0) >= n.count) continue;
    if (n.itemId) out.add(n.itemId);
    for (const id of n.alternatives) out.add(id);
  }
  return out;
}
