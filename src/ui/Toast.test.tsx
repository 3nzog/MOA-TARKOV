import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

import Toast from './Toast';

const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms));

describe('Toast', () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    vi.useFakeTimers();
    host = document.createElement('div');
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    vi.useRealTimers();
  });

  const show = (message: string | null, onDismiss: () => void, duration?: number) =>
    act(() => root.render(<Toast message={message} onDismiss={onDismiss} duration={duration} />));

  it('hides on time while the parent re-renders with a new onDismiss every second', () => {
    const dismissed = vi.fn();
    // The app re-renders on every screenshot, each time with a fresh inline callback.
    for (let s = 0; s < 6; s++) {
      show('Saved', () => dismissed());
      advance(1000);
    }
    expect(dismissed).toHaveBeenCalledTimes(1);
  });

  it('calls the latest onDismiss, once', () => {
    const first = vi.fn();
    const latest = vi.fn();
    show('Saved', first);
    advance(3000);
    show('Saved', latest);
    advance(2999);
    expect(latest).not.toHaveBeenCalled();
    advance(1);
    expect(first).not.toHaveBeenCalled();
    expect(latest).toHaveBeenCalledTimes(1);
    advance(10_000);
    expect(latest).toHaveBeenCalledTimes(1);
  });

  it('starts over for a new message, and stays without a duration', () => {
    const dismissed = vi.fn();
    show('One', dismissed);
    advance(4000);
    show('Two', dismissed);
    advance(4000);
    expect(dismissed).not.toHaveBeenCalled();
    expect(host.textContent).toContain('Two');
    advance(2000);
    expect(dismissed).toHaveBeenCalledTimes(1);

    const kept = vi.fn();
    show('Stays', kept, 0);
    advance(60_000);
    expect(kept).not.toHaveBeenCalled();
    show(null, kept);
    expect(host.textContent).toBe('');
  });
});
