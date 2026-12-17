// Speaks for the assistant during a raid. Draws nothing: it watches the facts
// and the clock, and says what coach.ts decides is worth saying.
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { answerPrint, clockLines, isUrgent, newMemory, TWICE_MS, type CoachMemory, type Line } from './coach';
import { guideAt, type GuideFacts } from './guide';
import { hush, speak } from './voice';
import { spoken } from './words';

/** A screenshot plans the route again: the answer waits for it. */
const REPLAN_MS = 1300;
/** A raid that has been on for longer is not "just started" (the app was opened in the middle of it). */
const STARTED_MS = 2 * 60_000;

export default function AssistantVoice({ facts, mapName, quests }: { facts: GuideFacts; mapName: string; quests: number }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { startedAt } = facts;
  const latest = useRef({ facts, t, lang, mapName, quests });
  useEffect(() => {
    latest.current = { facts, t, lang, mapName, quests };
  });
  const memory = useRef<{ raid: number; m: CoachMemory }>({ raid: startedAt, m: newMemory() });

  useEffect(() => {
    const say = (lines: Line[]) => {
      if (lines.length === 0) return;
      const { t: tr, lang: l } = latest.current;
      speak(lines.map((x) => spoken(x, tr)).join(' '), l, { urgent: lines.some(isUrgent) });
    };

    memory.current = { raid: startedAt, m: newMemory() };
    const timers: number[] = [];
    if (Date.now() - startedAt < STARTED_MS) {
      timers.push(
        window.setTimeout(() => {
          const { facts: f, t: tr, lang: l, mapName: map, quests: count } = latest.current;
          const minutes = f.endsAt === null ? null : Math.round((f.endsAt - Date.now()) / 60_000);
          speak(
            [
              minutes === null ? tr('assistant.say.startScav', { map }) : tr('assistant.say.start', { map, count: minutes }),
              count > 0 && minutes !== null ? tr('assistant.say.startQuests', { count }) : '',
              f.pos ? '' : tr('assistant.say.startPrint'),
            ]
              .filter(Boolean)
              .join(' '),
            l,
          );
        }, 3000),
      );
    }
    timers.push(
      window.setInterval(() => {
        const { facts: f } = latest.current;
        const now = Date.now();
        const { lines, memory: m } = clockLines(guideAt(f, now), memory.current.m, now, f.endsAt);
        memory.current.m = m;
        say(lines);
      }, 1000),
    );
    return () => {
      timers.forEach((id) => window.clearInterval(id));
      hush();
    };
  }, [startedAt]);

  // A new screenshot: the answer, once the route has been worked out from it.
  const print = facts.pos?.ts ?? null;
  const seen = useRef(print);
  useEffect(() => {
    const before = seen.current;
    if (print === null || print === before) return;
    seen.current = print;
    const twice = before !== null && print - before <= TWICE_MS;
    const id = window.setTimeout(() => {
      const { facts: f, t: tr, lang: l } = latest.current;
      const now = Date.now();
      const { lines, memory: m } = answerPrint(guideAt(f, now), memory.current.m, now, f.endsAt, twice);
      memory.current.m = m;
      if (lines.length > 0) speak(lines.map((x) => spoken(x, tr)).join(' '), l);
    }, REPLAN_MS);
    return () => window.clearTimeout(id);
  }, [print]);

  return null;
}
