import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

const KEY = 'tc_price_log_v1';
const SEC = 1000;
const MIN = 60 * SEC;
const T0 = Date.parse('2026-12-04T12:00:00Z');

describe('when the price recorder reads the items file', () => {
  let root: Root;
  let reads: number;
  let failing: boolean;
  let usePriceRecorder: (enabled: boolean) => void;
  let nextCheckIn: (lastCheck: number | null, now: number, lastTry?: number | null) => number;
  let EVERY_MS: number;

  function Recorder({ on }: { on: boolean }) {
    usePriceRecorder(on);
    return null;
  }
  const show = (on: boolean) => act(() => root.render(<Recorder on={on} />));
  const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

  // The module keeps its log and its last try at module level: each case gets
  // it fresh, over what the storage holds then.
  async function load(stored?: { lastCheck: number }) {
    if (stored) localStorage.setItem(KEY, JSON.stringify({ watch: [], samples: {}, etag: null, ...stored }));
    vi.resetModules();
    ({ usePriceRecorder, nextCheckIn, EVERY_MS } = await import('./priceLog'));
  }

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    vi.useFakeTimers({ now: T0 });
    localStorage.removeItem(KEY);
    reads = 0;
    failing = false;
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.stubGlobal('fetch', async () => {
      reads += 1;
      if (failing) throw new Error('offline');
      return {
        status: 200,
        ok: true,
        headers: new Headers({ etag: 'W/"abc"' }),
        json: async () => ({ data: { items: {} } }),
      } as unknown as Response;
    });
    root = createRoot(document.createElement('div'));
  });
  afterEach(() => {
    act(() => root.unmount());
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    localStorage.removeItem(KEY);
  });

  it('is due an hour after the last read or try, and not held off by a clock turned back', async () => {
    await load();
    expect(EVERY_MS).toBe(60 * MIN);
    expect(nextCheckIn(null, T0)).toBe(0);
    expect(nextCheckIn(T0 - 20 * MIN, T0)).toBe(40 * MIN);
    expect(nextCheckIn(T0 - 61 * MIN, T0)).toBe(0);
    expect(nextCheckIn(T0 - 61 * MIN, T0, T0 - 5 * MIN)).toBe(55 * MIN);
    expect(nextCheckIn(T0 + 3 * 60 * MIN, T0)).toBe(0);
  });

  it('first reads shortly after start, then once an hour', async () => {
    await load();
    show(true);
    await advance(44 * SEC);
    expect(reads).toBe(0);
    await advance(1 * SEC);
    expect(reads).toBe(1);
    await advance(59 * MIN);
    expect(reads).toBe(1);
    await advance(1 * MIN);
    expect(reads).toBe(2);
    await advance(60 * MIN);
    expect(reads).toBe(3);
  });

  it('does not read at start when the last read is less than an hour old', async () => {
    await load({ lastCheck: T0 - 20 * MIN });
    show(true);
    await advance(40 * MIN - 1 * SEC);
    expect(reads).toBe(0);
    await advance(1 * SEC);
    expect(reads).toBe(1);
  });

  it('never reads during a raid, and a raid does not bring the next read forward', async () => {
    await load();
    show(false);
    await advance(2 * 60 * MIN);
    expect(reads).toBe(0);
    show(true); // the raid ended
    await advance(45 * SEC);
    expect(reads).toBe(1);
    show(false); // the next raid starts
    await advance(10 * MIN);
    show(true); // and ends
    await advance(45 * SEC);
    expect(reads).toBe(1);
    await advance(60 * MIN - 10 * MIN - 45 * SEC);
    expect(reads).toBe(2);
  });

  it('tries again an hour after a failed read, also across a raid', async () => {
    failing = true;
    await load();
    show(true);
    await advance(45 * SEC);
    expect(reads).toBe(1);
    show(false);
    show(true);
    await advance(30 * MIN);
    expect(reads).toBe(1);
    await advance(30 * MIN);
    expect(reads).toBe(2);
  });
});
