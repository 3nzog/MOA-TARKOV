// The assistant's sentences: the same facts written for the screen (short) and
// for the voice (no symbols, no abbreviations).
import type { TFunction } from 'i18next';
import { stopDetail, stopTitle } from '../route/describe';
import type { RouteStop } from '../route/plan';
import type { Line } from './coach';
import { roundMetres, sideOf } from '../map/direction';
import type { Aim } from './guide';

export const minutesOf = (seconds: number): number => Math.max(1, Math.round(seconds / 60));

/** "180 m · 1 min". */
export const farText = (a: Aim, t: TFunction): string => `${t('assistant.metres', { n: roundMetres(a.metres) })} · ${t('assistant.minutes', { n: minutesOf(a.seconds) })}`;

/** "à direita · andar de cima"; empty when the screenshot is too old to say. */
export function sideText(a: Aim, t: TFunction): string {
  return [a.turn === null ? '' : t(`assistant.side.${sideOf(a.turn)}`), a.climb ? t(`assistant.climb.${a.climb}`) : ''].filter(Boolean).join(' · ');
}

/** What to do at a stop: its objectives' own text, or what is there to take. */
export function stopWork(s: RouteStop, t: TFunction, names: Record<string, string>): string[] {
  if (s.info) return [stopDetail(s, t, names)].filter(Boolean);
  return s.items.map((i) => i.objective.description ?? '').filter(Boolean);
}

function spokenPlace(a: Aim | null, t: TFunction): string {
  if (!a) return '';
  return [t('assistant.say.metres', { count: roundMetres(a.metres) }), a.turn === null ? '' : t(`assistant.side.${sideOf(a.turn)}`), a.climb ? t(`assistant.climb.${a.climb}`) : '']
    .filter(Boolean)
    .join(', ');
}

/** "Next: Name. ." (nothing known about the way) → "Next: Name." */
const tidy = (s: string): string => s.replace(/([.。])(\s*[.。])+/g, '$1').trim();

/** One line for the voice. */
export function spoken(l: Line, t: TFunction): string {
  switch (l.kind) {
    case 'here':
      return t('assistant.say.here', { name: stopTitle(l.stop, t) });
    case 'next':
      return tidy(t('assistant.say.next', { name: stopTitle(l.step.stop, t), where: spokenPlace(l.step.aim, t) }));
    case 'exit':
      return tidy(t('assistant.say.exit', { name: l.exit.exit.label, where: spokenPlace(l.exit.aim, t) }));
    case 'hot':
      return t('assistant.say.hot', { what: t(`route.hot.${l.heat}`) });
    case 'time':
      return t('assistant.say.time', { count: l.minutes });
    case 'soon':
      return l.exit?.aim ? t('assistant.say.soon', { name: l.exit.exit.label, count: minutesOf(l.exit.aim.seconds) }) : t('assistant.say.soonPlain');
    case 'leave':
      return l.exit?.aim ? t('assistant.say.leave', { name: l.exit.exit.label, count: minutesOf(l.exit.aim.seconds) }) : t('assistant.say.leavePlain');
    case 'lastMinutes':
      return t('assistant.say.lastMinutes');
  }
}
