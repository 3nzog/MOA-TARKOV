// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

const invoke = vi.fn<(...a: unknown[]) => Promise<void>>(() => Promise.resolve());
let fire: (() => void) | null = null;
vi.mock('@tauri-apps/api/core', () => ({ invoke: (...a: unknown[]) => invoke(...a) }));
vi.mock('@tauri-apps/api/event', () => ({
  listen: (name: string, cb: () => void) => {
    if (name === 'main-close-asked') fire = cb;
    return Promise.resolve(() => {
      fire = null;
    });
  },
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

import CloseAsk from './CloseAsk';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('the close question', () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(async () => {
    (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
    invoke.mockClear();
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => root.render(<CloseAsk />));
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
  });

  const button = (label: string) =>
    [...document.querySelectorAll('button')].find((b) => b.textContent === label) as HTMLButtonElement | undefined;

  it('shows nothing until the window is asked to close', async () => {
    expect(document.body.textContent).not.toContain('titlebar.closeAsk.title');
    await act(async () => fire?.());
    expect(document.body.textContent).toContain('titlebar.closeAsk.title');
    expect(document.body.textContent).toContain('titlebar.closeAsk.body');
  });

  it('minimize hides it in the tray, close ends the app, cancel does neither', async () => {
    await act(async () => fire?.());
    await act(async () => button('titlebar.closeAsk.cancel')!.click());
    expect(invoke).not.toHaveBeenCalled();
    expect(button('titlebar.closeAsk.quit')).toBeUndefined();

    await act(async () => fire?.());
    await act(async () => button('titlebar.closeAsk.tray')!.click());
    expect(invoke).toHaveBeenLastCalledWith('main_to_tray');

    await act(async () => fire?.());
    await act(async () => button('titlebar.closeAsk.quit')!.click());
    expect(invoke).toHaveBeenLastCalledWith('app_quit');
  });
});
