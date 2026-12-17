// The game PC's quests, planner and trader levels on the extra screen (see
// linkState.ts). One exception to "the game PC's copy replaces this one": after
// the player started from zero here (a wipe), the game PC may still hand out
// the character before at every reconnection. Nothing of that one is taken.
import { useEffect, useRef, type Dispatch, type SetStateAction } from 'react';
import { normalizeTraderLevels, setTraderLevels } from '../gunsmith/availability';
import { normalizeProgress, type LocalProgress } from '../state/localProgress';
import { parsePlanner, type PlannerState } from '../state/planner';
import { useMirroredState } from './linkState';

export function useMirroredCharacter(
  epoch: number,
  setProgress: Dispatch<SetStateAction<LocalProgress>>,
  updatePlanner: (fn: (p: PlannerState) => PlannerState) => void,
): void {
  const mine = useRef(epoch);
  useEffect(() => {
    mine.current = epoch;
  }, [epoch]);
  // The progress comes first (STATE_KEYS in src-tauri/src/link.rs) and says
  // which character the rest is of.
  const old = useRef(false);

  useMirroredState('progress', normalizeProgress, (p) => {
    old.current = p.epoch < mine.current;
    if (!old.current) setProgress(p);
  });
  useMirroredState(
    'planner',
    (v) => parsePlanner(JSON.stringify(v)),
    (p) => {
      if (!old.current) updatePlanner(() => p);
    },
  );
  useMirroredState('traders', normalizeTraderLevels, (l) => {
    if (!old.current) setTraderLevels(l);
  });
}
