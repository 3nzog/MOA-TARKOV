// The assistant's state: which part of the cycle the player is in (getting
// ready, in a raid, just out of one), the facts its advice is worked out from,
// and what the player told it (done, skip). The clocks run in its components;
// nothing here ticks.
import { useCallback, useEffect, useMemo } from 'react';
import type { PlayerPos } from '../app/useGameEvents';
import { canonicalMapId } from '../map/canonicalMap';
import { getMapDef } from '../map/mapDefs';
import type { DerivedQuestState } from '../quests/derive';
import type { RouteStop } from '../route/plan';
import type { RaidRoute } from '../route/useRaidRoute';
import type { RaidHistory, RaidRecord, RaidSide } from '../state/raidHistory';
import type { GuideFacts } from './guide';
import { isAhead, markDone, passBy, skipStop, unmarkDone, useRaidLog, type RaidLog } from './raidLog';

/** The summary of a raid stays this long after it ended. */
const AFTER_MS = 30 * 60_000;

export type Phase = 'before' | 'raid' | 'after';

interface Options {
  /** Now, to the minute (the app's slow clock): only for how long ago the last raid ended. */
  now: number;
  history: RaidHistory;
  live: RaidRecord | null;
  /** The live raid's clock; endsAt null when nobody knows it. */
  raid: { startedAt: number; endsAt: number | null } | null;
  side: RaidSide | null;
  /** The map of the live raid (null: not known) and the one on screen. */
  raidMapId: string | null;
  mapId: string | null;
  route: RaidRoute;
  playerPos: PlayerPos | null;
  /** The player's open quests (without the ticked objectives). */
  own: DerivedQuestState | null;
  selfId: string;
  /** The O+O list was read this raid. */
  exitsRead: boolean;
  checked: ReadonlySet<string>;
  toggleObjective: (id: string) => void;
}

export interface Assistant {
  phase: Phase;
  /** In a raid, on its map; null while another map is on screen (its stops say nothing about this raid). */
  facts: GuideFacts | null;
  /** The raid that just ended (the "after" part). */
  last: RaidRecord | null;
  log: RaidLog;
  done: (stop: RouteStop) => void;
  /** Objectives done, by id (the summary's "did you do it?"). */
  doneIds: (ids: string[]) => void;
  undo: (id: string) => void;
  skip: (stop: RouteStop) => void;
  /** Puts the summary away: on to the next raid. */
  close: () => void;
}

/** The raid that ended last, if it was a moment ago. */
export function lastEnded(h: RaidHistory, now: number): RaidRecord | null {
  const r = h.raids[h.raids.length - 1];
  return r && r.endedAt !== null && now - r.endedAt <= AFTER_MS ? r : null;
}

export function useAssistant(o: Options): Assistant {
  const last = o.live ? null : lastEnded(o.history, o.now);
  const key = o.live?.startedAt ?? last?.startedAt ?? last?.endedAt ?? null;
  const [log, change] = useRaidLog(key);
  const phase: Phase = o.live ? 'raid' : last && !log.closed ? 'after' : 'before';

  const onItsMap = !!o.mapId && (!o.raidMapId || canonicalMapId(o.raidMapId) === canonicalMapId(o.mapId));
  const floors = o.mapId ? getMapDef(o.mapId)?.floors : undefined;

  // The stops with something of yours, with only your objectives in them.
  const { questStops } = o.route;
  const ownHere = o.own && o.mapId ? o.own.availableObjectivesByMap[o.mapId] : undefined;
  const own = useMemo<RouteStop[]>(() => {
    const ids = new Set((ownHere ?? []).map((x) => x.objective.id));
    return questStops
      .filter((s) => s.who.some((w) => w.id === o.selfId))
      .map((s) => ({ ...s, items: s.items.filter((i) => ids.has(i.objective.id)) }))
      .filter((s) => s.items.length > 0);
  }, [questStops, ownHere, o.selfId]);

  const { raid, playerPos } = o;
  const pos = raid && playerPos && playerPos.ts >= raid.startedAt - 60_000 ? playerPos : null;

  // Every screenshot of the raid: the quest places it was taken next to.
  useEffect(() => {
    if (pos && onItsMap) change((l) => passBy(l, pos, own, floors));
  }, [pos, own, onItsMap, floors, change]);

  const { on, plan, exits, hotPlace } = o.route;
  const behind = log.passed.length + log.done.length;
  const facts = useMemo<GuideFacts | null>(() => {
    if (!raid || !onItsMap) return null;
    const planned = on && plan !== null;
    return {
      startedAt: raid.startedAt,
      endsAt: raid.endsAt,
      pos,
      // Almost no quest counts as a Scav: without a route there is nothing to send you to.
      stops: planned ? plan.stops : o.side === 'scav' ? [] : own.filter((s) => isAhead(log, s)),
      planned,
      own: o.side === 'scav' ? [] : own,
      exits,
      planExit: planned ? plan.exit : null,
      hot: hotPlace?.kind ?? null,
      exitsRead: o.exitsRead,
      done: behind,
      floors,
    };
  }, [raid, onItsMap, pos, on, plan, exits, hotPlace, own, log, o.side, o.exitsRead, behind, floors]);

  const { checked, toggleObjective } = o;
  const doneIds = useCallback(
    (ids: string[]) => {
      for (const id of ids) if (!checked.has(id)) toggleObjective(id);
      change((l) => markDone(l, ids));
    },
    [checked, toggleObjective, change],
  );
  const done = useCallback((stop: RouteStop) => doneIds(stop.items.map((i) => i.objective.id)), [doneIds]);
  const undo = useCallback(
    (id: string) => {
      if (checked.has(id)) toggleObjective(id);
      change((l) => unmarkDone(l, id));
    },
    [checked, toggleObjective, change],
  );
  const skipOnRoute = o.route.skip;
  const skip = useCallback(
    (stop: RouteStop) => {
      change((l) => skipStop(l, stop));
      if (on) skipOnRoute(stop.id);
    },
    [change, on, skipOnRoute],
  );
  const close = useCallback(() => change((l) => ({ ...l, closed: true })), [change]);

  return { phase, facts, last, log, done, doneIds, undo, skip, close };
}
