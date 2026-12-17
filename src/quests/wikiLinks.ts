// Task id -> its Escape from Tarkov Wiki page (data/snapshot/wiki-links.json,
// written by scripts/fetch-snapshot.mjs). Loaded when the quest panel first
// needs it.
import { useEffect, useState } from 'react';
import { snapshotFile, snapshotLoader } from '../api/snapshotFiles';

const WIKI = 'https://escapefromtarkov.fandom.com/wiki/';
const load = snapshotLoader(() => snapshotFile<Record<string, string>>('wiki-links').catch((): Record<string, string> => ({})));

/** id -> full wiki URL, for every quest that has a page ({} until loaded). */
export function useWikiLinks(): Record<string, string> {
  const [links, setLinks] = useState<Record<string, string>>({});
  useEffect(() => {
    let alive = true;
    void load().then((pages) => {
      if (!alive) return;
      setLinks(Object.fromEntries(Object.entries(pages).map(([id, page]) => [id, WIKI + page])));
    });
    return () => {
      alive = false;
    };
  }, []);
  return links;
}
