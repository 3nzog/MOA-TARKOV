import { describe, expect, it } from 'vitest';
import { followAreaFrom } from './useSettings';

describe('the area shown around you after a screenshot', () => {
  it('starts at 400 m, also for who never touched the old zoom', () => {
    expect(followAreaFrom(null, null)).toBe(400);
    expect(followAreaFrom(null, '1')).toBe(400);
    expect(followAreaFrom(null, 'x')).toBe(400);
  });

  it('turns a zoom chosen by hand into the metres it showed', () => {
    expect(followAreaFrom(null, '3')).toBe(400);
    expect(followAreaFrom(null, '4')).toBe(200);
    expect(followAreaFrom(null, '2')).toBe(850);
    expect(followAreaFrom(null, '-1')).toBe(1000);
  });

  it('keeps a saved area, within the slider', () => {
    expect(followAreaFrom('250', '4')).toBe(250);
    expect(followAreaFrom('9999', null)).toBe(1000);
    expect(followAreaFrom('0', null)).toBe(400);
  });
});
