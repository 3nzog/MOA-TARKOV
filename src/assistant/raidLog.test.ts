import { describe, expect, it } from 'vitest';
import type { RouteStop } from '../route/plan';
import { emptyLog, isAhead, markDone, parseLog, passBy, skipStop, unmarkDone } from './raidLog';
import { DEFAULT_ASSISTANT, parseAssistantPrefs, RATE_MAX } from './prefs';

const stop = (ids: string[], x: number, z: number, y = 0) =>
  ({ id: ids[0], x, y, z, who: [], work: 0, items: ids.map((id) => ({ task: { id: 't' }, objective: { id } })) }) as unknown as RouteStop;

describe('what happened in the raid', () => {
  it('remembers the quest places passed by, on their floor', () => {
    const stops = [stop(['a', 'b'], 0, 0), stop(['far'], 200, 0), stop(['above'], 0, 0, 8)];
    const floors = [{ id: 'second', name: '2nd', extents: [{ heightMin: 4, heightMax: 20 }] }];
    const log = passBy(emptyLog(1), { x: 5, y: 0, z: 5 }, stops, floors);
    expect(log.passed).toEqual(['a', 'b']);
    expect(passBy(log, { x: 6, y: 0, z: 5 }, stops, floors)).toBe(log);
    expect(stops.map((s) => isAhead(log, s))).toEqual([false, true, true]);
  });

  it('skips, marks as done and takes it back', () => {
    const s = stop(['a'], 0, 0);
    expect(isAhead(skipStop(emptyLog(1), s), s)).toBe(false);
    const done = markDone(markDone(emptyLog(1), ['a']), ['a', 'b']);
    expect(done.done).toEqual(['a', 'b']);
    expect(unmarkDone(done, 'a').done).toEqual(['b']);
  });

  it('reads back what it saved, and starts over on anything else', () => {
    const log = { raid: 5, passed: ['a'], skipped: ['b'], done: ['c'], closed: true };
    expect(parseLog(JSON.stringify(log))).toEqual(log);
    expect(parseLog('{"raid":"x"}')).toEqual(emptyLog(null));
    expect(parseLog('not json')).toEqual(emptyLog(null));
    expect(parseLog('{"raid":5,"passed":[1,"a"]}')).toEqual({ raid: 5, passed: ['a'], skipped: [], done: [], closed: false });
  });
});

describe('the assistant on this PC', () => {
  it('opens by itself and stays silent until asked', () => {
    expect(parseAssistantPrefs(null)).toEqual(DEFAULT_ASSISTANT);
    expect(DEFAULT_ASSISTANT).toMatchObject({ auto: true, strip: true, voice: false });
    expect(parseAssistantPrefs('{"voice":true,"rate":9,"voiceName":"Maria"}')).toMatchObject({ auto: true, voice: true, rate: RATE_MAX, voiceName: 'Maria' });
    expect(parseAssistantPrefs('oops')).toEqual(DEFAULT_ASSISTANT);
  });
});
