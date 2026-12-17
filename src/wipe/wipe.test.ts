import { beforeEach, describe, expect, it, vi } from 'vitest';
import bundled from '../../data/snapshot/wipe.json';
import { daysBetween, fetchWipeDoc, localWipeDoc, momentOf, msToNextChange, parseWipeDoc, wipeNews, wipeView, type Season, type WipeDoc, type WipeTold } from './wipe';

const appFetch = vi.hoisted(() => vi.fn<(url: string) => Promise<unknown>>());
vi.mock('../api/http', () => ({ appFetch: (url: string) => appFetch(url) }));

const season = (n: number, over: Partial<Season> = {}): Season => ({ season: n, name: null, start: null, startIs: null, end: null, endIs: null, source: null, ...over });
const kord = season(1, { name: 'Kord Breach', start: '2026-08-03', startIs: 'done', end: '2026-12-07', endIs: 'done' });
const untar = season(2, { name: 'UNTAR Control', start: '2026-12-24', startIs: 'about' });
const doc = (...seasons: Season[]): WipeDoc => ({ generatedAt: '2026-12-17T14:00:00.000Z', seasons });
const day = (y: number, m: number, d: number, h = 12, min = 0) => new Date(y, m - 1, d, h, min);

describe('the days left', () => {
  it('counts calendar days, whatever the hour is now', () => {
    expect(wipeView(doc(kord, untar), day(2026, 12, 17, 0, 5))).toMatchObject({ season: 2, name: 'UNTAR Control', days: 7, certainty: 'about', due: false, hours: null });
    expect(wipeView(doc(kord, untar), day(2026, 12, 17, 23, 55))?.days).toBe(7);
    expect(wipeView(doc(kord, untar), day(2026, 12, 23, 23, 59))?.days).toBe(1);
  });

  it('says what ended and how much of the wait is over', () => {
    const v = wipeView(doc(kord, untar), day(2026, 12, 15, 12))!;
    expect(v.last).toMatchObject({ name: 'Kord Breach' });
    expect(v.current).toBeNull();
    expect(v.progress).toBeCloseTo(0.5, 2);
  });

  it('a rough day that came is "any moment"; a confirmed one is "today" until it is gone', () => {
    expect(wipeView(doc(kord, untar), day(2026, 12, 24))).toMatchObject({ days: 0, due: true });
    expect(wipeView(doc(kord, untar), day(2026, 12, 26))).toMatchObject({ days: -2, due: true });
    const sure = { ...untar, startIs: 'date' as const };
    expect(wipeView(doc(kord, sure), day(2026, 12, 24))).toMatchObject({ days: 0, due: false });
    expect(wipeView(doc(kord, sure), day(2026, 12, 25))).toMatchObject({ due: true });
  });

  it('with the hour known, the last two days count in hours, in local time', () => {
    const at = '2026-12-24T07:00:00Z';
    const timed = { ...untar, start: at, startIs: 'date' as const };
    const before = (ms: number) => wipeView(doc(kord, timed), new Date(Date.parse(at) - ms));
    const H = 3_600_000;
    expect(before(72 * H)?.hours).toBeNull();
    expect(before(47.5 * H)).toMatchObject({ hours: 48, hasTime: true, due: false });
    expect(before(0.2 * H)?.hours).toBe(1);
    expect(before(-H)).toMatchObject({ hours: null, due: true });
  });

  it('while a season runs it counts to the next one, and tells the day of this one', () => {
    const running = { ...untar, startIs: 'done' as const };
    const next = season(3, { start: '2027-05-16', startIs: 'estimate' });
    const v = wipeView(doc(kord, running, next), day(2026, 12, 25))!;
    expect(v).toMatchObject({ season: 3, certainty: 'estimate', days: 142, last: null });
    expect(v.current).toMatchObject({ season: 2, day: 2 });
    // The end of this one is known but still to come: it still runs.
    const ending = { ...running, end: '2027-03-31', endIs: 'date' as const };
    expect(wipeView(doc(kord, ending, next), day(2027, 1, 10))?.current?.day).toBe(18);
  });

  it('a season the file calls started is running, even where that day has not come yet', () => {
    const running = { ...untar, startIs: 'done' as const };
    const next = season(3, { start: '2027-05-16', startIs: 'estimate' });
    expect(wipeView(doc(kord, running, next), day(2026, 12, 23, 22))).toMatchObject({ season: 3, current: { season: 2, day: 1 } });
  });

  it('nothing to say: no next season in the file, or no file', () => {
    expect(wipeView(doc(kord), day(2026, 12, 17))).toBeNull();
    expect(wipeView(null, day(2026, 12, 17))).toBeNull();
  });

  it('a clock change does not eat a day', () => {
    expect(daysBetween(day(2027, 3, 13, 23), day(2027, 3, 15, 1))).toBe(2);
    expect(daysBetween(day(2026, 10, 31, 1), day(2026, 11, 2, 0))).toBe(2);
  });

  it('wakes up at midnight, or at the next hour of the last two days', () => {
    const now = day(2026, 12, 17, 22, 0);
    expect(msToNextChange(wipeView(doc(kord, untar), now), now)).toBe(2 * 3_600_000 + 500);
    const at = day(2026, 12, 18, 12, 30);
    const timed = { ...untar, start: at.toISOString().replace('.000Z', 'Z'), startIs: 'date' as const };
    expect(msToNextChange(wipeView(doc(kord, timed), now), now)).toBe(30 * 60_000 + 500);
  });
});

describe('the file', () => {
  it('the one in the app is good, and knows of a next wipe', () => {
    const d = parseWipeDoc(bundled)!;
    expect(d.seasons.length).toBeGreaterThanOrEqual(2);
    expect(wipeView(d, new Date())).not.toBeNull();
  });

  it('leaves out what is malformed', () => {
    expect(parseWipeDoc(null)).toBeNull();
    expect(parseWipeDoc({ seasons: [] })).toBeNull();
    const d = parseWipeDoc({
      seasons: [
        { season: 'x' },
        { season: 3, name: ' A ', start: 'soon', startIs: 'date', source: { label: 'L', url: 'javascript:alert(1)', date: '2026-12-01' } },
        { season: 2, name: 'B', start: '2026-12-24', startIs: 'maybe' },
      ],
    })!;
    expect(d.seasons).toHaveLength(2);
    expect(d.seasons[0]).toMatchObject({ season: 2, start: null, startIs: null });
    expect(d.seasons[1]).toMatchObject({ season: 3, name: 'A', start: null, source: { label: 'L', url: null } });
  });

  it('a day alone is that day in any time zone', () => {
    expect(momentOf('2026-12-24').getDate()).toBe(24);
    expect(momentOf('2026-12-24').getHours()).toBe(0);
  });
});

describe('where the file comes from', () => {
  beforeEach(() => {
    localStorage.clear();
    appFetch.mockReset();
  });

  it('reads the copy on GitHub and keeps it for when there is no network', async () => {
    const fresh = { generatedAt: '2099-01-01T00:00:00.000Z', seasons: [kord, { ...untar, start: '2026-12-26', startIs: 'date' }] };
    appFetch.mockResolvedValue({ ok: true, json: async () => fresh });
    expect((await fetchWipeDoc())?.seasons[1].start).toBe('2026-12-26');
    expect(appFetch.mock.calls[0][0]).toBe('https://raw.githubusercontent.com/3nzog/MOA-TARKOV/main/data/snapshot/wipe.json');
    expect(localWipeDoc()?.seasons[1].start).toBe('2026-12-26');
  });

  it('an old kept copy, a broken one or none: the one built into the app', async () => {
    const builtIn = parseWipeDoc(bundled);
    expect(localWipeDoc()).toEqual(builtIn);
    localStorage.setItem('tc_wipe_v1', JSON.stringify({ generatedAt: '2020-01-01T00:00:00.000Z', seasons: [untar] }));
    expect(localWipeDoc()).toEqual(builtIn);
    localStorage.setItem('tc_wipe_v1', '{broken');
    expect(localWipeDoc()).toEqual(builtIn);
    appFetch.mockRejectedValue(new Error('offline'));
    expect(await fetchWipeDoc()).toBeNull();
    appFetch.mockResolvedValue({ ok: false });
    expect(await fetchWipeDoc()).toBeNull();
  });
});

describe('what is said once', () => {
  const at = (d: Date, ...s: Season[]) => wipeView(doc(...s), d)!;
  const told = (v: ReturnType<typeof at>, before: WipeTold | null) => wipeNews(v, before);
  const first = told(at(day(2026, 12, 17), kord, untar), null);

  it('nothing the first time: the title bar already shows it', () => {
    expect(first.news).toBeNull();
    expect(first.told).toEqual({ season: 2, start: '2026-12-24', certainty: 'about', stage: 'none' });
  });

  it('a new date, and the rough one confirmed', () => {
    expect(told(at(day(2026, 12, 18), kord, { ...untar, start: '2026-12-26' }), first.told).news).toBe('moved');
    const sure = told(at(day(2026, 12, 18), kord, { ...untar, startIs: 'date' }), first.told);
    expect(sure.news).toBe('confirmed');
    expect(told(at(day(2026, 12, 18), kord, { ...untar, startIs: 'date' }), sure.told).news).toBeNull();
  });

  it('the day before and the day itself, once each, only for a sure date', () => {
    const sure = { ...untar, startIs: 'date' as const };
    let memory = told(at(day(2026, 12, 18), kord, sure), first.told).told;
    const step = (d: Date, s: Season) => {
      const r = told(at(d, kord, s), memory);
      memory = r.told;
      return r.news;
    };
    expect(step(day(2026, 12, 22), sure)).toBeNull();
    expect(step(day(2026, 12, 23), sure)).toBe('tomorrow');
    expect(step(day(2026, 12, 23, 20), sure)).toBeNull();
    expect(step(day(2026, 12, 24), sure)).toBe('today');
    expect(step(day(2026, 12, 24, 20), sure)).toBeNull();
    // A rough date promises nothing.
    expect(told(at(day(2026, 12, 23), kord, untar), first.told).news).toBeNull();
  });

  it('the season waited for has started', () => {
    const running = { ...untar, startIs: 'done' as const };
    const next = season(3, { start: '2027-05-16', startIs: 'estimate' });
    const r = told(at(day(2026, 12, 24), kord, running, next), first.told);
    expect(r.news).toBe('started');
    expect(r.told.season).toBe(3);
    // The estimate of the one after moves around: not news.
    expect(told(at(day(2026, 12, 30), kord, running, { ...next, start: '2027-04-17' }), r.told).news).toBeNull();
  });
});
