// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { WipeDoc } from './wipe';

const net = vi.hoisted(() => ({ fetch: vi.fn<(url: string) => Promise<unknown>>(), notify: vi.fn<(title: string, body: string, canWait?: boolean) => Promise<void>>() }));
vi.mock('../api/http', () => ({ appFetch: (url: string) => net.fetch(url) }));
vi.mock('../services/systemNotify', () => ({ systemNotify: net.notify, outOfSight: () => true }));
const t = (k: string, o?: Record<string, unknown>) => (o ? `${k}(${Object.values(o).join(',')})` : k);
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t, i18n: { language: 'en' } }) }));

import WipeChip from './WipeChip';
import { useWipe } from './useWipe';
import type { SeasonTurn } from './useSeasonTurn';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const HOUR = 3_600_000;
const kord = { season: 1, name: 'Kord Breach', start: '2026-08-03', startIs: 'done', end: '2026-12-07', endIs: 'done', source: null } as const;
const untar = {
  season: 2,
  name: 'UNTAR Control',
  start: '2026-12-24',
  startIs: 'about',
  end: null,
  endIs: null,
  source: { label: 'Nikita Buyanov (BSG)', url: 'https://x.com/nikgeneburn', date: '2026-12-15' },
} as const;
const doc = (...seasons: WipeDoc['seasons']): WipeDoc => ({ generatedAt: '2098-01-01T00:00:00.000Z', seasons });
const answer = (d: WipeDoc) => net.fetch.mockImplementation(async () => ({ ok: true, json: async () => ({ ...d, generatedAt: '2099-01-01T00:00:00.000Z' }) }));

describe('the countdown in the title bar', () => {
  let host: HTMLDivElement;
  let root: Root;
  const toast = vi.fn<(m: string) => void>();
  const chip = () => host.querySelector<HTMLButtonElement>('.wipe-chip');
  const pop = () => host.querySelector('.wipe-pop');
  function Chip({ turn }: { turn?: SeasonTurn }) {
    return <WipeChip wipe={useWipe()} turn={turn} notify={toast} />;
  }
  const mount = (turn?: Partial<SeasonTurn>) => act(async () => root.render(<Chip turn={turn as SeasonTurn | undefined} />));

  beforeEach(() => {
    vi.useFakeTimers({ now: new Date(2026, 11, 17, 23, 30).getTime() });
    localStorage.clear();
    localStorage.setItem('tc_wipe_v1', JSON.stringify(doc(kord, untar)));
    net.fetch.mockReset();
    net.fetch.mockRejectedValue(new Error('offline'));
    net.notify.mockReset();
    toast.mockReset();
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.useRealTimers();
  });

  it('says the days left, offline too, and moves by itself at midnight', async () => {
    await mount();
    expect(chip()?.textContent).toBe('wipe.in(7,~7)');
    expect(chip()?.className).toContain('is-near');
    await act(() => vi.advanceTimersByTimeAsync(HOUR));
    expect(chip()?.textContent).toBe('wipe.in(6,~6)');
    expect(toast).not.toHaveBeenCalled();
  });

  it('a click opens the details; Escape and a click elsewhere close them', async () => {
    await mount();
    expect(pop()).toBeNull();
    await act(async () => chip()!.click());
    const text = pop()!.textContent!;
    expect(text).toContain('UNTAR Control');
    expect(text).toContain('wipe.sure.about');
    expect(text).toContain('wipe.resets');
    expect(text).toContain('wipe.ended(Kord Breach,Dec 7)');
    expect(pop()!.querySelector('a')!.href).toBe('https://x.com/nikgeneburn');
    expect(chip()!.getAttribute('aria-expanded')).toBe('true');

    await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
    expect(pop()).toBeNull();
    expect(document.activeElement).toBe(chip());

    await act(async () => chip()!.click());
    await act(async () => pop()!.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })));
    expect(pop()).not.toBeNull();
    await act(async () => document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })));
    expect(pop()).toBeNull();
  });

  it('a new date from GitHub changes the count and is told once, in Windows too', async () => {
    await mount();
    answer(doc(kord, { ...untar, start: '2026-12-26', startIs: 'date' }));
    await act(() => vi.advanceTimersByTimeAsync(HOUR));
    expect(chip()?.textContent).toBe('wipe.in(8,8)');
    expect(toast).toHaveBeenCalledTimes(1);
    expect(toast.mock.calls[0][0]).toContain('wipe.news.moved(');
    expect(net.notify).toHaveBeenCalledTimes(1);
    await act(() => vi.advanceTimersByTimeAsync(3 * HOUR));
    expect(toast).toHaveBeenCalledTimes(1);
  });

  it('when the season starts it says so and counts to the next one', async () => {
    await mount();
    answer(doc(kord, { ...untar, startIs: 'done' }, { season: 3, name: null, start: '2027-05-16', startIs: 'estimate', end: null, endIs: null, source: null }));
    // Day by day: what a render sets off only runs between two acts.
    for (let d = 0; d < 7; d++) await act(() => vi.advanceTimersByTimeAsync(24 * HOUR));
    expect(toast.mock.calls.map((c) => c[0])).toContain('wipe.news.started(UNTAR Control)');
    expect(chip()?.textContent).toMatch(/^wipe\.in\(143,~143\)$/);
    expect(chip()?.className).not.toContain('is-near');
  });

  it('offers to start from zero to who still has the old progress', async () => {
    const next = { season: 3, name: null, start: '2027-05-16', startIs: 'estimate', end: null, endIs: null, source: null } as const;
    localStorage.setItem('tc_wipe_v1', JSON.stringify(doc(kord, { ...untar, startIs: 'done' }, next)));
    const open = vi.fn();
    await mount({ offer: true, asking: false, open });
    await act(async () => chip()!.click());
    const row = pop()!.querySelector('.wipe-pop__turn')!;
    expect(row.textContent).toContain('wipe.turn.offer(UNTAR Control)');
    await act(async () => row.querySelector('button')!.click());
    expect(open).toHaveBeenCalledTimes(1);
    expect(pop()).toBeNull();
  });

  it('the start is not said twice while the question about it is up', async () => {
    await mount({ offer: false, asking: true });
    answer(doc(kord, { ...untar, startIs: 'done' }, { season: 3, name: null, start: '2027-05-16', startIs: 'estimate', end: null, endIs: null, source: null }));
    await act(() => vi.advanceTimersByTimeAsync(HOUR));
    expect(toast).not.toHaveBeenCalled();
    expect(net.notify).toHaveBeenCalledWith('Tarkov MoA', 'wipe.news.started(UNTAR Control)', true);
  });

  it('the window coming back does not draw anything while the count still holds', async () => {
    let draws = 0;
    function Counted() {
      useWipe();
      draws += 1;
      return null;
    }
    await act(async () => root.render(<Counted />));
    const first = draws;
    await act(async () => window.dispatchEvent(new Event('focus')));
    expect(draws).toBe(first);
    vi.setSystemTime(new Date(2026, 11, 18, 8, 0));
    await act(async () => window.dispatchEvent(new Event('focus')));
    expect(draws).toBeGreaterThan(first);
  });

  it('shows nothing when no next wipe is known', async () => {
    localStorage.setItem('tc_wipe_v1', JSON.stringify(doc(kord)));
    await mount();
    expect(host.innerHTML).toBe('');
  });
});
