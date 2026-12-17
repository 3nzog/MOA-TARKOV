// What the voice says, and when. A screenshot is a question ("where to?"), so
// it gets an answer; on its own the voice speaks only for the clock and for
// danger. Nothing is said twice the same way: a print on the same spot, with
// the same answer, stays quiet. Two prints in a row ask for everything.
import type { HeatKind } from '../route/heat';
import type { RouteStop } from '../route/plan';
import { roundMetres, sideOf } from '../map/direction';
import type { Aim, Guide, GuideExit, GuideStep } from './guide';

export type Line =
  | { kind: 'here'; stop: RouteStop }
  | { kind: 'next'; step: GuideStep }
  | { kind: 'exit'; exit: GuideExit }
  | { kind: 'hot'; heat: HeatKind }
  | { kind: 'time'; minutes: number }
  | { kind: 'soon'; exit: GuideExit | null }
  | { kind: 'leave'; exit: GuideExit | null }
  | { kind: 'lastMinutes' };

/** These cut in over whatever is being said. */
export const isUrgent = (l: Line): boolean => l.kind === 'leave' || l.kind === 'lastMinutes' || l.kind === 'soon';

export interface CoachMemory {
  /** What the last answer was, so the same one is not repeated. */
  answer: string;
  /** When each kind of hot place was last warned about. */
  hot: Partial<Record<HeatKind, number>>;
  /** The clock's lines, once a raid each. */
  said: string[];
}

export const newMemory = (): CoachMemory => ({ answer: '', hot: {}, said: [] });

/** Two screenshots this close together ask for everything. */
export const TWICE_MS = 5000;
const HOT_AGAIN_MS = 3 * 60_000;
const LAST_MINUTES_MS = 2 * 60_000;

const place = (a: Aim | null): string => (a ? `${roundMetres(a.metres)}|${a.turn === null ? '' : sideOf(a.turn)}|${a.climb ?? ''}` : '');

/** The answer to a new screenshot; `everything` when it was the second in a row. */
export function answerPrint(g: Guide, m: CoachMemory, now: number, endsAt: number | null, everything = false): { lines: Line[]; memory: CoachMemory } {
  const memory: CoachMemory = { ...m };
  const lines: Line[] = [];

  const hot = g.advice.find((a) => a.kind === 'hot');
  if (hot?.kind === 'hot' && now - (m.hot[hot.heat] ?? 0) >= HOT_AGAIN_MS) {
    lines.push({ kind: 'hot', heat: hot.heat });
    memory.hot = { ...m.hot, [hot.heat]: now };
  }

  const main: Line | null = g.here ? { kind: 'here', stop: g.here } : g.next ? { kind: 'next', step: g.next } : g.exit ? { kind: 'exit', exit: g.exit } : null;
  const answer = g.here ? `here|${g.here.id}` : g.next ? `next|${g.next.stop.id}|${place(g.next.aim)}` : g.exit ? `exit|${g.exit.exit.id}|${place(g.exit.aim)}` : '';
  if (main && (everything || answer !== m.answer)) lines.push(main);
  memory.answer = answer;

  if (everything) {
    if (g.exit && main?.kind !== 'exit') lines.push({ kind: 'exit', exit: g.exit });
    if (endsAt !== null && endsAt > now) lines.push({ kind: 'time', minutes: Math.max(1, Math.round((endsAt - now) / 60_000)) });
  }
  return { lines, memory };
}

/** The clock: "start heading back", "go now" and the last two minutes, each once. */
export function clockLines(g: Guide, m: CoachMemory, now: number, endsAt: number | null): { lines: Line[]; memory: CoachMemory } {
  const due: [string, Line][] = [];
  const first = g.advice[0]?.kind;
  if (endsAt !== null && endsAt > now && endsAt - now <= LAST_MINUTES_MS) due.push(['lastMinutes', { kind: 'lastMinutes' }]);
  else if (first === 'leave') due.push(['leave', { kind: 'leave', exit: g.exit }]);
  else if (first === 'soon') due.push(['soon', { kind: 'soon', exit: g.exit }]);
  const lines = due.filter(([key]) => !m.said.includes(key));
  if (lines.length === 0) return { lines: [], memory: m };
  return { lines: lines.map(([, l]) => l), memory: { ...m, said: [...m.said, ...lines.map(([k]) => k)] } };
}
