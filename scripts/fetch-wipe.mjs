// Keeps data/snapshot/wipe.json true: when the next wipe (a new season) starts,
// read by the app's countdown (src/wipe/). Run every two hours by
// .github/workflows/wipe-date.yml; an app already open shows a new date with no
// update, and nobody has to touch anything when Battlestate moves it.
//
// Sources, joined by scripts/lib/wipe-source.mjs (the surest statement wins):
//   data/wipe.json   written by hand: what was only said on X, with its link
//   the wiki         the season pages of escapefromtarkov.fandom.com
//   Steam            Battlestate's own posts (public news feed, no key)
//
// The file is written only when something in it changed, so the job commits
// only then. A site that does not answer is left out of this run and the last
// known dates of the committed file stand in for it.
//
//   node scripts/fetch-wipe.mjs

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mergeSeasons, readDates, readSteam, wikiLead, wikiSeasons } from './lib/wipe-source.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MANUAL = resolve(ROOT, 'data', 'wipe.json');
const OUT = resolve(ROOT, 'data', 'snapshot', 'wipe.json');
const WIKI = 'https://escapefromtarkov.fandom.com';
const STEAM_APP = 3932890;
const HEADERS = { 'User-Agent': 'tarkov-moa-wipe-date/1.0', Accept: 'application/json' };

async function getJson(url) {
  const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function wikiText(page) {
  const q = new URLSearchParams({ action: 'parse', page, prop: 'wikitext', format: 'json', formatversion: '2' });
  const doc = await getJson(`${WIKI}/api.php?${q}`);
  const text = doc?.parse?.wikitext;
  if (typeof text !== 'string') throw new Error(`no text for ${page}`);
  return text;
}

async function fromWiki() {
  const out = [];
  for (const s of wikiSeasons(await wikiText('Seasons'))) {
    const d = readDates(wikiLead(await wikiText(s.page)));
    const url = `${WIKI}/wiki/${encodeURI(s.page.replace(/ /g, '_'))}`;
    out.push({ season: s.season, name: s.name, ...d, source: { label: 'Escape from Tarkov Wiki', url, date: null } });
  }
  return out;
}

async function fromSteam(names) {
  const doc = await getJson(`https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=${STEAM_APP}&count=100&maxlength=0&format=json`);
  const posts = doc?.appnews?.newsitems;
  if (!Array.isArray(posts)) throw new Error('unexpected shape');
  return names.flatMap(({ season, name }) => {
    const hit = readSteam(posts, name);
    if (!hit) return [];
    const { gid, date, ...d } = hit;
    const url = `https://store.steampowered.com/news/app/${STEAM_APP}/view/${gid}`;
    return [{ season, name, ...d, source: { label: 'Battlestate Games (Steam)', url, date } }];
  });
}

async function readJson(path) {
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch {
    return null;
  }
}

/** A source that fails is skipped, loudly: the others still count. */
async function tryOr(label, run) {
  try {
    return await run();
  } catch (err) {
    console.log(`::warning::${label} did not answer (${err.message}) — using the other sources`);
    return [];
  }
}

async function main() {
  const manual = (await readJson(MANUAL))?.seasons ?? [];
  const committed = (await readJson(OUT))?.seasons ?? [];
  const wiki = await tryOr('the wiki', fromWiki);
  // Names the hand-written file does not know yet come from the wiki.
  const names = new Map([...manual, ...wiki].filter((s) => s.name).map((s) => [s.season, { season: s.season, name: s.name }]));
  const steam = await tryOr('Steam', () => fromSteam([...names.values()]));
  // What the last run learned stays when a site is down (never its estimates).
  const known = committed.filter((s) => s.startIs !== 'estimate' && s.start);
  const down = wiki.length === 0 || steam.length === 0;
  const seasons = mergeSeasons({ manual: down ? [...known, ...manual] : manual, wiki, steam });
  if (seasons.length === 0) throw new Error('no seasons at all');

  if (JSON.stringify(committed) === JSON.stringify(seasons)) {
    console.log('wipe.json: nothing new');
    return;
  }
  await mkdir(dirname(OUT), { recursive: true });
  await writeFile(OUT, `${JSON.stringify({ generatedAt: new Date().toISOString(), seasons }, null, 2)}\n`, 'utf8');
  const next = seasons.find((s) => s.startIs !== 'done');
  console.log(`wipe.json: ${seasons.length} seasons, next ${next ? `${next.name ?? `season ${next.season}`} ${next.startIs} ${next.start}` : 'unknown'}`);
}

main().catch((err) => {
  console.error(`::error::${err.stack ?? err.message}`);
  process.exit(1);
});
