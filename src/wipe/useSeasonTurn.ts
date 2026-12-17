// The turn of a season: asks once whether to start from zero, does it, and
// undoes it. Also the same by hand (Planner → Summary, the wipe chip).
import { useEffect, useMemo, useState, type Dispatch, type SetStateAction } from 'react';
import { useTranslation } from 'react-i18next';
import { forgetBuyStatus } from '../ballistics/buyable';
import { normalizeTraderLevels, setTraderLevels, traderLevels } from '../gunsmith/availability';
import { hideoutTimers, replaceTimers } from '../hideout/timers';
import { applyQuestEvent, startOver as startOverProgress, type Faction, type LocalProgress } from '../state/localProgress';
import { startOverPlanner, type PlannerState } from '../state/planner';
import type { QuestEventRecord } from '../state/raidHistory';
import { countSaved, isEmpty, readBefore, readSeason, seasonTurn, writeBefore, writeSeason, type Saved } from './newCharacter';
import type { StartedSeason } from './wipe';

/** What the app keeps of the player's character, and how to change it. */
export interface Character {
  progress: LocalProgress;
  setProgress: Dispatch<SetStateAction<LocalProgress>>;
  planner: PlannerState;
  updatePlanner: (fn: (p: PlannerState) => PlannerState) => void;
  /** Quest events from the logs, dated (they outlive a character). */
  events: readonly QuestEventRecord[];
  tracker: { hasKey: boolean | null; holdOld: () => void; releaseOld: () => void };
}

export interface SeasonTurn {
  /** The question is up. */
  asking: boolean;
  /** The season that made it come up; null when the player opened it on their own. */
  season: StartedSeason | null;
  /** What the app still has is from before the running season: worth a button. */
  offer: boolean;
  saved: Saved;
  /** There is something to start over from. */
  canStartOver: boolean;
  faction: Faction | null;
  /** TarkovTracker is connected: it has to be reset there too. */
  tracked: boolean;
  open: () => void;
  /** Closed without an answer: asked again the next time the app starts. */
  later: () => void;
  /** Not the seasonal character: never asked again for this season. */
  keep: () => void;
  startOver: (faction: Faction | null) => void;
  /** Puts everything back as it was; null when there is nothing to undo. */
  undo: (() => void) | null;
}

/** `busy`: a raid or the first-run guide is on, the question waits. */
export function useSeasonTurn(started: StartedSeason | null, c: Character, busy: boolean, notify: (message: string) => void): SeasonTurn {
  const { t } = useTranslation();
  const [noted, setNoted] = useState(readSeason);
  const [before, setBefore] = useState(() => readBefore());
  const [closed, setClosed] = useState(false);
  const [byHand, setByHand] = useState(false);

  const saved = useMemo(() => countSaved(c.progress, c.planner), [c.progress, c.planner]);
  const startMs = started?.start.getTime() ?? null;
  const datedBefore = useMemo(
    () =>
      startMs !== null &&
      (c.events.some((e) => e.at < startMs) || Object.values(c.progress.overrides).some((o) => o.at < startMs)),
    [c.events, c.progress.overrides, startMs],
  );
  const turn = useMemo(
    () => seasonTurn({ started, noted, since: c.progress.since, empty: isEmpty(saved), datedBefore }),
    [started, noted, c.progress.since, saved, datedBefore],
  );

  // Nothing to ask: what is saved from here on is of this season.
  if (started && turn !== 'ask' && (noted ?? 0) < started.season) setNoted(started.season);
  useEffect(() => {
    if (noted !== null) writeSeason(noted);
  }, [noted]);

  const answered = () => {
    if (started) setNoted(started.season);
    setByHand(false);
  };
  const where = `${t('rail.plannerTitle')} → ${t('planner.tabs.summary')}`;

  const startOver = (faction: Faction | null) => {
    const now = Date.now();
    // From the season's first day, so what was done since then counts already.
    const since = turn !== null && startMs !== null ? startMs : now;
    const copy = { at: now, progress: c.progress, planner: c.planner, timers: hideoutTimers(), traders: traderLevels() };
    writeBefore(copy);
    setBefore(copy);
    c.tracker.holdOld();
    c.setProgress((p) => startOverProgress(p, since, faction, c.events, now));
    c.updatePlanner((p) => startOverPlanner(p, since));
    replaceTimers([]);
    setTraderLevels(normalizeTraderLevels(null));
    forgetBuyStatus();
    answered();
    notify(t('wipe.turn.done', { where }));
  };

  const undo =
    before &&
    (() => {
      const now = Date.now();
      c.tracker.releaseOld();
      // The quests done in between are kept.
      const since = c.events.filter((e) => e.at >= before.at);
      c.setProgress(() => since.reduce((p, e) => applyQuestEvent(p, e.templateId, e.status, e.at), { ...before.progress, epoch: now }));
      c.updatePlanner(() => before.planner);
      replaceTimers(before.timers);
      setTraderLevels(before.traders);
      writeBefore(null);
      setBefore(null);
      notify(t('wipe.turn.undone'));
    });

  return {
    asking: byHand || (turn === 'ask' && !closed && !busy),
    season: turn !== null ? started : null,
    offer: turn === 'offer' || (turn === 'ask' && closed),
    saved,
    canStartOver: !isEmpty(saved),
    faction: c.progress.factionSet ? c.progress.faction : null,
    tracked: c.tracker.hasKey === true,
    open: () => setByHand(true),
    later: () => {
      setByHand(false);
      setClosed(true);
    },
    keep: answered,
    startOver,
    undo,
  };
}
