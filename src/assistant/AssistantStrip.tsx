// The assistant in one line, over the map: for the raid, while its panel is out
// of sight (another panel open, the compact mode). Time, where to go, the exit.
import { useTranslation } from 'react-i18next';
import { Camera, Check, MapPin, SignOut } from '@phosphor-icons/react';
import { useNow } from '../hooks/useNow';
import { clock } from '../map/raidDuration';
import { roundMetres } from '../map/direction';
import { stopTitle } from '../route/describe';
import type { GuideFacts } from './guide';
import Heading from './Heading';
import { useGuide } from './useGuide';
import { minutesOf } from './words';
import './assistant.css';

function StripClock({ facts }: { facts: GuideFacts }) {
  const now = useNow(1000);
  return <>{facts.endsAt !== null ? clock(facts.endsAt - now) : `+${clock(now - facts.startedAt)}`}</>;
}

export default function AssistantStrip({ facts, onOpen }: { facts: GuideFacts; onOpen: () => void }) {
  const { t } = useTranslation();
  const { guide } = useGuide(facts);
  if (!guide) return null;
  const { here, next, exit, advice } = guide;
  const first = advice[0]?.kind;
  const state = first === 'leave' ? 'leave' : first === 'soon' ? 'soon' : 'fine';
  const showStop = state !== 'leave' && (here || next);
  return (
    <button type="button" className={`as-strip as-strip--${state}`} onClick={onOpen} title={t('assistant.open')}>
      <span className="as-strip__time mono">
        <StripClock facts={facts} />
      </span>
      {!facts.pos && (
        <span className="as-strip__part">
          <Camera weight="bold" aria-hidden="true" />
          <span>{t('assistant.strip.print')}</span>
        </span>
      )}
      {showStop && (
        <span className="as-strip__part">
          <Heading aim={here ? null : (next?.aim ?? null)} tone={here ? 'here' : undefined}>
            {here ? <Check weight="bold" /> : <MapPin weight="bold" />}
          </Heading>
          <span>{stopTitle(here ?? next!.stop, t)}</span>
          {!here && next?.aim && <b className="mono">{t('assistant.metres', { n: roundMetres(next.aim.metres) })}</b>}
        </span>
      )}
      {exit?.aim && (
        <span className="as-strip__part as-strip__part--exit">
          <Heading aim={state === 'leave' || !showStop ? exit.aim : null} tone="exit">
            <SignOut weight="bold" />
          </Heading>
          <span>{exit.exit.label}</span>
          <b className="mono">{t('assistant.minutes', { n: minutesOf(exit.aim.seconds) })}</b>
        </span>
      )}
    </button>
  );
}
