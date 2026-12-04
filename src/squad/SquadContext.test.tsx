import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { AnyEnvelope } from '../../shared/squadProtocol';
import type { LocalIp } from '../net/netApi';
import { SquadProvider, type SquadApi } from './SquadContext';
import { useSquad } from './useSquad';
import { LINK_PORT } from './linkOffer';

// This PC's addresses ride along with its quests, so a squadmate can link to
// it. Looking them up runs a PowerShell on the Rust side: a player who never
// joins a party must not pay for it at every start, and one who joins later
// must still get them to the party.

const h = vi.hoisted(() => ({
  lookups: 0,
  resolveIps: null as null | ((ips: LocalIp[]) => void),
  /** What the relay received: only while the socket is open, as the real transport. */
  sent: [] as { kind: string; payload: Record<string, unknown> }[],
  open: false,
  handlers: null as null | { onStatus?: (s: string) => void; onMessage?: (env: AnyEnvelope) => void },
  link: { available: false, role: 'game', host: { hosting: true, name: 'GAME-PC' }, client: null } as Record<string, unknown>,
  t: (key: string) => key,
}));

vi.mock('../net/netApi', () => ({
  netLocalIps: () => {
    h.lookups += 1;
    return new Promise<LocalIp[]>((resolve) => (h.resolveIps = resolve));
  },
  netLog: () => undefined,
}));
vi.mock('./transport', () => ({
  SquadTransport: class {
    constructor(_url: string, handlers: typeof h.handlers) {
      h.handlers = handlers;
    }
    connect() {
      h.open = false;
    }
    send(kind: string, payload: Record<string, unknown>) {
      if (h.open) h.sent.push({ kind, payload });
    }
    close() {
      h.open = false;
    }
  },
}));
vi.mock('../link/useLink', () => ({ useLink: () => h.link }));
vi.mock('../link/linkState', () => ({ usePublishState: () => undefined, useMirroredState: () => undefined }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: h.t }) }));

const seen: { api: SquadApi | null } = { api: null };
function Probe() {
  const api = useSquad();
  useEffect(() => {
    seen.api = api;
  });
  return null;
}
const tree = () => (
  <SquadProvider>
    <Probe />
  </SquadProvider>
);

/** The relay seats this PC in a squad. */
async function joined(code: string) {
  h.open = true;
  await act(async () =>
    h.handlers?.onMessage?.({
      v: 2,
      kind: 'joined',
      from: '',
      ts: 0,
      payload: { code, selfId: 'me', colorId: 'c1', members: [{ id: 'me', name: 'Eu', colorId: 'c1', lastSeenTs: 0 }] },
    } as unknown as AnyEnvelope),
  );
}
const quests = () => h.sent.filter((m) => m.kind === 'quests').map((m) => m.payload);
const IPS: LocalIp[] = [{ ip: '26.1.2.3', kind: 'radmin', public: false }];
const WIRE_IPS = [{ ip: '26.1.2.3', kind: 'radmin' }];

describe('SquadProvider: this PC addresses', () => {
  let root: Root;
  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    h.lookups = 0;
    h.resolveIps = null;
    h.sent = [];
    h.open = false;
    h.link = { available: false, role: 'game', host: { hosting: true, name: 'GAME-PC' }, client: null };
    seen.api = null;
    root = createRoot(document.createElement('div'));
  });
  afterEach(() => {
    act(() => root.unmount());
  });

  it('are not looked up while this PC is not in a party', async () => {
    await act(async () => root.render(tree()));
    expect(seen.api?.inSquad).toBe(false);
    expect(h.lookups).toBe(0);
    // Connecting is not being in it yet.
    act(() => seen.api?.createSquad('Eu', null));
    expect(h.lookups).toBe(0);
  });

  it('joining later looks them up, and the quests go out again with them', async () => {
    await act(async () => root.render(tree()));
    act(() => seen.api?.createSquad('Eu', null));
    await joined('ABCD');
    expect(seen.api?.inSquad).toBe(true);
    expect(h.lookups).toBe(1);

    // The quests may go out before the addresses are known...
    act(() => seen.api?.broadcastQuests(['q1']));
    expect(quests().at(-1)).toEqual({ activeQuestIds: ['q1'] });
    // ...and go out again with them as soon as they are.
    await act(async () => h.resolveIps?.(IPS));
    expect(quests().at(-1)).toEqual({
      activeQuestIds: ['q1'],
      link: { port: LINK_PORT, ips: WIRE_IPS, name: 'GAME-PC' },
      pc: { name: 'GAME-PC', ips: WIRE_IPS },
    });
  });

  it('quests sent after the addresses are known carry them from the start', async () => {
    await act(async () => root.render(tree()));
    act(() => seen.api?.createSquad('Eu', null));
    await joined('ABCD');
    await act(async () => h.resolveIps?.(IPS));
    act(() => seen.api?.broadcastQuests(['q1']));
    expect(quests()).toEqual([
      { activeQuestIds: ['q1'], link: { port: LINK_PORT, ips: WIRE_IPS, name: 'GAME-PC' }, pc: { name: 'GAME-PC', ips: WIRE_IPS } },
    ]);
  });

  it('an offer that ended while out of the party never reaches the next one', async () => {
    await act(async () => root.render(tree()));
    act(() => seen.api?.createSquad('Eu', null));
    await joined('ABCD');
    await act(async () => h.resolveIps?.(IPS));
    act(() => seen.api?.leaveSquad());

    // Out of the party: this PC stops taking links. No lookup for that.
    h.link = { ...h.link, host: { hosting: false, name: 'GAME-PC' } };
    await act(async () => root.render(tree()));
    expect(h.lookups).toBe(1);

    act(() => seen.api?.createSquad('Eu', null));
    await joined('EFGH');
    expect(h.lookups).toBe(2);
    h.sent = [];
    act(() => seen.api?.broadcastQuests(['q2']));
    await act(async () => h.resolveIps?.(IPS));
    expect(quests().length).toBeGreaterThan(0);
    for (const q of quests()) {
      expect(q.link).toBeUndefined();
      expect(q.pc).toEqual({ name: 'GAME-PC', ips: WIRE_IPS });
    }
  });
});
