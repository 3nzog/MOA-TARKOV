import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const invoke = vi.hoisted(() => vi.fn());
vi.mock('@tauri-apps/api/core', () => ({ invoke }));

const MIN = 60_000;

describe('the game language (Game.ini)', () => {
  let detectGameLang: typeof import('./index').detectGameLang;

  beforeEach(async () => {
    vi.useFakeTimers({ now: Date.parse('2026-12-04T12:00:00Z'), toFake: ['Date'] });
    invoke.mockReset();
    invoke.mockResolvedValue('po');
    // The answer is kept at module level: a fresh module per case.
    vi.resetModules();
    ({ detectGameLang } = await import('./index'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('is asked once for all the readers of one screenshot', async () => {
    const answers = await Promise.all([detectGameLang(), detectGameLang(), detectGameLang(), detectGameLang()]);
    expect(answers).toEqual(['pt', 'pt', 'pt', 'pt']);
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(invoke).toHaveBeenCalledWith('get_game_language');
  });

  it('is asked again after five minutes', async () => {
    await detectGameLang();
    vi.setSystemTime(Date.now() + 4 * MIN);
    await detectGameLang();
    expect(invoke).toHaveBeenCalledTimes(1);

    vi.setSystemTime(Date.now() + 2 * MIN);
    invoke.mockResolvedValue('en');
    expect(await detectGameLang()).toBe('en');
    expect(invoke).toHaveBeenCalledTimes(2);
  });

  it('is asked again once the window gets the focus back (the player left the game)', async () => {
    await detectGameLang();
    window.dispatchEvent(new Event('focus'));
    invoke.mockResolvedValue('ru');
    expect(await detectGameLang()).toBe('ru');
    expect(invoke).toHaveBeenCalledTimes(2);
  });

  it('a clock turned back does not keep an old answer longer', async () => {
    await detectGameLang();
    vi.setSystemTime(Date.now() - 10 * MIN);
    await detectGameLang();
    expect(invoke).toHaveBeenCalledTimes(2);
  });

  it('answers null when the game language cannot be read', async () => {
    invoke.mockRejectedValue(new Error('no Game.ini'));
    expect(await detectGameLang()).toBeNull();
  });
});
