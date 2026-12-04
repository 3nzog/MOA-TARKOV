import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The entry mounts the window's view. The minimap overlay gets its texts
// already translated from the main window, so it mounts at once; every other
// view waits for i18n (no flash of the wrong language).

const h = vi.hoisted(() => ({
  render: vi.fn(),
  setupI18n: vi.fn(() => Promise.resolve()),
}));

vi.mock('react-dom/client', () => ({ createRoot: () => ({ render: h.render }) }));
vi.mock('./i18n', () => ({ setupI18n: h.setupI18n }));
vi.mock('./Root', () => ({ default: () => null }));
vi.mock('./appearance/useAppearance', () => ({ initAppearance: () => undefined }));
vi.mock('./services/openExternal', () => ({ installExternalLinks: () => undefined }));

async function boot(search: string): Promise<void> {
  window.history.replaceState(null, '', `/${search}`);
  vi.resetModules();
  await import('./main');
}

describe('main entry', () => {
  beforeEach(() => {
    h.render.mockClear();
    h.setupI18n.mockClear();
  });
  afterEach(() => window.history.replaceState(null, '', '/'));

  it('mounts the minimap overlay at once, without setting up i18n', async () => {
    await boot('?view=minimap');
    expect(h.setupI18n).not.toHaveBeenCalled();
    expect(h.render).toHaveBeenCalledTimes(1);
  });

  for (const search of ['', '?view=phone']) {
    it(`sets up i18n before mounting (${search || 'main window'})`, async () => {
      let done: () => void = () => undefined;
      h.setupI18n.mockImplementationOnce(() => new Promise<void>((resolve) => (done = resolve)));
      await boot(search);
      expect(h.setupI18n).toHaveBeenCalledTimes(1);
      expect(h.render).not.toHaveBeenCalled();
      done();
      await vi.waitFor(() => expect(h.render).toHaveBeenCalledTimes(1));
    });
  }
});
