import { describe, expect, it } from 'vitest';
import { parseNotices, parseRoster, unseen } from './cloud';

describe('the group database (Supabase)', () => {
  it('reads notices and keeps only usable ones', () => {
    const list = parseNotices([
      { id: 7, message: 'Atualização nova', level: 'update', version: 'f85e734', created_at: '2026-11-29T21:50:00Z' },
      { id: 6, message: '', level: 'info' },
      { id: 'x', message: 'no id' },
      { id: 5, message: 'Oi', level: 'weird' },
    ]);
    expect(list.map((n) => [n.id, n.level])).toEqual([
      [7, 'update'],
      [5, 'info'],
    ]);
    expect(parseNotices({})).toEqual([]);
    expect(parseNotices([{ id: 1, message: 'Atualização: \n        Group database …\n. Clique' }])[0].message).toBe('Atualização: Group database … . Clique');
  });

  it('shows each notice once, oldest first', () => {
    const list = parseNotices([
      { id: 9, message: 'c' },
      { id: 8, message: 'b' },
      { id: 7, message: 'a' },
    ]);
    expect(unseen(list, 7).map((n) => n.message)).toEqual(['b', 'c']);
    expect(unseen(list, 9)).toEqual([]);
  });

  it('reads the list of versions', () => {
    const rows = parseRoster([
      { player_name: 'Os Guri', pc_name: 'NOTDOSGURI', app_version: '0.11.1', commit_sha: 'abc', role: 'screen', last_seen: '2026-11-29T22:00:00Z', online: true, up_to_date: false },
      { player_name: null, pc_name: null, app_version: '0.11.1', role: 'nope', online: false, up_to_date: true },
    ]);
    expect(rows[0]).toMatchObject({ playerName: 'Os Guri', role: 'screen', online: true, upToDate: false });
    expect(rows[1]).toMatchObject({ playerName: '?', pcName: '?', role: null, upToDate: true });
  });
});
