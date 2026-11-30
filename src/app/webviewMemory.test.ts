import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const invoke = vi.fn(() => Promise.resolve());
vi.mock('@tauri-apps/api/core', () => ({ invoke: (...a: unknown[]) => invoke(...(a as [])) }));

import { resetWebviewMemory, setWebviewMemoryLow } from './webviewMemory';

describe('WebView2 memory while hidden', () => {
  beforeEach(() => {
    (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
    resetWebviewMemory();
    invoke.mockClear();
  });
  afterEach(() => {
    delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
  });

  it('tells the app once per change', () => {
    setWebviewMemoryLow(true);
    setWebviewMemoryLow(true);
    setWebviewMemoryLow(false);
    setWebviewMemoryLow(false);
    setWebviewMemoryLow(true);
    expect(invoke.mock.calls).toEqual([
      ['webview_memory', { low: true }],
      ['webview_memory', { low: false }],
      ['webview_memory', { low: true }],
    ]);
  });

  it('does nothing outside the app', () => {
    delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
    setWebviewMemoryLow(true);
    expect(invoke).not.toHaveBeenCalled();
  });
});
