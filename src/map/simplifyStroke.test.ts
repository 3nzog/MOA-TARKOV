import { describe, expect, it } from 'vitest';
import { simplifyStroke, STROKE_MAX_POINTS } from './simplifyStroke';

describe('a pen stroke small enough to share', () => {
  it('drops points on a straight line and keeps the corners', () => {
    const line = Array.from({ length: 100 }, (_, i) => ({ x: i, z: 0 }));
    const corner = [...line, ...Array.from({ length: 100 }, (_, i) => ({ x: 99, z: i + 1 }))];
    const out = simplifyStroke(corner);
    expect(out).toEqual([
      { x: 0, z: 0 },
      { x: 99, z: 0 },
      { x: 99, z: 100 },
    ]);
  });

  it('a very long scribble fits under the relay limit', () => {
    const scribble = Array.from({ length: 4000 }, (_, i) => ({ x: Math.sin(i / 3) * 40 + i * 0.37, z: Math.cos(i / 2) * 35 }));
    const out = simplifyStroke(scribble);
    expect(out.length).toBeLessThanOrEqual(STROKE_MAX_POINTS);
    expect(JSON.stringify(out).length).toBeLessThan(60_000);
    expect(out[0]).toEqual({ x: 0, z: 35 });
  });

  it('rounds to 0.1 m and drops repeats', () => {
    expect(simplifyStroke([{ x: 1.04, z: 2.06 }, { x: 1.01, z: 2.09 }, { x: 5.55, z: 2.1 }])).toEqual([
      { x: 1, z: 2.1 },
      { x: 5.6, z: 2.1 },
    ]);
  });
});
