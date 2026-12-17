// The reader behind data/snapshot/wipe.json (scripts/lib/wipe-source.mjs): the
// wordings are the ones the wiki and Battlestate really used for the seasons.
import { describe, expect, it } from 'vitest';
// @ts-expect-error a plain script module, without types
import { estimateNext, mergeSeasons, readDates, readSteam, wikiLead, wikiSeasons } from '../../scripts/lib/wipe-source.mjs';

const at = (s: string) => new Date(`${s}T12:00:00Z`);
const unix = (s: string) => Date.parse(s) / 1000;

describe('the dates people write', () => {
  it.each([
    ['The season started on August 3, 2026 and ended on December 7, 2026.', '2026-08-03', 'done', '2026-12-07', 'done'],
    ['The season started on August 3, 2026 and ends on December 7, 2026. In this season, Black Division roam.', '2026-08-03', 'done', '2026-12-07', 'date'],
    ['The start of The season has not yet been announced. This season will revolve around the UN mission.', null, null, null, null],
    ['The season will start on December 24, 2026.', '2026-12-24', 'date', null, null],
    ['The season starts on 24th of December 2026 and will run until March 31, 2027.', '2026-12-24', 'date', '2027-03-31', 'date'],
    ['The season is planned to start around December 24, 2026.', '2026-12-24', 'about', null, null],
    ['The season begins in late December 2026.', null, null, null, null],
    ['The season will start on December 24, 2026 at 10:00 MSK.', '2026-12-24T07:00:00Z', 'date', null, null],
    ['The season will begin on Dec 24th, 2026, 7:00 AM GMT.', '2026-12-24T07:00:00Z', 'date', null, null],
    ['The season will begin on February 31, 2027.', null, null, null, null],
  ])('%s', (text, start, startIs, end, endIs) => {
    expect(readDates(text)).toEqual({ start, startIs, end, endIs });
  });

  it('a post with no year means the next such day', () => {
    expect(readDates('UNTAR Control starts on December 24!', at('2026-12-20')).start).toBe('2026-12-24');
    expect(readDates('The season starts on January 9.', at('2026-12-20')).start).toBe('2027-01-09');
    // A date read back from a post of the day before stays in its year.
    expect(readDates('The season started on December 24.', at('2026-12-25')).start).toBe('2026-12-24');
  });
});

describe('the wiki', () => {
  it('takes the lead of a season page, without the markup', () => {
    const page = `[[File:Season 1 KORD BREACH Banner.jpg|right|thumb|Season 1 banner]]
'''{{PAGENAME}}''' started on August 3, 2026<ref>Patch notes, January 1, 2020</ref> and ended on December 7, 2026. In this season, [[Black Division]] operatives roam on [[Ground Zero|Ground Zero (Level 21+)]].

==Seasonal Modifiers==
The event ended on May 1, 2026.`;
    expect(wikiLead(page)).toBe('The season started on August 3, 2026 and ended on December 7, 2026. In this season, Black Division operatives roam on Ground Zero (Level 21+).');
    expect(readDates(wikiLead(page))).toEqual({ start: '2026-08-03', startIs: 'done', end: '2026-12-07', endIs: 'done' });
  });

  it('lists the season pages, a future one included', () => {
    expect(wikiSeasons("'''{{PAGENAME}}''' may refer to:\n* [[Season 2: UNTAR Control]]\n* [[Season 1: KORD BREACH|Season one]]\n* [[Season 3: Something New]]\n{{disambig}}")).toEqual([
      { season: 1, name: 'KORD BREACH', page: 'Season 1: KORD BREACH' },
      { season: 2, name: 'UNTAR Control', page: 'Season 2: UNTAR Control' },
      { season: 3, name: 'Something New', page: 'Season 3: Something New' },
    ]);
  });
});

describe('the Steam posts', () => {
  const post = (title: string, contents: string, when: string, feedname = 'steam_community_announcements') => ({ gid: '1', title, contents, date: unix(when), feedname });

  it('a patch post that launches the season is its start', () => {
    const posts = [
      post('Patch 1.1.0.0', '[h3]Seasons system and Season One[/h3][p]With the release of Patch 1.1.0.0, the Seasons system has been introduced to Escape from Tarkov, along with the launch of the first season, [b]KORD BREACH[/b].[/p]', '2026-08-03T22:33:00Z'),
    ];
    expect(readSteam(posts, 'Kord Breach')).toMatchObject({ start: '2026-08-03', startIs: 'done', date: '2026-08-03' });
    expect(readSteam(posts, 'UNTAR Control')).toBeNull();
  });

  it('an announcement gives the day; a drops campaign and other sites do not', () => {
    expect(readSteam([post('UNTAR Control is coming', 'The UNTAR Control season starts on December 24 at 07:00 GMT.', '2026-12-22T10:00:00Z')], 'UNTAR Control')).toMatchObject({
      start: '2026-12-24T07:00:00Z',
      startIs: 'date',
    });
    expect(readSteam([post('Twitch Drops', 'Twitch Drops for UNTAR Control: the campaign starts on December 30 and ends on January 10.', '2026-12-22T10:00:00Z')], 'UNTAR Control')).toBeNull();
    expect(readSteam([post('Rumour', 'UNTAR Control starts on December 20.', '2026-12-10T10:00:00Z', 'PlayGround.ru')], 'UNTAR Control')).toBeNull();
    // Named in a patch of before the season, as something to come: not a launch.
    expect(readSteam([post('Patch 1.3.6.0', 'Preparations for UNTAR Control were made.', '2026-12-10T10:00:00Z')], 'UNTAR Control')).toBeNull();
  });
});

describe('one list out of every source', () => {
  const s1 = { season: 1, name: 'Kord Breach', start: '2026-08-03', startIs: 'done', end: '2026-12-07', endIs: 'done', source: { label: 'wiki' } };
  const about = { season: 2, name: 'UNTAR Control', start: '2026-12-24', startIs: 'about', end: null, endIs: null, source: { label: 'X' } };
  const now = at('2026-12-17');

  it('the rough date stands until somebody surer speaks', () => {
    const silent = { season: 2, name: 'UNTAR CONTROL', start: null, startIs: null, end: null, endIs: null, source: { label: 'wiki' } };
    const out = mergeSeasons({ manual: [s1, about], wiki: [silent], now });
    expect(out).toHaveLength(2);
    expect(out[1]).toMatchObject({ name: 'UNTAR Control', start: '2026-12-24', startIs: 'about', source: { label: 'X' } });

    const given = { ...silent, start: '2026-12-26', startIs: 'date' };
    expect(mergeSeasons({ manual: [s1, about], wiki: [given], now })[1]).toMatchObject({ start: '2026-12-26', startIs: 'date', source: { label: 'wiki' } });
  });

  it('keeps the hour when another source only has the day, and a pinned date always', () => {
    const hour = { ...about, start: '2026-12-24T07:00:00Z', startIs: 'date' };
    const day = { ...about, start: '2026-12-24', startIs: 'date', source: { label: 'wiki' } };
    expect(mergeSeasons({ manual: [s1, hour], wiki: [day], now })[1].start).toBe('2026-12-24T07:00:00Z');
    const pinned = { ...about, start: '2026-12-28', pinned: true };
    const out = mergeSeasons({ manual: [s1, pinned], wiki: [day], now })[1];
    expect(out).toMatchObject({ start: '2026-12-28', startIs: 'about' });
    expect(out).not.toHaveProperty('pinned');
  });

  it('once the season runs, the next one is an estimate from the past ones', () => {
    const running = { ...about, startIs: 'done' };
    const out = mergeSeasons({ manual: [s1, running], now: at('2026-12-25') });
    expect(out).toHaveLength(3);
    // 143 days from season 1 to season 2, so 143 more.
    expect(out[2]).toEqual({ season: 3, name: null, start: '2027-05-16', startIs: 'estimate', end: null, endIs: null, source: null });
    // An announced end moves it: the end plus the break of last time (17 days).
    expect(estimateNext([s1, { ...running, end: '2027-03-31', endIs: 'date' }]).start).toBe('2027-04-17');
  });

  it('an announced day that is gone counts as started; a rough one waits for a word', () => {
    expect(mergeSeasons({ manual: [s1, { ...about, startIs: 'date' }], now: at('2026-12-27') })[1].startIs).toBe('done');
    expect(mergeSeasons({ manual: [s1, about], now: at('2026-12-27') })[1].startIs).toBe('about');
    // "Started on" a day to come was written early.
    expect(mergeSeasons({ manual: [s1, { ...about, startIs: 'done' }], now })[1].startIs).toBe('date');
  });
});
