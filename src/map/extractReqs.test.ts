import { describe, expect, it, vi } from 'vitest';
import type { Poi } from '../poi/types';
import { dataLabels, exitDoubt, exitReqs, exitReqsLookup, oncePerPoi } from './extractReqs';
import { extractsFromHtml, findWikiExtract, type WikiExtract } from './wikiExtracts';

const tags = (requirements: string, extra: { always?: boolean; singleUse?: boolean } = {}) =>
  exitReqs({ requirements, ...extra })?.tags.map((t) => (t.arg ? `${t.tag}:${t.arg}` : t.tag)) ?? null;

describe('what the map data says an exit needs', () => {
  const t = (key: string) => key.replace('exitReq.', '');
  const exit = (meta: Record<string, unknown>) => ({ id: 'e', category: 'extract', mapId: 'm', position: { x: 0, y: 0, z: 0 }, label: 'E', source: 'tarkov-dev', meta }) as Poi;

  it('a switch, an item, a car; nothing for an exit that asks for nothing', () => {
    expect(dataLabels(exit({ requiresSwitch: true, switches: ['ZB-013 Power Switch', null] }), t)).toEqual(['lever: ZB-013 Power Switch']);
    expect(dataLabels(exit({ requiresSwitch: true }), t)).toEqual(['lever']);
    expect(dataLabels(exit({ requiresItem: true, payName: 'Paracord', payCount: 1 }), t)).toEqual(['Paracord']);
    expect(dataLabels(exit({ requiresItem: true, payName: 'Dogtag', payCount: 3 }), t)).toEqual(['3× Dogtag']);
    expect(dataLabels(exit({ requiresItem: true }), t)).toEqual(['keyItem']);
    expect(dataLabels(exit({ isCar: true, requiresItem: true, payName: 'Roubles' }), t)).toEqual(['pay']);
    expect(dataLabels(exit({}), t)).toEqual([]);
  });
});

describe('how sure an exit is', () => {
  const doubt = (requirements: string, always?: boolean, listed = false) => {
    const reqs = exitReqs({ requirements, always });
    return reqs ? exitDoubt(reqs, listed) : 0;
  };
  it('a friendly Scav is the hardest to count on, then what you must carry; a switch is only time', () => {
    expect(doubt('Scav + PMC')).toBeGreaterThan(doubt('Green flare = Open'));
    expect(doubt('Green flare = Open')).toBeGreaterThan(doubt('No backpack equipped'));
    expect(doubt('Activate lever')).toBe(0);
    expect(doubt('-')).toBe(0);
  });
  it("one that is not always open is sure once the game's own list has it", () => {
    expect(doubt('-', false)).toBeGreaterThan(0);
    expect(doubt('-', false, true)).toBe(0);
  });
});

describe("what an exit asks for (the wiki's words, as tags)", () => {
  it('reads the climbing exits, the flares, the notes and the rest', () => {
    expect(tags('Red Rebel ice pick\nParacord\nNo armor vest equipped')).toEqual(['paracord', 'redRebel', 'noArmor']);
    expect(tags('No backpack equipped')).toEqual(['noBackpack']);
    expect(tags('Green flare = Open')).toEqual(['greenFlare']);
    expect(tags("Shoot a green flare into the sky while inside the signal flare area. If the flare doesn't reach a certain height")).toEqual(['flareZone']);
    expect(tags('Note with code word Voron')).toEqual(['codeNote:Voron']);
    expect(tags('Minefield map (Woods)')).toEqual(['minefieldMap']);
    expect(tags('Scav + PMC')).toEqual(['coop']);
    expect(tags('per player\nMaximum of 4 players')).toEqual(['pay']);
    expect(tags('Activate lever in warehouse #4 at the crane yard.')).toEqual(['lever']);
    expect(tags('1.Turn on power at the power station 2.Flush urinal 3.Swipe Object #11SR keycard')).toEqual(['power', 'lever', 'keyItem']);
    expect(tags('Something new')).toEqual(['other']);
  });

  it('nothing asked: nothing shown, unless it is not always open or works once', () => {
    expect(tags('-')).toBeNull();
    expect(tags('')).toBeNull();
    expect(tags('-', { always: false, singleUse: true })).toEqual(['notAlways', 'singleUse']);
  });

  it("reads the wiki table's requirement and availability columns by their headers", () => {
    const html = `<h2><span class="mw-headline" id="Extractions">Extractions</span></h2>
      <table>
        <tr><th>Extraction</th><th>Name</th><th>Faction</th><th>Always available</th><th>Single-Use</th><th>Requirements</th><th>Notes</th></tr>
        <tr><td></td><td>Cliff Descent</td><td>PMC</td><td>✔</td><td>✘</td><td>Red Rebel ice pick<br>Paracord</td><td></td></tr>
        <tr><td></td><td>Dorms V-Ex</td><td>PMC</td><td>✘</td><td>✔</td><td>per player</td><td></td></tr>
      </table>`;
    const rows = extractsFromHtml(html);
    expect(rows.map((r) => [r.name, r.requirements, r.always, r.singleUse])).toEqual([
      ['Cliff Descent', 'Red Rebel ice pick\nParacord', true, false],
      ['Dorms V-Ex', 'per player', false, true],
    ]);
  });
});

describe("an exit's requirements looked up on its map's table", () => {
  const rows: WikiExtract[] = [
    { name: 'Cliff Descent', images: [], requirements: 'Red Rebel ice pick\nParacord' },
    { name: 'Dorms V-Ex', images: [], requirements: 'per player', always: false },
    { name: 'Crossroads', images: [], requirements: '-' },
  ];
  // What the lookup answered before it kept anything: the row, then its tags.
  const direct = (names: string[]) => {
    const row = findWikiExtract(rows, names);
    return row ? (exitReqs(row) ?? { tags: [], text: '' }) : null;
  };

  it('answers like the row it finds, and each list of names only once', () => {
    const lookup = exitReqsLookup(rows);
    const asked = [
      ['Cliff Descent'],
      ['Спуск со скалы', 'Cliff Descent'],
      ['Dorms V-Ex', 'Cliff Descent'],
      ['Cliff Descent', 'Dorms V-Ex'],
      ['Crossroad'],
      ['ZB-1011'],
      [],
    ];
    for (const names of asked) expect(lookup(names)).toEqual(direct(names));
    // The map asks again on every render, each time with a new array.
    expect(lookup(['Cliff Descent'])).toBe(lookup(['Cliff Descent']));
    expect(lookup(['Crossroads'])).toEqual({ tags: [], text: '' });
    expect(lookup(['ZB-1011'])).toBeNull();
    // The names stay apart and in order (English first).
    expect(lookup(['Dorms V-Ex', 'Cliff Descent'])?.tags.map((x) => x.tag)).toEqual(['pay', 'notAlways']);
    expect(lookup(['Cliff Descent', 'Dorms V-Ex'])?.tags.map((x) => x.tag)).toEqual(['paracord', 'redRebel']);
    expect(lookup(['Dorms V-Ex,Cliff Descent'])).toEqual(direct(['Dorms V-Ex,Cliff Descent']));
  });

  it('keeps answering right after it forgets (many names asked)', () => {
    const lookup = exitReqsLookup(rows);
    const first = lookup(['Cliff Descent']);
    for (let i = 0; i < 600; i++) lookup([`Exit ${i}`]);
    expect(lookup(['Cliff Descent'])).toEqual(first);
    expect(lookup(['Exit 3'])).toBeNull();
  });
});

describe('an answer per POI', () => {
  const poi = (id: string, label: string): Poi => ({
    id,
    category: 'extract',
    mapId: 'map',
    position: { x: 0, y: 0, z: 0 },
    label,
    source: 'tarkov-dev',
  });

  it('works each POI out once (an empty answer too), and a reloaded POI again', () => {
    const fn = vi.fn((p: Poi) => (p.label === 'none' ? null : p.label.toUpperCase()));
    const of = oncePerPoi(fn);
    const gate = poi('a', 'Gate');
    const none = poi('b', 'none');
    expect(of(gate)).toBe('GATE');
    expect(of(gate)).toBe('GATE');
    expect(of(none)).toBeNull();
    expect(of(none)).toBeNull();
    expect(fn).toHaveBeenCalledTimes(2);
    // A language switch reloads the POIs: same id, a new name, a new answer.
    expect(of({ ...gate, label: 'Portão' })).toBe('PORTÃO');
    expect(fn).toHaveBeenCalledTimes(3);
    // Rebuilt (new wiki rows, exit names or language): worked out again.
    expect(oncePerPoi(fn)(gate)).toBe('GATE');
    expect(fn).toHaveBeenCalledTimes(4);
  });
});
