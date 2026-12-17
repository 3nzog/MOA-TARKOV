import { describe, expect, it } from 'vitest';
import type { TFunction } from 'i18next';
import type { RouteStop } from '../route/plan';
import { farText, sideText, spoken } from './words';

const TEXT: Record<string, string> = {
  'assistant.say.next': 'Next: {{name}}. {{where}}.',
  'assistant.say.exit': '出口は {{name}}。{{where}}。',
  'assistant.say.metres': '{{count}} metres',
  'assistant.metres': '{{n}} m',
  'assistant.minutes': '{{n}} min',
  'assistant.side.right': 'to the right',
  'assistant.climb.up': 'a floor up',
};
const t = ((key: string, o: Record<string, unknown> = {}) => (TEXT[key] ?? key).replace(/\{\{(\w+)\}\}/g, (_, k: string) => String(o[k] ?? ''))) as unknown as TFunction;
const stop = { id: 'a', x: 0, y: 0, z: 0, items: [{ task: { name: 'Delivery' } }], who: [], work: 0 } as unknown as RouteStop;
const exit = { id: 'g', label: 'Gate', x: 0, z: 0, penalty: 0 };

describe("the assistant's sentences", () => {
  const aim = { metres: 183, seconds: 70, turn: 90, climb: 'up' as const };

  it('says the way for the voice, and nothing half-finished when it does not know it', () => {
    expect(spoken({ kind: 'next', step: { stop, aim } }, t)).toBe('Next: Delivery. 180 metres, to the right, a floor up.');
    expect(spoken({ kind: 'next', step: { stop, aim: null } }, t)).toBe('Next: Delivery.');
    expect(spoken({ kind: 'exit', exit: { exit, aim: null } }, t)).toBe('出口は Gate。');
  });

  it('writes distance, time and side for the screen', () => {
    expect(farText(aim, t)).toBe('180 m · 1 min');
    expect(sideText(aim, t)).toBe('to the right · a floor up');
    expect(sideText({ ...aim, turn: null, climb: null }, t)).toBe('');
  });
});
