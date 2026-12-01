import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { accessFrom, buyable, buyStatusOnScreen, levelFor, rememberBuyStatus, screenStatus, SCREEN_KEEP_MS, type BuyData } from './buyable';
import type { ScreenText } from '../prices/scan';

const PRAPOR = 'prapor';
const SKIER = 'skier';
const data: BuyData = {
  fleaMinLevel: 15,
  traders: [
    { id: PRAPOR, levels: [[1, 0], [2, 6], [3, 21], [4, 36]] },
    { id: SKIER, levels: [[1, 1], [2, 7], [3, 22], [4, 38]] },
  ],
  buy: {
    fmj: [[PRAPOR, 1, 126, 0]],
    ps: [[PRAPOR, 3, 327, 'quest-ps']],
    gzh: [[PRAPOR, 4, 1256, 0]],
    sp: [[SKIER, 1, 146, 0]],
  },
};
const noneSaved = { levels: {}, flea: null, set: false };

describe('what you can buy', () => {
  it('estimates loyalty from the player level', () => {
    expect(levelFor([[1, 0], [2, 6], [3, 21], [4, 36]], 15)).toBe(2);
    const a = accessFrom(data, noneSaved, 15, null);
    expect(a.traderLevels).toEqual({ [PRAPOR]: 2, [SKIER]: 2 });
    expect(a.flea).toBe(true);
    expect(accessFrom(data, noneSaved, 10, null).flea).toBe(false);
    // Nothing known: open.
    expect(accessFrom(data, noneSaved, null, null)).toMatchObject({ traderLevels: null, flea: null });
  });

  it('your saved levels win over the estimate', () => {
    const a = accessFrom(data, { levels: { [PRAPOR]: 4 }, flea: false, set: true }, 15, null);
    expect(a.traderLevels![PRAPOR]).toBe(4);
    expect(a.traderLevels![SKIER]).toBe(2);
    expect(a.flea).toBe(false);
  });

  it('trader offers: loyalty and quests; the flea as the other way', () => {
    const done = new Set<string>();
    const a = accessFrom(data, noneSaved, 15, (id) => done.has(id));
    expect(buyable('fmj', data, undefined, a)).toMatchObject({ can: true, via: { kind: 'trader', trader: PRAPOR, price: 126 } });
    expect(buyable('gzh', data, { nf: true }, a)).toMatchObject({ can: false, why: { kind: 'loyalty', trader: PRAPOR, level: 4 } });
    expect(buyable('ps', data, { nf: true }, a)).toMatchObject({ can: false, why: { kind: 'loyalty', level: 3 } });
    // LL3 but the quest not done.
    const a3 = accessFrom(data, { levels: { [PRAPOR]: 3 }, flea: null, set: true }, 25, (id) => done.has(id));
    expect(buyable('ps', data, { nf: true }, a3)).toMatchObject({ can: false, why: { kind: 'quest', task: 'quest-ps' } });
    done.add('quest-ps');
    expect(buyable('ps', data, { nf: true }, a3).can).toBe(true);
    // Locked at the trader but on the flea, which is open: cheaper or not, it can be bought.
    expect(buyable('gzh', data, { a: 900 }, a)).toMatchObject({ can: true, via: { kind: 'flea', price: 900 } });
    // The flea closed (level 10): only what the trader gives.
    const a10 = accessFrom(data, noneSaved, 10, null);
    expect(buyable('gzh', data, { a: 900 }, a10)).toMatchObject({ can: false, why: { kind: 'loyalty' } });
    expect(buyable('mystery', data, { a: 900 }, a10)).toMatchObject({ can: false, why: { kind: 'flea', level: 15 } });
    expect(buyable('mystery', data, { nf: true }, a)).toMatchObject({ can: false, why: { kind: 'noFlea' } });
    expect(buyable('mystery', data, undefined, a)).toMatchObject({ can: false, why: { kind: 'notSold' } });
    // An item that opens on the flea later than the market itself.
    expect(buyable('mystery', data, { a: 50, fl: 20 }, a)).toMatchObject({ can: false, why: { kind: 'flea', level: 20 } });
  });

  it('a screenshot overrides the estimate', () => {
    const a = accessFrom(data, noneSaved, 15, null);
    expect(buyable('fmj', data, undefined, a, false)).toMatchObject({ can: false, fromScreen: true });
    expect(buyable('gzh', data, { nf: true }, a, true)).toMatchObject({ can: true, fromScreen: true });
  });
});

describe('the market screenshot', () => {
  // A real one (5.56 list, OCR of the game in Portuguese): rows say COMPRAR or FECHADO.
  const shot = JSON.parse(readFileSync('src/ballistics/fixtures/market-556.json', 'utf8')) as ScreenText;
  const names: Record<string, string> = {
    '5.56x45mm 55 HP': 'hp',
    '5.56x45mm FMJ': 'fmj',
    '5.56x45mm Mk 255 Mod (RRLP)': 'rrlp',
    '15.56x45mm M856': 'm856',
    '5,56x45mm Warrnage': 'warmage',
    '5.56x45mm M855': 'm855',
    '5.56x45mm M856A1': 'm856a1',
  };
  it('reads each row with its button', () => {
    expect(buyStatusOnScreen(shot.lines, (t) => names[t] ?? null)).toEqual({
      hp: true,
      fmj: false,
      rrlp: true,
      m856: true,
      warmage: false,
      m855: false,
      m856a1: false,
    });
  });

  it('a cartridge that several sellers list: any COMPRAR row opens it', () => {
    const line = (text: string, x: number, y: number) => ({ text, words: [{ text, x, y, w: 80, h: 14 }] });
    const lines = [line('A', 900, 230), line('FECHADO', 1740, 245), line('A', 900, 302), line('COMPRAR', 1720, 317)];
    expect(buyStatusOnScreen(lines, (t) => (t === 'A' ? 'a' : null))).toEqual({ a: true });
  });

  it('keeps what screenshots said a few days, the newest winning', () => {
    rememberBuyStatus({ a: false }, 1000);
    rememberBuyStatus({ a: true, b: false }, 2000);
    const raw = JSON.parse(localStorage.getItem('tc_ammo_buy_v1')!);
    expect(screenStatus(raw, 3000)).toEqual({ a: true, b: false });
    expect(screenStatus(raw, 2000 + SCREEN_KEEP_MS)).toEqual({});
  });
});
