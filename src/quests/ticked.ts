// Objectives the player ticked as done in the app (the planner keeps them).
// They leave the map, the route, the small maps and the ranking of maps; the
// quest list goes on showing them, ticked.
import type { DerivedQuestState } from './derive';

/** The same quests without the ticked objectives; the very same object when none of them is ticked. */
export function withoutTicked(state: DerivedQuestState | null, ticked: ReadonlySet<string>): DerivedQuestState | null {
  if (!state || ticked.size === 0) return state;
  let changed = false;
  const byMap: DerivedQuestState['availableObjectivesByMap'] = {};
  for (const [mapId, list] of Object.entries(state.availableObjectivesByMap)) {
    const open = list.filter((o) => !ticked.has(o.objective.id));
    changed ||= open.length !== list.length;
    byMap[mapId] = open.length === list.length ? list : open;
  }
  return changed ? { ...state, availableObjectivesByMap: byMap } : state;
}
