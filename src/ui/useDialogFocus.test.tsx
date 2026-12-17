import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { DEFAULT_HOTKEYS, useHotkeys, type HotkeyAction } from '../app/useHotkeys';
import { dialogOpen, useDialogFocus } from './useDialogFocus';

function Dialog({ onClose, name }: { onClose: () => void; name: string }) {
  const card = useRef<HTMLDivElement | null>(null);
  useDialogFocus(card, onClose);
  return (
    <div ref={card} tabIndex={-1} data-name={name}>
      <input aria-label={name} />
    </div>
  );
}

const press = (init: KeyboardEventInit) => act(() => void (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })));

describe('dialogs and keys', () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    localStorage.clear();
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  it('Esc closes only the dialog on top', () => {
    const under = vi.fn();
    const over = vi.fn();
    act(() => root.render(<Dialog name="a" onClose={under} />));
    expect(dialogOpen()).toBe(true);
    act(() => root.render(<><Dialog name="a" onClose={under} /><Dialog name="b" onClose={over} /></>));
    press({ key: 'Escape' });
    expect([under.mock.calls.length, over.mock.calls.length]).toEqual([0, 1]);
    act(() => root.render(<Dialog name="a" onClose={under} />));
    press({ key: 'Escape' });
    expect(under).toHaveBeenCalledTimes(1);
    act(() => root.render(null));
    expect(dialogOpen()).toBe(false);
  });

  it('the search opens while typing in a field; a plain key is only typed', () => {
    localStorage.setItem('tc_hotkeys_v1', JSON.stringify({ ...DEFAULT_HOTKEYS, quests: 'Q' }));
    const on = Object.fromEntries(Object.keys(DEFAULT_HOTKEYS).map((k) => [k, vi.fn()])) as unknown as Record<HotkeyAction, () => void>;
    function Field() {
      useHotkeys(on);
      return <input id="field" />;
    }
    act(() => root.render(<Field />));
    document.getElementById('field')!.focus();
    press({ key: 'k', code: 'KeyK', ctrlKey: true });
    press({ key: 'q', code: 'KeyQ' });
    expect(on.palette).toHaveBeenCalledTimes(1);
    expect(on.quests).not.toHaveBeenCalled();
    (document.activeElement as HTMLElement).blur();
    press({ key: 'q', code: 'KeyQ' });
    expect(on.quests).toHaveBeenCalledTimes(1);
  });
});
