// Title-bar chip: how many days are left until the next wipe. A click opens the
// details: the date and how sure it is, what a wipe resets, and who said it.
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { ArrowSquareOut, ArrowsCounterClockwise, HourglassMedium, SealCheck, Warning } from '@phosphor-icons/react';
import { outOfSight, systemNotify } from '../services/systemNotify';
import { Button } from '../ui';
import { momentOf, type WipeNews, type WipeView } from './wipe';
import { useWipeNews, type Wipe } from './useWipe';
import type { SeasonTurn } from './useSeasonTurn';
import './wipe.css';

/** From here on the chip wears the accent: the wipe is this week. */
const NEAR_DAYS = 7;

/** "Wipe in ~7 days", in the words of how close and how sure it is. */
function chipLabel(t: TFunction, v: WipeView): string {
  if (v.due) return t('wipe.due');
  if (v.hours !== null) return t('wipe.inHours', { n: v.hours });
  if (v.days === 0) return t('wipe.today');
  if (v.days === 1 && v.certainty === 'date') return t('wipe.tomorrow');
  return t('wipe.in', { count: v.days, n: `${v.certainty === 'date' ? '' : '~'}${v.days}` });
}

interface Props {
  /** Read once for the whole app (useWipe). */
  wipe: Wipe;
  /** Starting from zero with the season; offered here to who kept the old progress. */
  turn?: SeasonTurn;
  notify?: (message: string) => void;
}

export default function WipeChip({ wipe: { view, started }, turn, notify }: Props) {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement | null>(null);
  const button = useRef<HTMLButtonElement | null>(null);
  const titleId = useId();

  const seasonName = useCallback((s: { season: number; name: string | null }) => s.name ?? t('wipe.season', { n: s.season }), [t]);
  const longDate = useCallback(
    (d: Date) => new Intl.DateTimeFormat(i18n.language, { weekday: 'long', day: 'numeric', month: 'long' }).format(d),
    [i18n.language],
  );

  useWipeNews(
    view,
    useCallback(
      (news: WipeNews, v: WipeView) => {
        const message =
          news === 'started'
            ? t('wipe.news.started', { name: seasonName(v.current ?? v) })
            : news === 'moved' || news === 'confirmed'
              ? t(`wipe.news.${news}`, { date: longDate(v.at) })
              : t(`wipe.news.${news}`, { name: seasonName(v) });
        // The question about the new character says it already.
        if (!(news === 'started' && turn?.asking)) notify?.(message);
        if (outOfSight()) void systemNotify('Tarkov MoA', message, true);
      },
      [longDate, notify, seasonName, t, turn?.asking],
    ),
  );

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!view) return null;
  const label = chipLabel(t, view);
  const near = view.due || view.days <= NEAR_DAYS;

  const shortDate = (d: Date) => new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'short' }).format(d);
  const time = new Intl.DateTimeFormat(i18n.language, { hour: '2-digit', minute: '2-digit' }).format(view.at);
  const when = view.hasTime ? t('wipe.atTime', { date: longDate(view.at), time }) : view.certainty === 'date' ? longDate(view.at) : t('wipe.around', { date: longDate(view.at) });
  const sure = view.due ? 'due' : view.certainty === 'date' ? (view.hasTime ? 'exact' : 'date') : view.certainty;
  const big = view.due
    ? { value: t('wipe.bigDue'), unit: null }
    : view.hours !== null
      ? { value: String(view.hours), unit: t('wipe.hour', { count: view.hours }) }
      : view.days === 0
        ? { value: t('wipe.bigToday'), unit: null }
        : { value: `${view.certainty === 'date' ? '' : '~'}${view.days}`, unit: t('wipe.day', { count: view.days }) };

  return (
    <div className="wipe" ref={root}>
      <button
        ref={button}
        type="button"
        className={`wipe-chip${near ? ' is-near' : ''}${open ? ' is-open' : ''}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        title={open ? undefined : when}
        onClick={() => setOpen((v) => !v)}
      >
        <HourglassMedium weight={near ? 'fill' : 'regular'} />
        <span>{label}</span>
      </button>
      {open && (
        <div className="wipe-pop" role="dialog" aria-labelledby={titleId}>
          <p className="wipe-pop__eyebrow" id={titleId}>
            {t('wipe.title')}
          </p>
          <p className={`wipe-pop__big${big.unit ? '' : ' is-words'}`}>
            <span>{big.value}</span>
            {big.unit && <small>{big.unit}</small>}
          </p>
          <p className="wipe-pop__when">{when}</p>

          {(view.last || view.current) && (
            <div className="wipe-pop__wait">
              <div className="wipe-pop__bar" role="presentation">
                <span style={{ transform: `scaleX(${view.progress.toFixed(3)})` }} />
              </div>
              <div className="wipe-pop__ends">
                <span>
                  {view.last
                    ? t('wipe.ended', { name: seasonName(view.last), date: shortDate(view.last.end) })
                    : t('wipe.running', { name: seasonName(view.current!), day: view.current!.day })}
                </span>
                <span>{shortDate(view.at)}</span>
              </div>
            </div>
          )}

          <p className="wipe-pop__season">
            <span className="wipe-pop__no">{t('wipe.season', { n: view.season })}</span>
            {view.name}
          </p>
          <ul className="wipe-pop__facts">
            <li className={sure === 'date' || sure === 'exact' ? 'is-sure' : 'is-rough'}>
              {sure === 'date' || sure === 'exact' ? <SealCheck weight="fill" /> : <Warning weight="fill" />}
              {t(`wipe.sure.${sure}`)}
            </li>
            <li>
              <ArrowsCounterClockwise weight="bold" />
              {t('wipe.resets')}
            </li>
          </ul>

          {turn?.offer && started && (
            <div className="wipe-pop__turn">
              <p>{t('wipe.turn.offer', { name: seasonName(started) })}</p>
              <Button
                size="sm"
                onClick={() => {
                  setOpen(false);
                  turn.open();
                }}
              >
                {t('wipe.turn.go')}
              </Button>
            </div>
          )}

          {view.source && (
            <p className="wipe-pop__source">
              {t('wipe.source')}{' '}
              {view.source.url ? (
                <a href={view.source.url} target="_blank" rel="noopener noreferrer">
                  {view.source.label}
                  <ArrowSquareOut weight="bold" />
                </a>
              ) : (
                view.source.label
              )}
              {view.source.date && `, ${shortDate(momentOf(view.source.date))}`}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
