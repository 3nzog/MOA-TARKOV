import { describe, expect, it } from 'vitest';
import { introMode } from './introMode';

const base = { intro: true, animations: true, reducedMotion: false, hidden: false, inTray: false };

describe('when the opening plays', () => {
  it('plays by default', () => {
    expect(introMode(base)).toBe('play');
  });

  it('never when turned off, with animations off, hidden, or started in the tray', () => {
    expect(introMode({ ...base, intro: false })).toBe('none');
    expect(introMode({ ...base, animations: false })).toBe('none');
    expect(introMode({ ...base, hidden: true })).toBe('none');
    expect(introMode({ ...base, inTray: true })).toBe('none');
  });

  it('a still frame with reduced motion', () => {
    expect(introMode({ ...base, reducedMotion: true })).toBe('static');
    expect(introMode({ ...base, reducedMotion: true, inTray: true })).toBe('none');
  });
});
