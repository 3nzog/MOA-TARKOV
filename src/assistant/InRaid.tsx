// The assistant during a raid: the clock and when to leave, the one thing that
// matters now, where to go next (and what to do there), what comes after, and
// the way out.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ArrowCounterClockwise,
  Camera,
  Check,
  CrosshairSimple,
  Flag,
  HandCoins,
  MapPin,
  Path,
  SignOut,
  SkipForward,
  Warning,
} from '@phosphor-icons/react';
import { useNow } from '../hooks/useNow';
import { clock } from '../map/raidDuration';
import { stopTitle } from '../route/describe';
import type { RouteExit, RouteStop } from '../route/plan';
import type { RaidRoute } from '../route/useRaidRoute';
import type { RaidSide } from '../state/raidHistory';
import { Button, IconButton, SectionLabel, Toggle } from '../ui';
import type { Advice, GuideFacts } from './guide';
import Heading from './Heading';
import { useGuide } from './useGuide';
import type { Assistant } from './useAssistant';
import { farText, minutesOf, sideText, stopWork } from './words';

interface Props {
  assistant: Assistant;
  facts: GuideFacts;
  side: RaidSide | null;
  raidSeconds: number;
  route: RaidRoute;
  names: Record<string, string>;
  exitNote: (exitId: string) => string | null;
  /** An objective's own text, by id (for what was marked as done). */
  objectiveName: (id: string) => string;
  onShowStop: (stop: RouteStop) => void;
  onShowExit: (exit: RouteExit) => void;
}

/** The raid's clock, with how much of it is gone and where "leave" falls. Ticks on its own. */
function RaidClock({ facts, leaveAt, raidSeconds }: { facts: GuideFacts; leaveAt: number | null; raidSeconds: number }) {
  const { t } = useTranslation();
  const now = useNow(1000);
  const { startedAt, endsAt } = facts;
  const leaveIn = leaveAt === null ? null : leaveAt - now;
  const state = leaveIn === null ? 'plain' : leaveIn <= 0 ? 'leave' : leaveIn <= 3 * 60_000 ? 'soon' : 'fine';
  const gone = Math.min(1, Math.max(0, (now - startedAt) / (raidSeconds * 1000)));
  const mark = endsAt !== null && leaveAt !== null ? (leaveAt - startedAt) / (endsAt - startedAt) : null;
  return (
    <div className={`as-clock as-clock--${state}`}>
      <div className="as-clock__row">
        <strong className="as-clock__time mono">{endsAt !== null ? clock(endsAt - now) : `+${clock(now - startedAt)}`}</strong>
        <span className="as-clock__side">
          {leaveIn === null ? (
            endsAt === null ? t('assistant.clock.scav') : t('assistant.clock.left')
          ) : leaveIn <= 0 ? (
            t('assistant.clock.leaveNow')
          ) : (
            <>
              {t('assistant.clock.leaveIn')} <b className="mono">{clock(leaveIn)}</b>
            </>
          )}
        </span>
      </div>
      {endsAt !== null && (
        <div className="as-clock__bar" aria-hidden="true">
          <span className="as-clock__gone" style={{ transform: `scaleX(${gone})` }} />
          {mark !== null && mark > 0 && mark < 1 && <span className="as-clock__mark" style={{ left: `${mark * 100}%` }} />}
        </div>
      )}
    </div>
  );
}

function AdviceRow({ advice, exitName, exitMinutes, side, onLoot }: { advice: Advice; exitName: string | null; exitMinutes: number | null; side: RaidSide | null; onLoot: (() => void) | null }) {
  const { t } = useTranslation();
  const tone = advice.kind === 'leave' ? 'danger' : advice.kind === 'soon' || advice.kind === 'hot' ? 'warn' : 'info';
  const Icon = advice.kind === 'leave' || advice.kind === 'soon' ? SignOut : advice.kind === 'hot' ? Warning : advice.kind === 'done' ? Flag : advice.kind === 'nothing' ? HandCoins : Camera;
  const text =
    advice.kind === 'leave'
      ? exitName && exitMinutes !== null
        ? t('assistant.advice.leave', { name: exitName, n: exitMinutes })
        : t('assistant.advice.leavePlain')
      : advice.kind === 'soon'
        ? t('assistant.advice.soon')
        : advice.kind === 'hot'
          ? t('assistant.advice.hot', { what: t(`route.hot.${advice.heat}`) })
          : advice.kind === 'oldPrint'
            ? t('assistant.advice.oldPrint', { count: advice.minutes })
            : advice.kind === 'nothing' && side === 'scav'
              ? t('assistant.advice.scav')
              : t(`assistant.advice.${advice.kind}`);
  return (
    <div className={`as-advice as-advice--${tone}`} role={tone === 'danger' ? 'alert' : undefined}>
      <Icon weight="bold" aria-hidden="true" />
      <p>{text}</p>
      {(advice.kind === 'nothing' || advice.kind === 'done') && onLoot && (
        <Button size="sm" onClick={onLoot}>
          {t('assistant.lootRoute')}
        </Button>
      )}
    </div>
  );
}

export default function InRaid({ assistant, facts, side, raidSeconds, route, names, exitNote, objectiveName, onShowStop, onShowExit }: Props) {
  const { t } = useTranslation();
  const { guide, now } = useGuide(facts);
  const [allDone, setAllDone] = useState(false);
  if (!guide) return null;
  const { here, next, then, exit } = guide;
  const main = here ?? next?.stop ?? null;
  const mainAim = here ? null : (next?.aim ?? null);
  const own = main?.items.filter((i) => facts.own.some((s) => s.items.some((x) => x.objective.id === i.objective.id))) ?? [];
  const work = main ? stopWork(main, t, names) : [];
  const note = exit ? (exitNote(exit.exit.id) ?? exit.exit.note ?? null) : null;
  const rest = here && next ? [next, ...then].slice(0, 3) : then;
  const age = facts.pos ? Math.max(0, Math.round((now - facts.pos.ts) / 1000)) : null;
  const doneIds = assistant.log.done;

  return (
    <>
      <RaidClock facts={facts} leaveAt={guide.leaveAt} raidSeconds={raidSeconds} />

      {guide.advice.slice(0, 2).map((a) => (
        <AdviceRow
          key={a.kind}
          advice={a}
          exitName={exit?.exit.label ?? null}
          exitMinutes={exit?.aim ? minutesOf(exit.aim.seconds) : null}
          side={side}
          onLoot={
            route.on && route.goal !== 'quests'
              ? null
              : () => {
                  route.setGoal('money');
                  route.setOn(true);
                }
          }
        />
      ))}

      {main && (
        <section className={`as-now${here ? ' as-now--here' : ''}`} key={main.id} aria-label={t(here ? 'assistant.here' : 'assistant.next')}>
          <SectionLabel>{t(here ? 'assistant.here' : 'assistant.next')}</SectionLabel>
          <div className="as-now__head">
            <Heading aim={mainAim} tone={here ? 'here' : undefined}>
              {here ? <Check weight="bold" /> : <MapPin weight="bold" />}
            </Heading>
            <div className="as-now__title">
              <strong>{stopTitle(main, t)}</strong>
              {mainAim && (
                <span className="as-now__where">
                  <b className="mono">{farText(mainAim, t)}</b>
                  {sideText(mainAim, t) && <> · {sideText(mainAim, t)}</>}
                </span>
              )}
            </div>
          </div>
          {work.length > 0 && (
            <ul className="as-now__work">
              {work.slice(0, 4).map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          )}
          <div className="as-now__actions">
            {own.length > 0 && (
              <Button size="sm" variant="primary" icon={<Check weight="bold" />} onClick={() => assistant.done({ ...main, items: own })}>
                {t('assistant.done')}
              </Button>
            )}
            {!here && (
              <Button size="sm" variant="tertiary" icon={<SkipForward weight="bold" />} onClick={() => assistant.skip(main)}>
                {t('assistant.skip')}
              </Button>
            )}
            <span className="as-spacer" />
            <IconButton size="sm" icon={<CrosshairSimple weight="bold" />} label={t('assistant.showOnMap')} onClick={() => onShowStop(main)} />
          </div>
        </section>
      )}

      {rest.length > 0 && (
        <section>
          <SectionLabel>{t('assistant.then')}</SectionLabel>
          <ol className="as-then">
            {rest.map((s) => (
              <li key={s.stop.id}>
                <button type="button" onClick={() => onShowStop(s.stop)}>
                  <span>
                    {stopTitle(s.stop, t)}
                    <em>{stopWork(s.stop, t, names)[0]}</em>
                  </span>
                  {s.aim && <small className="mono">{farText(s.aim, t)}</small>}
                </button>
              </li>
            ))}
          </ol>
        </section>
      )}

      {exit && (
        <section>
          <SectionLabel>{t(facts.planExit && exit.exit.id === facts.planExit.id ? 'assistant.exitRoute' : 'assistant.exitNear')}</SectionLabel>
          <button type="button" className="as-exit" onClick={() => onShowExit(exit.exit)} title={t('assistant.showOnMap')}>
            <Heading aim={exit.aim} tone="exit">
              <SignOut weight="bold" />
            </Heading>
            <span className="as-exit__text">
              <strong>{exit.exit.label}</strong>
              {exit.aim && (
                <span className="as-now__where">
                  <b className="mono">{farText(exit.aim, t)}</b>
                  {sideText(exit.aim, t) && <> · {sideText(exit.aim, t)}</>}
                </span>
              )}
              {note && <small>{note}</small>}
            </span>
          </button>
        </section>
      )}

      <section className="as-foot">
        <label className="as-foot__route">
          <Path weight="bold" aria-hidden="true" />
          <span>{t(route.on ? 'assistant.routeOn' : 'assistant.routeOff')}</span>
          <Toggle size="sm" checked={route.on} onChange={route.setOn} label={t('assistant.routeToggle')} />
        </label>
        <p className="as-foot__print">
          <Camera weight="bold" aria-hidden="true" />
          {age === null ? t('assistant.noPrint') : age < 60 ? t('assistant.printNow') : t('assistant.printAge', { count: Math.floor(age / 60) })}
        </p>
      </section>

      {doneIds.length > 0 && (
        <section>
          <SectionLabel count={doneIds.length}>{t('assistant.doneHere')}</SectionLabel>
          <ul className="as-done">
            {(allDone ? doneIds : doneIds.slice(-3)).map((id) => (
              <li key={id}>
                <Check weight="bold" aria-hidden="true" />
                <span>{objectiveName(id)}</span>
                <IconButton size="sm" icon={<ArrowCounterClockwise weight="bold" />} label={t('assistant.undo')} onClick={() => assistant.undo(id)} />
              </li>
            ))}
          </ul>
          {doneIds.length > 3 && !allDone && (
            <Button size="sm" variant="ghost" onClick={() => setAllDone(true)}>
              {t('assistant.showAll', { count: doneIds.length })}
            </Button>
          )}
        </section>
      )}
    </>
  );
}
