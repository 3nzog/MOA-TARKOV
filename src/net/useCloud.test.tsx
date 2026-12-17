import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

const tauri = vi.hoisted(() => ({
  invoke: vi.fn<(cmd: string) => Promise<unknown>>(),
  fetch: vi.fn<(url: string, init?: RequestInit) => Promise<unknown>>(),
}));
vi.mock('@tauri-apps/api/core', () => ({ invoke: (cmd: string) => tauri.invoke(cmd) }));
// The requests themselves: what goes out, and when.
vi.mock('../api/http', () => ({ appFetch: (url: string, init?: RequestInit) => tauri.fetch(url, init) }));
vi.mock('@tauri-apps/plugin-notification', () => ({
  isPermissionGranted: async () => false,
  requestPermission: async () => 'denied',
  sendNotification: () => undefined,
}));

const SEC = 1000;
const MIN = 60 * SEC;
const COMMIT = 'a'.repeat(40);

type CloudModule = typeof import('./cloud');

describe('the group database, over time', () => {
  let cloud: CloudModule;
  let root: Root;

  const urls = () => tauri.fetch.mock.calls.map((c) => String(c[0]));
  const noticeAsks = () => urls().filter((u) => u.includes('/moa_announcements')).length;
  const heartbeats = () => tauri.fetch.mock.calls.filter((c) => String(c[0]).endsWith('/rpc/moa_heartbeat'));
  const commitAsks = () => tauri.invoke.mock.calls.filter((c) => c[0] === 'source_commit').length;
  const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

  function Cloud({ version }: { version: string | null }) {
    cloud.useCloud({ playerName: 'P', pcName: 'PC', role: 'solo', appVersion: version }, () => undefined, () => undefined, 'Tarkov MoA');
    return null;
  }
  const show = (version: string | null) => act(async () => root.render(<Cloud version={version} />));

  beforeEach(async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
    vi.useFakeTimers({ now: Date.parse('2026-12-04T12:00:00Z') });
    localStorage.clear();
    tauri.invoke.mockReset();
    tauri.invoke.mockImplementation(async (cmd) => (cmd === 'source_commit' ? COMMIT : []));
    tauri.fetch.mockReset();
    tauri.fetch.mockImplementation(async (url) =>
      String(url).includes('/moa_announcements')
        ? { ok: true, status: 200, json: async () => [] }
        : { ok: true, status: 200, text: async () => '' },
    );
    // The commit is kept at module level: a fresh module per case.
    vi.resetModules();
    cloud = await import('./cloud');
    root = createRoot(document.createElement('div'));
  });
  afterEach(() => {
    act(() => root.unmount());
    vi.useRealTimers();
    delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
  });

  it('asks for notices on start and every five minutes, not every minute', async () => {
    await show(null);
    await vi.waitFor(() => expect(noticeAsks()).toBe(1));
    await advance(MIN);
    expect(noticeAsks()).toBe(1);
    await advance(4 * MIN);
    await vi.waitFor(() => expect(noticeAsks()).toBe(2));
  });

  it('asks again when the window gets the focus, but not right after the last ask', async () => {
    await show(null);
    await vi.waitFor(() => expect(noticeAsks()).toBe(1));
    await advance(30 * SEC);
    await act(async () => window.dispatchEvent(new Event('focus')));
    await advance(0);
    expect(noticeAsks()).toBe(1);

    await advance(31 * SEC);
    await act(async () => window.dispatchEvent(new Event('focus')));
    await vi.waitFor(() => expect(noticeAsks()).toBe(2));
  });

  it('says a new version, but not that new prices came out', async () => {
    const said: string[] = [];
    let updates = 0;
    const notice = (id: number, message: string) => ({ id, message, level: 'update', version: null, created_at: '' });
    const list = [notice(9, 'Atualização nova do Tarkov MoA: chore(data): refresh tarkov.dev snapshot. Clique…')];
    tauri.fetch.mockImplementation(async (url) =>
      String(url).includes('/moa_announcements') ? { ok: true, status: 200, json: async () => [...list] } : { ok: true, status: 200, text: async () => '' },
    );
    localStorage.setItem('tc_cloud_seen_v1', '8');
    function Told() {
      cloud.useCloud({ playerName: 'P', pcName: 'PC', role: 'solo', appVersion: null }, (m) => said.push(m), () => (updates += 1), 'Tarkov MoA');
      return null;
    }
    await act(async () => root.render(<Told />));
    await vi.waitFor(() => expect(localStorage.getItem('tc_cloud_seen_v1')).toBe('9'));
    expect(said).toEqual([]);
    list.unshift(notice(10, 'Atualização nova do Tarkov MoA: Wipe countdown. Clique…'));
    await advance(5 * MIN);
    await vi.waitFor(() => expect(said).toHaveLength(1));
    expect(said[0]).toContain('Wipe countdown');
    expect(updates).toBe(1);
  });

  it('asks git for the running commit once, not on every heartbeat', async () => {
    await show('0.11.1');
    await vi.waitFor(() => expect(heartbeats()).toHaveLength(1));
    await advance(5 * MIN);
    await vi.waitFor(() => expect(heartbeats()).toHaveLength(2));
    await advance(5 * MIN);
    await vi.waitFor(() => expect(heartbeats()).toHaveLength(3));

    for (const [, init] of heartbeats()) expect(JSON.parse(String(init?.body)).p_commit).toBe(COMMIT);
    expect(commitAsks()).toBe(1);
  });

  it('asks again when there was no commit to tell', async () => {
    let commit: string | null = null;
    tauri.invoke.mockImplementation(async (cmd) => (cmd === 'source_commit' ? commit : []));
    expect(await cloud.sourceCommit()).toBeNull();
    commit = COMMIT;
    expect(await cloud.sourceCommit()).toBe(COMMIT);
    expect(await cloud.sourceCommit()).toBe(COMMIT);
    expect(commitAsks()).toBe(2);
  });
});
