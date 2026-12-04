import { describe, expect, it } from 'vitest';
import {
  DEFAULT_APPEARANCE,
  applyAppearance,
  darken,
  inkFor,
  migrateToThermal,
  migrateToGraphite,
  accentLight,
  contrast,
  loadAppearance,
  APPEARANCE_KEY,
  THERMAL_LOOK_KEY,
  GRAPHITE_LOOK_KEY,
  normalizeAppearance,
} from './appearance';
import { ARROW_SYMBOL, knownSymbol, markerHtml, symbolSvg } from '../squad/symbols';

describe('normalizeAppearance', () => {
  it('fills in defaults for nothing saved', () => {
    expect(normalizeAppearance(null)).toEqual(DEFAULT_APPEARANCE);
  });

  it('clamps out-of-range numbers and drops bad values', () => {
    const a = normalizeAppearance({
      theme: 'neon',
      accent: 'red',
      glass: { blur: 400, opacity: -1, tint: '#ABCDEF' },
      fontScale: 9,
      density: 'huge',
      markerScale: 0,
    });
    expect(a.theme).toBe('dark');
    expect(a.accent).toBe(DEFAULT_APPEARANCE.accent);
    expect(a.glass.blur).toBe(40);
    expect(a.glass.opacity).toBe(0.15);
    expect(a.glass.tint).toBe('#abcdef');
    expect(a.glass.saturation).toBe(DEFAULT_APPEARANCE.glass.saturation);
    expect(a.fontScale).toBe(1.3);
    expect(a.density).toBe('normal');
    expect(a.markerScale).toBe(0.6);
  });
});

describe('colour helpers', () => {
  it('picks dark ink on light accents and white on dark ones', () => {
    expect(inkFor('#7fd6ac')).toBe('#10140f');
    expect(inkFor('#1a1c17')).toBe('#ffffff');
  });

  it('darkens like color-mix with black', () => {
    expect(darken('#ffffff', 0.5)).toBe('#808080');
    expect(darken('#7fd6ac', 1)).toBe('#7fd6ac');
  });
});

describe('applyAppearance', () => {
  it('writes the custom properties and data attributes', () => {
    const el = document.createElement('div');
    applyAppearance({ ...DEFAULT_APPEARANCE, theme: 'light', viewCone: false, animations: false }, el);
    expect(el.style.getPropertyValue('--accent-base')).toBe(DEFAULT_APPEARANCE.accent);
    expect(el.style.getPropertyValue('--glass-blur')).toBe(`${DEFAULT_APPEARANCE.glass.blur}px`);
    expect(el.dataset.theme).toBe('light');
    expect(el.dataset.cone).toBe('off');
    expect(el.dataset.motion).toBe('off');
  });
});

describe('player symbols', () => {
  it('accepts known ids and the arrow, rejects the rest', () => {
    expect(knownSymbol('skull')).toBe('skull');
    expect(knownSymbol(ARROW_SYMBOL)).toBe(ARROW_SYMBOL);
    expect(knownSymbol('<img onerror=x>')).toBeNull();
    expect(knownSymbol(42)).toBeNull();
  });

  it('draws a symbol disc with a turning cone, or the classic arrow', () => {
    const withSymbol = markerHtml('skull', '#E09B4C');
    expect(withSymbol).toContain('tc-mk__disc');
    expect(withSymbol).toContain('tc-mk__pointer');
    expect(withSymbol).toContain('tc-mk__cone');
    expect(withSymbol).toContain('--c:#E09B4C');
    const arrow = markerHtml(ARROW_SYMBOL, '#fff');
    expect(arrow).toContain('tc-mk__arrow');
    expect(arrow).not.toContain('tc-mk__disc');
    expect(symbolSvg(ARROW_SYMBOL)).toBeNull();
  });
});

describe('moving to the thermal design', () => {
  it('moves a save still on the old default accent to the thermal one, once', () => {
    const old = normalizeAppearance({ accent: '#7fd6ac' });
    expect(migrateToThermal(old, false).accent).toBe(DEFAULT_APPEARANCE.accent);
    expect(migrateToThermal(old, true).accent).toBe('#7fd6ac');
  });

  it('keeps an accent picked by hand', () => {
    expect(migrateToThermal(normalizeAppearance({ accent: '#c9a86a' }), false).accent).toBe('#c9a86a');
  });

  it('brass is the default (GRAPHITE)', () => {
    expect(DEFAULT_APPEARANCE.accent).toBe('#c9a86a');
  });
});

describe('moving to the GRAPHITE design', () => {
  it('moves a save still on the THERMAL default to brass, once', () => {
    const old = normalizeAppearance({ accent: '#ff7a2f' });
    expect(migrateToGraphite(old, false).accent).toBe('#c9a86a');
    expect(migrateToGraphite(old, true).accent).toBe('#ff7a2f');
    expect(migrateToGraphite(normalizeAppearance({ accent: '#a593ec' }), false).accent).toBe('#a593ec');
  });

  it('loadAppearance runs both moves once and saves the result', () => {
    localStorage.clear();
    localStorage.setItem(APPEARANCE_KEY, JSON.stringify({ ...DEFAULT_APPEARANCE, accent: '#ff7a2f' }));
    expect(loadAppearance().accent).toBe('#c9a86a');
    expect(localStorage.getItem(GRAPHITE_LOOK_KEY)).toBe('1');
    expect(JSON.parse(localStorage.getItem(APPEARANCE_KEY)!).accent).toBe('#c9a86a');
    // Heat picked again by hand after the move stays.
    localStorage.setItem(APPEARANCE_KEY, JSON.stringify({ ...DEFAULT_APPEARANCE, accent: '#ff7a2f' }));
    expect(loadAppearance().accent).toBe('#ff7a2f');
  });

  it('the ink is the one with more contrast', () => {
    expect(inkFor('#a593ec')).toBe('#10140f');
    expect(contrast(inkFor('#a593ec'), '#a593ec')).toBeGreaterThan(7);
    expect(inkFor('#ec6a6a')).toBe('#10140f');
    expect(contrast(inkFor('#ec6a6a'), '#ec6a6a')).toBeGreaterThan(6);
    expect(inkFor('#c9a86a')).toBe('#10140f');
  });

  it('the light-theme accent reaches 4.5:1 on paper', () => {
    expect(accentLight('#c9a86a')).toBe('#796540');
    expect(accentLight('#e9ece4')).toBe('#1c1b19');
    for (const hex of ['#c9a86a', '#ff7a2f', '#7fd6ac', '#7cb8f2', '#a593ec', '#e58fb0', '#efa45a', '#ec6a6a']) {
      const c = accentLight(hex);
      expect(contrast(c, '#ffffff')).toBeGreaterThanOrEqual(4.5);
      expect(contrast(c, '#f4f2ef')).toBeGreaterThanOrEqual(4.5);
      expect(contrast(c, inkFor(c))).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('writes the light accent and the glass mode', () => {
    const el = document.createElement('div');
    applyAppearance({ ...DEFAULT_APPEARANCE, glass: { ...DEFAULT_APPEARANCE.glass, opacity: 0.95 } }, el);
    expect(el.style.getPropertyValue('--accent-light')).toBe('#796540');
    expect(el.dataset.glass).toBe('solid');
    applyAppearance(DEFAULT_APPEARANCE, el);
    expect(el.dataset.glass).toBe('glass');
  });
});

describe('loadAppearance and the thermal move', () => {
  it('saves the moved accent at once, so a second read keeps it', () => {
    localStorage.clear();
    localStorage.setItem(APPEARANCE_KEY, JSON.stringify({ ...DEFAULT_APPEARANCE, accent: '#7fd6ac' }));
    expect(loadAppearance().accent).toBe(DEFAULT_APPEARANCE.accent);
    expect(loadAppearance().accent).toBe(DEFAULT_APPEARANCE.accent);
    expect(localStorage.getItem(THERMAL_LOOK_KEY)).toBe('1');
  });

  it('after the move, the old accent picked again by hand stays', () => {
    localStorage.clear();
    localStorage.setItem(THERMAL_LOOK_KEY, '1');
    localStorage.setItem(APPEARANCE_KEY, JSON.stringify({ ...DEFAULT_APPEARANCE, accent: '#7fd6ac' }));
    expect(loadAppearance().accent).toBe('#7fd6ac');
  });
});
