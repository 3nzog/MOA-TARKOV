// A new character. When a season starts, the game empties the seasonal one's
// quests, hideout and stash; what the app keeps of it (marked here by the logs
// and by hand) has to go too. Nothing here is automatic: the player is asked
// (useSeasonTurn.ts), and can take it back for two weeks.
import type { TraderLevels } from '../gunsmith/availability';
import { normalizeTraderLevels } from '../gunsmith/availability';
import { parseTimers, type HideoutTimer } from '../hideout/timers';
import { knownQuests, normalizeProgress, type LocalProgress } from '../state/localProgress';
import { parsePlanner, type PlannerState } from '../state/planner';
import { safeGet, safeSet } from '../util/safeStorage';
import type { StartedSeason } from './wipe';

const DAY_MS = 86_400_000;

// ---- what there is to start over from ------------------------------------------

export interface Saved {
  quests: number;
  stations: number;
  items: number;
  keys: number;
}

/** What the app has of the character, counted. */
export function countSaved(p: LocalProgress, planner: PlannerState): Saved {
  return {
    quests: knownQuests(p),
    stations: Object.keys(planner.stationLevels).length,
    items: Object.values(planner.collected).reduce((a, n) => a + n, 0),
    keys: planner.keysOwned.length,
  };
}

export const isEmpty = (s: Saved): boolean => s.quests + s.stations + s.items + s.keys === 0;

/** Later in a season than this, old quests say nothing about a new character. */
const EARLY_DAYS = 45;

export interface TurnFacts {
  /** The season the game is in, or the last one. */
  started: StartedSeason | null;
  /** The season what is saved was last known to belong to; null = never noted. */
  noted: number | null;
  /** When the character started, if the player said so (LocalProgress.since). */
  since: number | null;
  empty: boolean;
  /** Something saved has a date before the season. */
  datedBefore: boolean;
}

/**
 * Whether what is saved is of the character from before the running season.
 *   'ask'    the season turned and the player has not been asked
 *   'offer'  they were (or it cannot be told for sure): a button, no question
 *   null     it is of this season, or there is nothing saved
 */
export function seasonTurn(f: TurnFacts): 'ask' | 'offer' | null {
  if (!f.started?.running || f.empty) return null;
  if (f.since !== null && f.since >= f.started.start.getTime()) return null;
  if (f.noted !== null && f.noted < f.started.season) return 'ask';
  if (!f.datedBefore || f.started.day > EARLY_DAYS) return null;
  return f.noted === null ? 'ask' : 'offer';
}

// ---- the season what is saved belongs to -----------------------------------------

const SEASON_KEY = 'tc_season_v1';

export function readSeason(): number | null {
  const n = Number(safeGet(SEASON_KEY));
  return Number.isInteger(n) && n > 0 ? n : null;
}

export const writeSeason = (season: number): void => void safeSet(SEASON_KEY, String(season));

// ---- the way back ------------------------------------------------------------------

const BEFORE_KEY = 'tc_before_start_over_v1';
const KEEP_MS = 14 * DAY_MS;

/** Everything starting over replaces, as it was. */
export interface Before {
  at: number;
  progress: LocalProgress;
  planner: PlannerState;
  timers: HideoutTimer[];
  traders: TraderLevels;
}

export function readBefore(now: number = Date.now()): Before | null {
  try {
    const o = JSON.parse(safeGet(BEFORE_KEY) ?? 'null') as Partial<Before> | null;
    if (!o || typeof o.at !== 'number' || now - o.at > KEEP_MS) return null;
    return {
      at: o.at,
      progress: normalizeProgress(o.progress),
      planner: parsePlanner(JSON.stringify(o.planner ?? null)),
      timers: parseTimers(JSON.stringify(o.timers ?? [])),
      traders: normalizeTraderLevels(o.traders),
    };
  } catch {
    return null;
  }
}

/** Keeps it for next time; null forgets it. */
export const writeBefore = (b: Before | null): void => void safeSet(BEFORE_KEY, JSON.stringify(b));
