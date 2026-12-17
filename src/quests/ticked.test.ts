import { describe, expect, it } from 'vitest';
import type { TarkovTask } from '../api/types';
import { deriveQuestState } from './derive';
import { withoutTicked } from './ticked';

const CUSTOMS = '56f40101d2720b2a4d8b45d6';
const at = (id: string) => ({ id, type: 'visit', zones: [{ id: `z${id}`, map: { id: CUSTOMS, name: '' }, position: { x: 1, y: 0, z: 2 } }] });
const task = { id: 't', name: 'Quest', objectives: [at('a'), at('b')] } as unknown as TarkovTask;
const state = deriveQuestState({ playerLevel: 1, tasksProgress: [{ id: 't', complete: false, failed: false, accepted: true }] } as never, [task]);

describe('objectives ticked as done', () => {
  it('leave the map, and the quest stays on the list', () => {
    const left = withoutTicked(state, new Set(['a']))!;
    expect(left.availableObjectivesByMap[CUSTOMS].map((o) => o.objective.id)).toEqual(['b']);
    expect(left.availableTasksByMap).toBe(state.availableTasksByMap);
    expect(left.available).toHaveLength(1);
  });

  it('give back the same object when none of them is here (nothing is worked out again)', () => {
    expect(withoutTicked(state, new Set())).toBe(state);
    expect(withoutTicked(state, new Set(['elsewhere']))).toBe(state);
    expect(withoutTicked(null, new Set(['a']))).toBeNull();
  });
});
