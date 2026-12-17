// Item names in the app's language, for the loot route's stops: the planner's
// names (data/snapshot/progression-<lang>.json), which cover every item that
// spawns loose. Loaded lazily, once per language.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { snapshotFile, snapshotLoader } from '../api/snapshotFiles';

type NamesFile = { items?: Record<string, [string, string?]> };
const loaders = new Map<string, () => Promise<Record<string, string>>>();

/** Short names by item id ("GPU", "Bolts"…), in `lang` (English when missing). */
export function loadItemNames(lang: string): Promise<Record<string, string>> {
  let load = loaders.get(lang);
  if (!load) {
    load = snapshotLoader(() =>
      snapshotFile<NamesFile>(`progression-${lang}`)
        .catch(() => snapshotFile<NamesFile>('progression-en'))
        .then((f) => Object.fromEntries(Object.entries(f.items ?? {}).map(([id, v]) => [id, Array.isArray(v) ? v[1] || v[0] : String(v)])))
        .catch((): Record<string, string> => ({})),
    );
    loaders.set(lang, load);
  }
  return load();
}

/** The names, once loaded (empty until then); only loads when `enabled`. */
export function useItemNames(enabled: boolean): Record<string, string> {
  const { i18n } = useTranslation();
  const lang = i18n.language.slice(0, 2);
  const [names, setNames] = useState<{ lang: string; names: Record<string, string> } | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    void loadItemNames(lang).then((n) => {
      if (alive) setNames({ lang, names: n });
    });
    return () => {
      alive = false;
    };
  }, [enabled, lang]);
  return names?.lang === lang ? names.names : {};
}
