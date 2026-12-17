// The pure part of scripts/fetch-wipe.mjs: reads the dates of Tarkov's seasons
// from what people write, and joins the sources into one list. Tested in
// src/wipe/wipeSource.test.ts.
//
// Since 1.0 a "wipe" is the start of a season: the seasonal character starts
// from zero, the normal PvP and the PvE ones are kept.
//
// A season, as written to data/snapshot/wipe.json:
//   { season: 2, name: "UNTAR Control",
//     start: "2026-12-24" | "2026-12-24T07:00:00Z", startIs: ...,
//     end: same | null, endIs: ...,
//     source: { label, url, date } }
// startIs / endIs, from sure to unsure:
//   "done"      it happened
//   "date"      Battlestate gave the day (or the hour)
//   "about"     Battlestate gave a rough date ("around 24th of December")
//   "estimate"  nobody said: worked out from the past seasons

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const MONTH = `(?:${MONTHS.map((m) => (m.length > 3 ? `${m.slice(0, 3)}(?:${m.slice(3)}|\\.)?` : m)).join('|')}|sept\\.?)`;
const DAY = '(\\d{1,2})(?:st|nd|rd|th)?';
// "August 3, 2026" / "24th of December" (the year may be missing in a post).
const DATE = `(?:(${MONTH})\\s+${DAY}(?:,?\\s+(20\\d{2}))?|${DAY}\\s+(?:of\\s+)?(${MONTH})(?:,?\\s+(20\\d{2}))?)`;
const TIME = '(?:\\s*,?\\s*(?:at\\s+)?(\\d{1,2})(?::(\\d{2}))?\\s*(AM|PM)?\\s*(UTC|GMT|MSK|BST|CET|CEST|EST|EDT|PST|PDT)\\b)?';
// Hours ahead of UTC, for the zones Battlestate and the wiki write in.
const ZONES = { UTC: 0, GMT: 0, MSK: 3, BST: 1, CET: 1, CEST: 2, EST: -5, EDT: -4, PST: -8, PDT: -7 };
const DAY_MS = 86_400_000;

const pad = (n) => String(n).padStart(2, '0');

function monthOf(word) {
  const w = word.toLowerCase().replace('.', '').slice(0, 3);
  return MONTHS.findIndex((m) => m.startsWith(w));
}

/**
 * The groups of DATE + TIME as "2026-12-24" or "2026-12-24T07:00:00Z". With no
 * year written, the first such day on or after `near` less a month is meant.
 */
function toIso(g, near) {
  const [m1, d1, y1, d2, m2, y2, hh, mm, ampm, zone] = g;
  const month = monthOf(m1 ?? m2);
  const day = Number(d1 ?? d2);
  if (month < 0 || day < 1 || day > 31) return null;
  let year = Number(y1 ?? y2);
  if (!year) {
    if (!near) return null;
    year = near.getUTCFullYear();
    if (Date.UTC(year, month, day) < near.getTime() - 31 * DAY_MS) year += 1;
  }
  const check = new Date(Date.UTC(year, month, day));
  if (check.getUTCMonth() !== month) return null; // "February 31"
  if (hh === undefined || !zone) return `${year}-${pad(month + 1)}-${pad(day)}`;
  let hour = Number(hh);
  if (ampm) hour = (hour % 12) + (ampm.toUpperCase() === 'PM' ? 12 : 0);
  if (hour > 23) return `${year}-${pad(month + 1)}-${pad(day)}`;
  const at = Date.UTC(year, month, day, hour - ZONES[zone.toUpperCase()], Number(mm ?? 0));
  return new Date(at).toISOString().replace('.000Z', 'Z');
}

/** "started ... <date>" in `text`: the first date after the verb, in its sentence. */
function dateAfter(text, verb, near) {
  const re = new RegExp(`\\b(${verb})\\b((?:(?!\\b(?:20\\d{2})\\b)[^.!?;]){0,60}?)${DATE}${TIME}`, 'i');
  const m = re.exec(text);
  if (!m) return null;
  const iso = toIso(m.slice(3), near);
  if (!iso) return null;
  const rough = /\b(around|about|approximately|approx|circa|roughly|early|mid|late|tentative(?:ly)?)\b/i.test(m[2]) || /\b(planned|expected|estimated)\b/i.test(m[1]);
  return { at: iso, rough };
}

const STARTED = 'started|began|launched|went live|begun';
const WILL_START = 'will (?:start|begin|launch|be released|go live)|starts|begins|launches|starting|(?:is )?(?:scheduled|set|planned|expected|estimated) (?:to (?:start|begin|launch)|for)';
const ENDED = 'ended|concluded|finished';
const WILL_END = 'will (?:end|conclude|finish|last until|run until)|ends|concludes|(?:lasts|runs|run|last) until|(?:is )?(?:scheduled|set|planned|expected) to (?:end|conclude|last until|run until)';

/** What a text says of a season's start and end. Null where it says nothing. */
export function readDates(text, near = null) {
  const out = { start: null, startIs: null, end: null, endIs: null };
  const started = dateAfter(text, STARTED, near);
  const will = started ? null : dateAfter(text, WILL_START, near);
  if (started) Object.assign(out, { start: started.at, startIs: 'done' });
  else if (will) Object.assign(out, { start: will.at, startIs: will.rough ? 'about' : 'date' });
  const ended = dateAfter(text, ENDED, near);
  const ends = ended ? null : dateAfter(text, WILL_END, near);
  if (ended) Object.assign(out, { end: ended.at, endIs: 'done' });
  else if (ends) Object.assign(out, { end: ends.at, endIs: ends.rough ? 'about' : 'date' });
  return out;
}

/** A wiki page's text before its first heading, with the markup taken out. */
export function wikiLead(wikitext) {
  return String(wikitext ?? '')
    .split(/\n==/)[0]
    .replace(/<ref[^>]*\/>|<ref[^>]*>[\s\S]*?<\/ref>|<!--[\s\S]*?-->/gi, ' ')
    .replace(/\[\[(?:File|Image):[^\]]*\]\]/gi, ' ')
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1')
    .replace(/\{\{PAGENAME\}\}/gi, 'The season')
    .replace(/\{\{[^{}]*\}\}/g, ' ')
    .replace(/<[^>]+>|'{2,}/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The season pages the wiki's "Seasons" page points to. */
export function wikiSeasons(wikitext) {
  const out = new Map();
  for (const m of String(wikitext ?? '').matchAll(/\[\[\s*(Season\s+(\d+)\s*:\s*([^\]|#]+?))\s*(?:[|#][^\]]*)?\]\]/gi)) {
    out.set(Number(m[2]), { season: Number(m[2]), name: m[3].trim(), page: m[1].trim() });
  }
  return [...out.values()].sort((a, b) => a.season - b.season);
}

// Posts that name the season but date something else (a drops campaign, a sale).
const OTHER_DATES = /\b(twitch|drops?|campaign|discounts?|sale|bundle|stream(?:er)?s?|giveaway|survey|promo|battle ?pass|double|bonus)\b/i;

const plain = (s) => String(s ?? '').replace(/\[\/?[^\]]+\]|<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * What Battlestate's own Steam posts say of one season: a "Patch ..." post that
 * launches it means it started when the post went up; otherwise a sentence
 * that names the season and gives a date.
 */
export function readSteam(posts, name) {
  if (!name) return null;
  const n = escape(name);
  const launch = new RegExp(`\\b(?:launch|start|beginning|release) of [^.!?]{0,80}${n}|${n}[^.!?]{0,60}\\b(?:has (?:started|begun|launched)|is (?:now )?live)\\b`, 'i');
  const official = (Array.isArray(posts) ? posts : [])
    .filter((p) => p?.feedname === 'steam_community_announcements' && Number.isFinite(p?.date))
    .sort((a, b) => a.date - b.date);
  for (const p of official) {
    const body = plain(p.contents);
    const at = new Date(p.date * 1000);
    if (/^patch\b/i.test(String(p.title).trim()) && launch.test(body)) {
      return { start: isoDay(at), startIs: 'done', end: null, endIs: null, gid: p.gid, date: isoDay(at) };
    }
  }
  for (const p of official.reverse()) {
    const at = new Date(p.date * 1000);
    for (const s of plain(`${p.title}. ${p.contents}`).split(/(?<=[.!?])\s+/)) {
      if (!new RegExp(n, 'i').test(s) || OTHER_DATES.test(s)) continue;
      const d = readDates(s, at);
      if (d.start || d.end) return { ...d, gid: p.gid, date: isoDay(at) };
    }
  }
  return null;
}

const RANK = { done: 3, date: 2, about: 1, estimate: 0 };
const dayOf = (iso) => Date.parse(iso.length === 10 ? `${iso}T00:00:00Z` : iso);
const isoDay = (ms) => new Date(ms).toISOString().slice(0, 10);

/** The surer of two statements; `b` wins a tie, and an hour beats a bare day. */
function surer(a, b, key) {
  const is = `${key}Is`;
  if (!b?.[key]) return a;
  if (!a?.[key]) return b;
  if (RANK[b[is]] !== RANK[a[is]]) return RANK[b[is]] > RANK[a[is]] ? b : a;
  // The same day, one of them with the hour: keep the hour.
  if (a[key].length > 10 && b[key].length === 10 && a[key].slice(0, 10) === b[key]) return a;
  return b;
}

/**
 * One list out of every source. `manual` is data/wipe.json (written by hand),
 * `wiki` and `steam` what the two sites say, each `[{ season, name, start,
 * startIs, end, endIs, source }]`. The season after the last known one gets an
 * estimate once the last known one is running.
 */
export function mergeSeasons({ manual = [], wiki = [], steam = [], now = new Date() }) {
  const byNumber = new Map();
  for (const list of [manual, wiki, steam]) {
    for (const s of list) {
      const have = byNumber.get(s.season) ?? { season: s.season, name: null, start: null, startIs: null, end: null, endIs: null, source: null };
      const start = have.pinned ? have : s.pinned && s.start ? s : surer(have, s, 'start');
      const end = have.pinned && have.end ? have : s.pinned && s.end ? s : surer(have, s, 'end');
      byNumber.set(s.season, {
        season: s.season,
        name: have.name ?? s.name ?? null,
        start: start.start ?? null,
        startIs: start.startIs ?? null,
        end: end.end ?? null,
        endIs: end.endIs ?? null,
        source: start.source ?? have.source ?? null,
        ...(have.pinned || s.pinned ? { pinned: true } : {}),
      });
    }
  }
  const seasons = [...byNumber.values()].sort((a, b) => a.season - b.season);
  const today = now.getTime();
  for (const s of seasons) {
    // An announced day that is two days gone: it started, nobody wrote it down.
    if (s.startIs === 'date' && dayOf(s.start) < today - 2 * DAY_MS) s.startIs = 'done';
    // "Started on" a day that is still to come: an announcement written early.
    if (s.startIs === 'done' && dayOf(s.start) > today + DAY_MS) s.startIs = 'date';
    if (s.endIs === 'date' && dayOf(s.end) < today - DAY_MS) s.endIs = 'done';
    delete s.pinned;
  }
  const last = seasons.at(-1);
  if (last?.startIs === 'done') seasons.push(estimateNext(seasons));
  return seasons;
}

/** The season after the last one, from how the past ones went. */
export function estimateNext(seasons) {
  const known = seasons.filter((s) => s.startIs === 'done' && s.start);
  const last = known.at(-1);
  const mean = (list, fallback) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : fallback);
  const cycles = [];
  const breaks = [];
  for (let i = 1; i < known.length; i++) {
    cycles.push(dayOf(known[i].start) - dayOf(known[i - 1].start));
    if (known[i - 1].end) breaks.push(dayOf(known[i].start) - dayOf(known[i - 1].end));
  }
  // Season 1 (Kord Breach) to season 2: 143 days, with 17 between them.
  const at = last.end ? dayOf(last.end) + mean(breaks, 17 * DAY_MS) : dayOf(last.start) + mean(cycles, 143 * DAY_MS);
  return { season: last.season + 1, name: null, start: isoDay(at), startIs: 'estimate', end: null, endIs: null, source: null };
}
