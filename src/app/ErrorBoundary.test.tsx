import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

const lang = vi.hoisted(() => ({ language: 'en' as string | undefined }));
vi.mock('../i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../i18n')>()),
  i18n: {
    get language() {
      return lang.language;
    },
    resolvedLanguage: undefined,
  },
}));

import ErrorBoundary from './ErrorBoundary';

function Boom(): never {
  throw new Error('render failed');
}

describe('the main window error boundary', () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    host = document.createElement('div');
    root = createRoot(host);
    lang.language = 'en';
  });
  afterEach(() => {
    act(() => root.unmount());
    vi.restoreAllMocks();
  });

  it('shows the app while nothing is wrong', () => {
    act(() =>
      root.render(
        <ErrorBoundary>
          <p>the app</p>
        </ErrorBoundary>,
      ),
    );
    expect(host.textContent).toBe('the app');
  });

  it('turns an error into a message with a reload, not a white window', () => {
    act(() =>
      root.render(
        <ErrorBoundary>
          <Boom />
        </ErrorBoundary>,
      ),
    );
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('Something went wrong.');
    expect(host.querySelector('button')?.textContent).toBe('Reload');
    // The frame is off: the message is where the window can be dragged from.
    expect(host.querySelector('[data-tauri-drag-region]')).not.toBeNull();
    expect(console.error).toHaveBeenCalled();
  });

  it('speaks the language on screen', () => {
    lang.language = 'pt-BR';
    act(() =>
      root.render(
        <ErrorBoundary>
          <Boom />
        </ErrorBoundary>,
      ),
    );
    expect(host.textContent).toContain('Algo deu errado.');
    expect(host.querySelector('button')?.textContent).toBe('Recarregar');
  });
});
