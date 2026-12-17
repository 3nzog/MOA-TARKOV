// What happened in the raid, as far as the app can tell: the quest places you
// passed by, the ones you skipped, and what you marked as done. Kept on disk,
// so restarting the app in a raid loses none of it, and the summary after the
// raid can ask about what you passed by. One raid only: the next one starts it over.
import { useCallback, useState } from 'react';
import type { RouteStop } from '../route/plan';
import { climbTo } from '../map/direction';
import type { MapFloor } from '../map/floorClassify';

const KEY = 'tc_assistant_raid_v1';
/** Passing this close to a quest place counts as having been there. */
const PASSED_M = 20;

export interface RaidLog {
  /** The raid it belongs to: when it started. */
  raid: number | null;
  /** Objective ids. */
  passed: string[];
  skipped: string[];
  /** Objective ids marked as done from the assistant. */
  done: string[];
  /** The summary after the raid was put away. */
  closed: boolean;
}

export const emptyLog = (raid: number | null): RaidLog => ({ raid, passed: [], skipped: [], done: [], closed: false });

const idsOf = (s: RouteStop): string[] => s.items.map((i) => i.objective.id);
const add = (list: string[], ids: string[]): string[] => {
  const more = ids.filter((id) => !list.includes(id));
  return more.length > 0 ? [...list, ...more] : list;
};

/** Your position, against your quest places: the ones passed by go in. The same log when there is none new. */
export function passBy(log: RaidLog, pos: { x: number; y: number; z: number }, stops: RouteStop[], floors?: MapFloor[]): RaidLog {
  const near = stops.filter((s) => Math.hypot(s.x - pos.x, s.z - pos.z) <= PASSED_M && !climbTo(pos, s, floors));
  const passed = add(log.passed, near.flatMap(idsOf));
  return passed === log.passed ? log : { ...log, passed };
}

export function skipStop(log: RaidLog, stop: RouteStop): RaidLog {
  return { ...log, skipped: add(log.skipped, idsOf(stop)) };
}

export function markDone(log: RaidLog, ids: string[]): RaidLog {
  return { ...log, done: add(log.done, ids) };
}

export function unmarkDone(log: RaidLog, id: string): RaidLog {
  return { ...log, done: log.done.filter((d) => d !== id) };
}

/** Still ahead: not skipped, and not every one of its objectives passed by. */
export function isAhead(log: RaidLog, stop: RouteStop): boolean {
  const ids = idsOf(stop);
  return !ids.every((id) => log.passed.includes(id) || log.skipped.includes(id));
}

export function parseLog(raw: string | null): RaidLog {
  try {
    const v = JSON.parse(raw ?? 'null') as Partial<RaidLog> | null;
    const list = (x: unknown) => (Array.isArray(x) ? x.filter((i): i is string => typeof i === 'string') : []);
    if (!v || typeof v !== 'object' || typeof v.raid !== 'number') return emptyLog(null);
    return { raid: v.raid, passed: list(v.passed), skipped: list(v.skipped), done: list(v.done), closed: v.closed === true };
  } catch {
    return emptyLog(null);
  }
}

/** The log of one raid; another raid starts an empty one (and the old one is gone). */
export function useRaidLog(raid: number | null): [RaidLog, (change: (log: RaidLog) => RaidLog) => void] {
  const [stored, setStored] = useState<RaidLog>(() => {
    try {
      return parseLog(localStorage.getItem(KEY));
    } catch {
      return emptyLog(null);
    }
  });
  const log = stored.raid === raid ? stored : emptyLog(raid);
  const change = useCallback(
    (fn: (log: RaidLog) => RaidLog) => {
      if (raid === null) return;
      setStored((cur) => {
        const before = cur.raid === raid ? cur : emptyLog(raid);
        const next = fn(before);
        if (next === before) return cur;
        try {
          localStorage.setItem(KEY, JSON.stringify(next));
        } catch {
          /* storage unavailable: it lasts while the app is open */
        }
        return next;
      });
    },
    [raid],
  );
  return [log, change];
}
