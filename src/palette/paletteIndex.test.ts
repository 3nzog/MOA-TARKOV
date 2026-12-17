import { beforeEach, describe, expect, it } from 'vitest';
import { buildIndex, groupHits, recentKeys, rememberKey, searchPalette, type PaletteEntry } from './paletteIndex';

const e = (kind: PaletteEntry['kind'], id: string, label: string, also: string[] = [], boost = 0): PaletteEntry => ({ key: `${kind}:${id}`, kind, id, label, also, boost });
const ENTRIES = [
  e('item', 'gpu', 'Placa de vídeo', ['GPU', 'Graphics card']),
  e('item', 'salewa', 'Kit de primeiros socorros Salewa', ['Salewa']),
  e('item', 'dorm303', 'Chave 303 Dorm', ['Dorm 303', 'Dorm room 303 key']),
  e('item', 'dorm314', 'Chave 314 marcada do dormitório', ['Dorm mrk.']),
  e('ammo', 'm855', '5.56x45mm M855', ['M855']),
  e('ammo', 'm855a1', '5.56x45mm M855A1', ['M855A1']),
  e('map', 'customs', 'Customs'),
  e('quest', 'q1', 'O Chantagista', ['The Extortionist', 'Skier'], 20),
  e('exit', 'zb', 'ZB-1011', ['Customs']),
  e('action', 'settings', 'Configurações'),
];
const index = buildIndex(ENTRIES);
const ids = (q: string, limit?: number) => searchPalette(index, q, limit).map((x) => x.id);

describe('searching everything', () => {
  it('finds by short name, English name, and without accents', () => {
    expect(ids('gpu')[0]).toBe('gpu');
    expect(ids('graphics')[0]).toBe('gpu');
    expect(ids('video')[0]).toBe('gpu');
    expect(ids('CONFIGURACOES')).toEqual(['settings']);
    expect(ids('extortionist')).toEqual(['q1']);
  });

  it('needs every word typed, in any order', () => {
    expect(ids('303 chave')).toEqual(['dorm303']);
    expect(ids('dorm 303')[0]).toBe('dorm303');
    expect(ids('dorm salewa')).toEqual([]);
  });

  it('puts the exact name before the ones that only start with it', () => {
    expect(ids('m855')).toEqual(['m855', 'm855a1']);
    expect(ids('customs')).toEqual(['customs', 'zb']);
  });

  it('leaves out three letters inside a longer word, unless there is nothing better', () => {
    const list = buildIndex([e('item', 'a', 'Coronha Magpul CTR'), e('item', 'b', 'Placa de vídeo', ['GPU'])]);
    expect(searchPalette(list, 'gpu').map((x) => x.id)).toEqual(['b']);
    expect(searchPalette(list, 'agp').map((x) => x.id)).toEqual(['a']);
    expect(searchPalette(list, 'magpul gpu').map((x) => x.id)).toEqual(['a']);
  });

  it('nothing typed, nothing found; and the limit holds', () => {
    expect(ids('')).toEqual([]);
    expect(ids('   ')).toEqual([]);
    expect(ids('a', 2)).toHaveLength(2);
  });

  it('is quick enough to run on every key', () => {
    const many = buildIndex(Array.from({ length: 6000 }, (_, i) => e('item', `i${i}`, `Peça de arma número ${i} do lote`, [`P${i}`, `Weapon part number ${i}`])));
    const t0 = performance.now();
    for (let i = 0; i < 10; i++) searchPalette(many, 'peca numero 5');
    expect((performance.now() - t0) / 10).toBeLessThan(60);
  });
});

describe('the groups', () => {
  it('follow the best hit, a few of each', () => {
    const hits = [...Array.from({ length: 9 }, (_, i) => e('item', `i${i}`, `I${i}`)), e('map', 'm', 'M')];
    const groups = groupHits(hits, 4);
    expect(groups.map((g) => [g.kind, g.entries.length])).toEqual([['item', 4], ['map', 1]]);
    expect(groupHits(hits.slice(0, 9), 4)[0].entries).toHaveLength(9);
  });
});

describe('the recent ones', () => {
  beforeEach(() => localStorage.clear());
  it('newest first, once each, six at most', () => {
    for (const k of ['a', 'b', 'c', 'a', 'd', 'e', 'f', 'g']) rememberKey(k);
    expect(recentKeys()).toEqual(['g', 'f', 'e', 'd', 'a', 'c']);
    localStorage.setItem('tc_palette_recent_v1', '{bad');
    expect(recentKeys()).toEqual([]);
  });
});
