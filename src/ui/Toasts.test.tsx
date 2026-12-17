import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, useEffect, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

import Toasts from './Toasts';
import { MAX_TOASTS, readingTime, useToasts, withToast, type Notify, type ToastItem } from './useToasts';

const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms));

describe('Toasts', () => {
  let host: HTMLDivElement;
  let root: Root;
  let say: Notify;
  let again: () => void;
  function Corner() {
    const { toasts, notify, dismiss } = useToasts();
    const [, setN] = useState(0);
    useEffect(() => {
      say = notify;
      again = () => setN((n) => n + 1);
    }, [notify]);
    return <Toasts toasts={toasts} onDismiss={dismiss} />;
  }
  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    vi.useFakeTimers();
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    act(() => root.render(<Corner />));
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.useRealTimers();
  });
  const shown = () => [...host.querySelectorAll('.ui-toast__msg')].map((x) => x.textContent);

  it('leaves on time even when the app renders again every second', () => {
    act(() => say('Saved'));
    for (let s = 0; s < 5; s++) {
      advance(1000);
      act(() => again());
    }
    expect(shown()).toEqual(['Saved']);
    advance(1000);
    expect(shown()).toEqual([]);
  });

  it('keeps the last three and each one leaves on its own time', () => {
    for (const m of ['one', 'two', 'three', 'four']) {
      act(() => say(m));
      advance(1000);
    }
    expect(shown()).toEqual(['two', 'three', 'four']);
    advance(3000);
    expect(shown()).toEqual(['three', 'four']);
  });

  it('one with the same key takes the place of the one before, and its time starts over', () => {
    act(() => say('10%', { key: 'download' }));
    act(() => say('Map ready'));
    advance(5000);
    act(() => say('90%', { key: 'download' }));
    expect(shown()).toEqual(['90%', 'Map ready']);
    advance(1000);
    expect(shown()).toEqual(['90%']);
    // The same sentence again is not a second one.
    act(() => say('90%', { key: 'download' }));
    advance(5999);
    expect(shown()).toEqual(['90%']);
    advance(1);
    expect(shown()).toEqual([]);
  });

  it('stays while the pointer is over it, and an error stays longer', () => {
    act(() => say('Read me'));
    const card = host.querySelector('.ui-toast')!;
    act(() => {
      card.dispatchEvent(new MouseEvent('pointerover', { bubbles: true }));
    });
    advance(60_000);
    expect(shown()).toEqual(['Read me']);
    act(() => {
      card.dispatchEvent(new MouseEvent('pointerout', { bubbles: true }));
    });
    advance(6000);
    expect(shown()).toEqual([]);

    act(() => say('It broke', { variant: 'error' }));
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('It broke');
    advance(14_000);
    expect(shown()).toEqual(['It broke']);
    act(() => host.querySelector('button')!.click());
    expect(shown()).toEqual([]);
  });

  it('gives a long sentence more time', () => {
    expect(readingTime('short', 'info')).toBe(6000);
    expect(readingTime('x'.repeat(200), 'info')).toBe(14_000);
    expect(readingTime('x'.repeat(200), 'error')).toBe(15_000);
  });

  it('never holds more than the maximum', () => {
    const item = (key: string): ToastItem => ({ key, message: key, variant: 'info', said: 1 });
    const list = ['a', 'b', 'c', 'd', 'e'].reduce<ToastItem[]>((l, k) => withToast(l, item(k)), []);
    expect(list.map((x) => x.key)).toEqual(['c', 'd', 'e']);
    expect(list).toHaveLength(MAX_TOASTS);
  });
});
