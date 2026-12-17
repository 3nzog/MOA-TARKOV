import { describe, expect, it } from 'vitest';
import type { TarkovTask } from '../api/types';
import type { AmmoData } from '../ballistics/data';
import type { Poi } from '../poi/types';
import type { QuestInfo } from '../progression/status';
import type { ProgressionData } from '../progression/types';
import { bossEntries, exitEntries, itemEntries, lockPlaces, mapEntries, questEntries, questPlace } from './entries';

const CUSTOMS = '56f40101d2720b2a4d8b45d6';
const WOODS = '5704e3c2d2720bac5b8b4567';
const poi = (category: Poi['category'], id: string, mapId: string, label: string, x: number, meta: Poi['meta'] = {}): Poi => ({
  id,
  category,
  mapId,
  label,
  position: { x, y: 0, z: 0 },
  source: 'tarkov-dev',
  meta,
});

describe('exits', () => {
  const pois = {
    [WOODS]: [poi('extract', 'extract:w', WOODS, 'Outskirts', 1)],
    [CUSTOMS]: [
      poi('extract', 'extract:pmc', CUSTOMS, 'Crossroads', 10, { faction: 'pmc' }),
      poi('extract', 'extract:scav', CUSTOMS, 'Crossroads', 12, { faction: 'scav' }),
      poi('extract', 'extract:zb', CUSTOMS, 'ZB-1011', 50, { faction: 'pmc' }),
      poi('loot', 'loot:1', CUSTOMS, 'Safe', 3),
    ],
  };

  it('come once per name, with both sides kept, the map on screen first', () => {
    const { entries, byId } = exitEntries(pois, { 'extract:pmc': ['Crossroads', 'Cruzamento'] }, CUSTOMS);
    expect(entries.map((e) => e.label).sort()).toEqual(['Crossroads', 'Outskirts', 'ZB-1011']);
    const cross = entries.find((e) => e.label === 'Crossroads')!;
    expect(byId.get(cross.id)?.map((p) => p.id)).toEqual(['extract:pmc', 'extract:scav']);
    expect(cross.also).toContain('Cruzamento');
    expect(cross.hint).toBe('Customs');
    expect(cross.boost).toBeGreaterThan(entries.find((e) => e.label === 'Outskirts')!.boost ?? 0);
  });
});

describe('bosses', () => {
  it('know their maps, the likeliest first, and the best spot on each', () => {
    const roster = (list: [string, number][]) => list.map(([name, chance]) => ({ name, chance, zones: [] }));
    const { byName, entries } = bossEntries({
      [CUSTOMS]: [
        poi('boss', 'b1', CUSTOMS, 'Boss spawn', 1, { roster: roster([['Reshala', 0.38], ['Partisan', 0.1]]), here: [{ name: 'Reshala', chance: 0.1 }] }),
        poi('boss', 'b2', CUSTOMS, 'Boss spawn', 2, { roster: roster([['Reshala', 0.38], ['Partisan', 0.1]]), here: [{ name: 'Reshala', chance: 0.28 }] }),
      ],
      [WOODS]: [poi('boss', 'b3', WOODS, 'Boss spawn', 3, { roster: roster([['Partisan', 0.3]]), here: [{ name: 'Partisan', chance: 0.3 }] })],
    });
    expect(byName.get('Reshala')).toEqual([{ mapId: CUSTOMS, chance: 0.38, at: { x: 2, z: 0 } }]);
    expect(byName.get('Partisan')?.map((p) => [p.mapId, p.chance, p.at?.x ?? null])).toEqual([[WOODS, 0.3, 3], [CUSTOMS, 0.1, null]]);
    expect(entries.map((e) => e.hint)).toContain('Woods, Customs');
  });
});

describe('keys', () => {
  it('lead to every lock they open', () => {
    const locks = lockPlaces({
      [CUSTOMS]: [poi('lock', 'l1', CUSTOMS, 'Dorm 303', 1, { keyId: 'k303' }), poi('lock', 'l2', CUSTOMS, 'Trunk', 2, {}), poi('lock', 'l3', CUSTOMS, 'Dorm 303', 3, { keyId: 'k303' })],
    });
    expect([...locks.keys()]).toEqual(['k303']);
    expect(locks.get('k303')).toHaveLength(2);
  });
});

describe('items and quests', () => {
  it('tells cartridges from the rest and adds the English names', () => {
    const data = { names: { items: { a: { name: 'Placa de vídeo', short: 'GPU' }, b: { name: '5.45x39mm BT', short: 'BT' }, g: { name: 'Granada VOG', short: 'VOG' } } } } as unknown as ProgressionData;
    const ammo = { ammo: { b: { c: 'x' }, g: { c: 'y', g: true } } } as unknown as AmmoData;
    const out = itemEntries(data, ammo, { items: { a: ['Graphics card', 'GPU'] }, quests: {} });
    expect(out.map((e) => [e.id, e.kind])).toEqual([['a', 'item'], ['b', 'ammo'], ['g', 'item']]);
    expect(out[0].also).toContain('Graphics card');
  });

  it('puts your quests first', () => {
    const tasks = [{ id: 'q1', name: 'A' }, { id: 'q2', name: 'B' }] as TarkovTask[];
    const statuses = new Map([['q1', { status: 'complete' }], ['q2', { status: 'active' }]]) as unknown as Map<string, QuestInfo>;
    const [done, mine] = questEntries(tasks, statuses, { items: {}, quests: { q2: 'Bee' } });
    expect(mine.boost!).toBeGreaterThan(done.boost!);
    expect(mine.also).toContain('Bee');
  });

  it('finds where a quest goes on: what is left, on the map on screen when it can', () => {
    const at = (id: string, mapId: string, x: number) => ({ id, type: 'visit', zones: [{ map: { id: mapId, name: '' }, position: { x, y: 0, z: 0 } }] });
    const task = { id: 'q', name: 'Q', objectives: [at('o1', CUSTOMS, 1), at('o2', WOODS, 2), at('o3', CUSTOMS, 3)] } as unknown as TarkovTask;
    expect(questPlace(task, new Set(), WOODS)?.objectiveId).toBe('o2');
    expect(questPlace(task, new Set(['o1']), CUSTOMS)).toMatchObject({ mapId: CUSTOMS, x: 3, objectiveId: 'o3' });
    expect(questPlace(task, new Set(['o1', 'o2', 'o3']), CUSTOMS)?.objectiveId).toBe('o1');
    expect(questPlace({ id: 'n', name: 'N', objectives: [{ id: 'x', type: 'giveItem' }] }, new Set(), CUSTOMS)).toBeNull();
  });

  it('lists every map', () => {
    expect(mapEntries().map((e) => e.label)).toContain('Streets of Tarkov');
  });
});
