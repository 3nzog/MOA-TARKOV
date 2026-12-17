// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';

const files = new Map<string, { text: string; at: number }>();
const dialog = { save: null as string | null, open: null as string | null };
const invoke = vi.fn(async (cmd: string, a?: Record<string, string>): Promise<unknown> => {
  if (cmd === 'backup_save') return void files.set(a!.name, { text: a!.text, at: Date.now() });
  if (cmd === 'backup_list') return [...files].map(([name, f]) => ({ name, at: f.at })).sort((x, y) => y.at - x.at);
  if (cmd === 'backup_read') return files.get(a!.name)!.text;
  if (cmd === 'backup_write_file') return void files.set(a!.path, { text: a!.text, at: Date.now() });
  if (cmd === 'backup_read_file') return files.get(a!.path)!.text;
  throw new Error(cmd);
});
vi.mock('@tauri-apps/api/core', () => ({ invoke: (c: string, a?: Record<string, string>) => invoke(c, a) }));
vi.mock('@tauri-apps/plugin-dialog', () => ({ save: async () => dialog.save, open: async () => dialog.open }));

import { contentsOf, dayName, makeBackup, nothingIn, openFile, parseBackup, putBack, saveToday, saveToFile } from './backup';
import { useLostProgress, type Lost } from './useBackups';
import { EMPTY_PLANNER } from '../state/planner';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const play = () => {
  localStorage.setItem('tc_local_progress_v1', JSON.stringify({ acceptedQuestIds: ['a', 'b'], completedQuestIds: ['a'], failedQuestIds: [] }));
  localStorage.setItem('tc_planner_v1', JSON.stringify({ ...EMPTY_PLANNER, stationLevels: { s: 2 }, collected: { i: 3 }, keysOwned: ['k'] }));
  localStorage.setItem('tc_raid_history_v1', JSON.stringify({ raids: [{ location: 'bigmap', startedAt: 1_790_000_000_000, endedAt: 1_790_000_900_000 }], questEvents: [] }));
  localStorage.setItem('tc_lang_v1', 'pt');
};

beforeEach(() => {
  localStorage.clear();
  files.clear();
  dialog.save = dialog.open = null;
  (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
});
afterEach(() => {
  delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
});

describe('a copy of the progress', () => {
  it('holds the progress and settings, never what lets someone into this PC', () => {
    play();
    const secrets = { tc_link_v1: 'x', tc_phone_v1: 'x', tc_tracker_v1: 'x', tc_install_id_v1: 'x', tc_squad_identity_v1: 'x', tc_party_last_host_v1: 'x' };
    for (const [k, v] of Object.entries(secrets)) localStorage.setItem(k, v);
    const b = makeBackup('0.11.1', 5);
    expect(contentsOf(b)).toEqual({ quests: 2, stations: 1, items: 3, keys: 1, raids: 1 });
    for (const k of Object.keys(secrets)) expect(b.data).not.toHaveProperty(k);
  });

  it('comes back exactly, and takes away what was not in it', () => {
    play();
    const b = parseBackup(JSON.stringify(makeBackup('0.11.1', 5)))!;
    const before = { ...localStorage } as Record<string, string>;
    localStorage.setItem('tc_local_progress_v1', '{}');
    localStorage.setItem('tc_custom_pois_v1', '[1]');
    localStorage.setItem('tc_install_id_v1', 'mine');
    putBack(b);
    expect({ ...localStorage }).toEqual({ ...before, tc_install_id_v1: 'mine' });
  });

  it('refuses any other file, and ignores keys it does not know', () => {
    for (const text of ['', 'null', '[]', '{"app":"other"}', '{"app":"tarkov-moa","format":2,"at":1,"data":{}}', '{"app":"tarkov-moa","format":1,"at":1}']) {
      expect(parseBackup(text)).toBeNull();
    }
    const b = parseBackup('{"app":"tarkov-moa","format":1,"at":1,"data":{"tc_lang_v1":"pt","tc_link_v1":"x","tc_rail_side":4}}');
    expect(b?.data).toEqual({ tc_lang_v1: 'pt' });
  });

  it('is made once a day, and not of an empty app', async () => {
    localStorage.setItem('tc_lang_v1', 'pt');
    expect(await saveToday('1')).toBe(false);
    play();
    expect(await saveToday('1')).toBe(true);
    expect(await saveToday('1')).toBe(true);
    expect([...files.keys()]).toEqual([dayName()]);
  });

  it('goes to a file and comes back from one; giving up is not an error', async () => {
    play();
    expect(await saveToFile('1', 't')).toBe(false);
    dialog.save = 'C:\\x.json';
    expect(await saveToFile('1', 't')).toBe(true);
    expect(await openFile('t')).toBeUndefined();
    dialog.open = 'C:\\x.json';
    expect(contentsOf((await openFile('t'))!).quests).toBe(2);
    files.set('C:\\x.json', { text: 'a photo', at: 1 });
    expect(await openFile('t')).toBeNull();
  });
});

describe('an app that opens with nothing', () => {
  let root: Root;
  let lost: Lost;
  function Probe({ empty }: { empty: boolean }) {
    const [l] = useLostProgress(empty);
    useEffect(() => {
      lost = l;
    }, [l]);
    return null;
  }
  const start = async (empty: boolean) => {
    root = createRoot(document.createElement('div'));
    await act(async () => root.render(<Probe empty={empty} />));
  };
  afterEach(() => act(() => root.unmount()));

  it('offers the newest copy with something in it', async () => {
    play();
    files.set('2026-12-15', { text: JSON.stringify(makeBackup('1', 15)), at: 15 });
    localStorage.clear();
    files.set('2026-12-16', { text: JSON.stringify(makeBackup('1', 16)), at: 16 });
    files.set('2026-12-17', { text: '{half', at: 17 });
    await start(true);
    expect(lost).toMatchObject({ state: 'found', copy: { at: 15 } });
    expect(nothingIn(contentsOf((lost as { copy: ReturnType<typeof makeBackup> }).copy))).toBe(false);
  });

  it('says nothing on a first run or when there is progress', async () => {
    await start(true);
    expect(lost.state).toBe('none');
    act(() => root.unmount());
    play();
    files.set('2026-12-15', { text: JSON.stringify(makeBackup('1', 15)), at: 15 });
    await start(false);
    expect(lost.state).toBe('none');
  });
});
