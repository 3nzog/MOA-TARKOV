// The search index, put together from what the app already has plus the two
// files only the search needs (cartridges and the English names), read when it
// opens. The items (five thousand and some) are indexed once per version of
// their data, not at every opening.
import { useEffect, useMemo, useState } from 'react';
import { snapshotFile } from '../api/snapshotFiles';
import type { AmmoData } from '../ballistics/data';
import { loadAmmoData } from '../ballistics/data';
import type { ProgressionData } from '../progression/types';
import { itemEntries, type EnglishNames } from './entries';
import { buildIndex, type Indexed, type PaletteEntry } from './paletteIndex';

interface Extras {
  ammo: AmmoData | null;
  english: EnglishNames | null;
}

async function loadEnglish(): Promise<EnglishNames> {
  const [names, texts] = await Promise.all([
    snapshotFile<{ items: Record<string, string[]> }>('progression-en'),
    snapshotFile<{ tasks: Record<string, string> }>('locale-en'),
  ]);
  const quests: Record<string, string> = {};
  for (const [key, name] of Object.entries(texts.tasks)) {
    if (key.endsWith(' name')) quests[key.slice(0, -5)] = name;
  }
  return { items: names.items, quests };
}

/** The cartridges' numbers and the English names; what fails to load is left out. */
export function usePaletteExtras(): Extras & { ready: boolean } {
  const [extras, setExtras] = useState<Extras | null>(null);
  useEffect(() => {
    let alive = true;
    void Promise.all([loadAmmoData().catch(() => null), loadEnglish().catch(() => null)]).then(([ammo, english]) => {
      if (alive) setExtras({ ammo, english });
    });
    return () => {
      alive = false;
    };
  }, []);
  return { ammo: extras?.ammo ?? null, english: extras?.english ?? null, ready: extras !== null };
}

// The last items index: opening the search again soon takes it as it is. A few
// megabytes: it goes when the search has been closed for a while.
const KEEP_MS = 120_000;
let itemsMemo: { data: ProgressionData; ammo: AmmoData | null; index: Indexed[] } | null = null;
let forget: number | undefined;

function itemsIndex(data: ProgressionData, ammo: AmmoData | null, english: EnglishNames | null): Indexed[] {
  if (itemsMemo?.data !== data || itemsMemo.ammo !== ammo) itemsMemo = { data, ammo, index: buildIndex(itemEntries(data, ammo, english)) };
  return itemsMemo.index;
}

/** Everything else (`rest`) first, then the items once they are here. */
export function usePaletteIndex(rest: PaletteEntry[], data: ProgressionData | null, extras: Extras & { ready: boolean }): { index: Indexed[]; items: boolean } {
  const { ammo, english, ready } = extras;
  const others = useMemo(() => buildIndex(rest), [rest]);
  const [items, setItems] = useState<Indexed[] | null>(() => (itemsMemo?.data === data && data ? itemsMemo.index : null));
  useEffect(() => {
    window.clearTimeout(forget);
    return () => {
      forget = window.setTimeout(() => {
        itemsMemo = null;
      }, KEEP_MS);
    };
  }, []);
  useEffect(() => {
    if (!data || !ready) return;
    // After the box is on screen: some tens of milliseconds the first time.
    const id = window.setTimeout(() => setItems(itemsIndex(data, ammo, english)), 0);
    return () => window.clearTimeout(id);
  }, [data, ammo, english, ready]);
  return useMemo(() => ({ index: items ? [...others, ...items] : others, items: items !== null }), [others, items]);
}
