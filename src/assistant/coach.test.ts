import { describe, expect, it } from 'vitest';
import type { RouteStop } from '../route/plan';
import { answerPrint, clockLines, isUrgent, newMemory } from './coach';
import type { Guide } from './guide';

const stop = (id: string) => ({ id, x: 0, y: 0, z: 0, items: [], who: [], work: 0 }) as RouteStop;
const aim = (metres: number, turn: number | null = 0) => ({ metres, seconds: metres / 2.5, turn, climb: null });
const guide = (over: Partial<Guide> = {}): Guide => ({
  here: null,
  next: { stop: stop('a'), aim: aim(180) },
  then: [],
  exit: { exit: { id: 'gate', label: 'Gate', x: 0, z: 0, penalty: 0 }, aim: aim(300) },
  leaveAt: null,
  advice: [],
  ...over,
});
const NOW = 5_000_000;
const ENDS = NOW + 20 * 60_000;

describe('the answer to a screenshot', () => {
  it('is the next stop, and not twice the same', () => {
    const first = answerPrint(guide(), newMemory(), NOW, ENDS);
    expect(first.lines.map((l) => l.kind)).toEqual(['next']);
    const again = answerPrint(guide(), first.memory, NOW + 30_000, ENDS);
    expect(again.lines).toEqual([]);
    const closer = answerPrint(guide({ next: { stop: stop('a'), aim: aim(60) } }), again.memory, NOW + 60_000, ENDS);
    expect(closer.lines.map((l) => l.kind)).toEqual(['next']);
  });

  it('two in a row get everything: the exit and the time too', () => {
    const first = answerPrint(guide(), newMemory(), NOW, ENDS);
    const twice = answerPrint(guide(), first.memory, NOW + 2000, ENDS, true);
    expect(twice.lines.map((l) => l.kind)).toEqual(['next', 'exit', 'time']);
    expect(twice.lines[2]).toEqual({ kind: 'time', minutes: 20 });
  });

  it('at the place, says what to do there; with nothing left, the exit', () => {
    expect(answerPrint(guide({ here: stop('b') }), newMemory(), NOW, ENDS).lines[0]).toMatchObject({ kind: 'here', stop: { id: 'b' } });
    expect(answerPrint(guide({ next: null }), newMemory(), NOW, ENDS).lines.map((l) => l.kind)).toEqual(['exit']);
  });

  it('warns of a hot place first, and not again for a while', () => {
    const hot = guide({ advice: [{ kind: 'hot', heat: 'spawn' }] });
    const first = answerPrint(hot, newMemory(), NOW, ENDS);
    expect(first.lines.map((l) => l.kind)).toEqual(['hot', 'next']);
    expect(answerPrint(hot, first.memory, NOW + 60_000, ENDS).lines).toEqual([]);
    expect(answerPrint(hot, first.memory, NOW + 200_000, ENDS).lines.map((l) => l.kind)).toEqual(['hot']);
  });
});

describe('the clock', () => {
  it('says each thing once', () => {
    const soon = guide({ advice: [{ kind: 'soon', at: NOW + 60_000 }] });
    const leave = guide({ advice: [{ kind: 'leave' }] });
    const a = clockLines(soon, newMemory(), NOW, ENDS);
    expect(a.lines.map((l) => l.kind)).toEqual(['soon']);
    const b = clockLines(soon, a.memory, NOW + 1000, ENDS);
    expect(b.lines).toEqual([]);
    expect(b.memory).toBe(a.memory);
    const c = clockLines(leave, b.memory, NOW + 61_000, ENDS);
    expect(c.lines.map((l) => l.kind)).toEqual(['leave']);
    const d = clockLines(leave, c.memory, ENDS - 110_000, ENDS);
    expect(d.lines.map((l) => l.kind)).toEqual(['lastMinutes']);
    expect(clockLines(leave, d.memory, ENDS - 100_000, ENDS).lines).toEqual([]);
    expect([...a.lines, ...c.lines, ...d.lines].every(isUrgent)).toBe(true);
  });

  it('is quiet with time to spare, and in a Scav raid', () => {
    expect(clockLines(guide(), newMemory(), NOW, ENDS).lines).toEqual([]);
    expect(clockLines(guide({ advice: [{ kind: 'print' }] }), newMemory(), NOW, null).lines).toEqual([]);
  });
});
