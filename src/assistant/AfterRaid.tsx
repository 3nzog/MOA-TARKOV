// The assistant right after a raid: how it went as far as the logs tell, the
// quest places you passed by (did you do them?), what is cooking in the
// hideout, and the day so far.
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, CheckCircle, Hammer, PlusCircle, Skull, XCircle } from '@phosphor-icons/react';
import { useNow } from '../hooks/useNow';
import { useHideoutTimers } from '../hideout/timers';
import { clock } from '../map/raidDuration';
import { formatDuration } from '../planner/names';
import { useScavState, type ScavWait } from '../scav/scavTimer';
import { computeStats, type RaidHistory, type RaidRecord, type RaidSide } from '../state/raidHistory';
import { Button, SectionLabel } from '../ui';
import type { Assistant } from './useAssistant';

interface Props {
  assistant: Assistant;
  raid: RaidRecord;
  mapName: string;
  side: RaidSide | null;
  history: RaidHistory;
  scav: ScavWait;
  questName: (id: string) => string | null;
  objectiveName: (id: string) => string;
  /** Whether the objective still counts: its quest is open and it is not ticked. */
  stillOpen: (id: string) => boolean;
  onNext: () => void;
}

/** Quests the game reported during the raid (and right after it: hand-ins count too). */
const AFTER_END_MS = 10 * 60_000;

const startOfDay = (now: number): number => {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

/** What is still running: the Scav's wait and the hideout. Counts on its own. */
function Waiting({ scav }: { scav: ScavWait }) {
  const { t } = useTranslation();
  const state = useScavState(scav);
  const timers = useHideoutTimers();
  const now = useNow(1000);
  const running = timers.filter((x) => x.endsAt > now).sort((a, b) => a.endsAt - b.endsAt).slice(0, 4);
  if (state.kind === 'none' && running.length === 0) return null;
  return (
    <section>
      <SectionLabel>{t('assistant.after.waiting')}</SectionLabel>
      <ul className="as-rows">
        {state.kind !== 'none' && (
          <li className={state.kind === 'ready' ? 'is-good' : undefined}>
            <Skull weight="bold" aria-hidden="true" />
            <span>{t('assistant.after.scav')}</span>
            <b className="mono">{state.kind === 'ready' ? t('assistant.after.ready') : clock(state.leftMs)}</b>
          </li>
        )}
        {running.map((x) => (
          <li key={x.id}>
            <Hammer weight="bold" aria-hidden="true" />
            <span>{x.label}</span>
            <b className="mono">{clock(x.endsAt - now)}</b>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function AfterRaid({ assistant, raid, mapName, side, history, scav, questName, objectiveName, stillOpen, onNext }: Props) {
  const { t } = useTranslation();
  const now = useNow(30_000);
  const day = startOfDay(now);
  const today = useMemo(() => computeStats(history, day), [history, day]);
  const { startedAt, endedAt } = raid;

  const quests = useMemo(() => {
    const from = startedAt ?? (endedAt ?? 0) - 60 * 60_000;
    const to = (endedAt ?? from) + AFTER_END_MS;
    return history.questEvents
      .filter((e) => e.at >= from && e.at <= to)
      .map((e) => ({ ...e, name: questName(e.templateId) }))
      .filter((e): e is typeof e & { name: string } => e.name !== null);
  }, [history.questEvents, startedAt, endedAt, questName]);

  const ago = endedAt !== null ? Math.floor((now - endedAt) / 60_000) : 0;
  const passed = assistant.log.passed.filter((id) => !assistant.log.done.includes(id) && stillOpen(id));
  const length = startedAt !== null && endedAt !== null ? formatDuration(endedAt - startedAt) : null;

  return (
    <>
      <div className="as-after">
        <strong>{mapName}</strong>
        <span>
          {[side ? t(`raidPill.${side}`) : '', length ?? '', ago > 0 ? t('assistant.after.ago', { count: ago }) : ''].filter(Boolean).join(' · ')}
        </span>
      </div>

      {quests.length > 0 && (
        <section>
          <SectionLabel count={quests.length}>{t('assistant.after.quests')}</SectionLabel>
          <ul className="as-rows">
            {quests.map((e) => (
              <li key={`${e.at}${e.templateId}${e.status}`} className={e.status === 'Finished' ? 'is-good' : e.status === 'Failed' ? 'is-bad' : undefined}>
                {e.status === 'Finished' ? <CheckCircle weight="fill" aria-hidden="true" /> : e.status === 'Failed' ? <XCircle weight="fill" aria-hidden="true" /> : <PlusCircle weight="bold" aria-hidden="true" />}
                <span>{e.name}</span>
                <small>{t(`assistant.after.${e.status}`)}</small>
              </li>
            ))}
          </ul>
        </section>
      )}

      {passed.length > 0 && (
        <section>
          <SectionLabel help={t('assistant.after.passedHelp')}>{t('assistant.after.passed')}</SectionLabel>
          <ul className="as-ask">
            {passed.map((id) => (
              <li key={id}>
                <span>{objectiveName(id)}</span>
                <Button size="sm" icon={<Check weight="bold" />} onClick={() => assistant.doneIds([id])}>
                  {t('assistant.done')}
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {quests.length === 0 && passed.length === 0 && <p className="as-muted">{t('assistant.after.nothing')}</p>}

      <Waiting scav={scav} />

      <section>
        <SectionLabel>{t('assistant.after.today')}</SectionLabel>
        <dl className="as-stats">
          <div>
            <dt>{t('assistant.after.raids')}</dt>
            <dd className="mono">{today.raids}</dd>
          </div>
          <div>
            <dt>{t('assistant.after.time')}</dt>
            <dd className="mono">{formatDuration(today.totalMs)}</dd>
          </div>
          <div>
            <dt>{t('assistant.after.finished')}</dt>
            <dd className="mono">{today.questsCompleted}</dd>
          </div>
        </dl>
      </section>

      <Button variant="primary" fullWidth onClick={onNext}>
        {t('assistant.after.next')}
      </Button>
    </>
  );
}
