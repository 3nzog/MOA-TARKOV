import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const invoke = vi.fn<(cmd: string) => Promise<unknown>>();
const check = vi.fn<() => Promise<unknown>>();
vi.mock('@tauri-apps/api/core', () => ({ invoke: (cmd: string) => invoke(cmd) }));
vi.mock('@tauri-apps/plugin-updater', () => ({ check: () => check() }));
vi.mock('@tauri-apps/plugin-process', () => ({ relaunch: vi.fn() }));

import { checkForUpdate, updateMessage } from './updater';
import { folderError } from './eftFolder';
import en from '../i18n/locales/en.json';

const t = (key: string, opts?: Record<string, unknown>) => (opts ? `${key} ${JSON.stringify(opts)}` : key);

describe('looking for a new version', () => {
  beforeEach(() => {
    (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
    invoke.mockReset();
    check.mockReset().mockResolvedValue(null);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => {
    delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
    vi.restoreAllMocks();
  });

  it('a folder the .bat updates answers from GitHub, without asking for installers', async () => {
    invoke.mockResolvedValue({ state: 'upToDate' });
    expect(await checkForUpdate()).toEqual({ state: 'upToDate' });
    invoke.mockResolvedValue({ state: 'available', count: 2, subject: 'x', failed: null });
    expect(await checkForUpdate()).toEqual({ state: 'available', update: { kind: 'source', count: 2, subject: 'x', failed: null } });
    expect(check).not.toHaveBeenCalled();
  });

  it('no answer is not "up to date"', async () => {
    invoke.mockResolvedValue({ state: 'offline' });
    expect(await checkForUpdate()).toEqual({ state: 'offline' });
    // An installed app: the installer list did not answer.
    invoke.mockResolvedValue({ state: 'notSource' });
    check.mockRejectedValue(new Error('timeout'));
    expect(await checkForUpdate()).toEqual({ state: 'offline' });
    check.mockResolvedValue(null);
    expect(await checkForUpdate()).toEqual({ state: 'upToDate' });
  });

  it('says why a version did not build here, with a sentence for every reason', () => {
    const source = (failed: string | null) => ({ kind: 'source' as const, count: 1, subject: 'x', failed });
    expect(updateMessage(source(null), t)).toContain('settings.sourceUpdateFound');
    expect(updateMessage(source('disk'), t)).toBe('settings.buildFailed.disk');
    expect(updateMessage(source('something new'), t)).toBe('settings.buildFailed.other');
    expect(Object.keys(en.settings.buildFailed).sort()).toEqual(['blocked', 'busy', 'disk', 'memory', 'network', 'other', 'sdk']);
  });

  it('a folder error is said in the language of the app; anything else is left to the caller', () => {
    expect(folderError('root-missing', t)).toBe('errors.folder.root-missing');
    expect(folderError(new Error('logs-not-found'), t)).toBe('errors.folder.logs-not-found');
    expect(folderError('os error 5', t)).toBeNull();
    for (const code of Object.keys(en.errors.folder)) expect(folderError(code, t)).toBe(`errors.folder.${code}`);
  });
});
