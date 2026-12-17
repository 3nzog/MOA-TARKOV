// "New season: start from zero?" What goes, what stays, and the new
// character's faction (quests depend on it).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Chip, Modal, Segmented } from '../ui';
import type { Faction } from '../state/localProgress';
import type { SeasonTurn } from './useSeasonTurn';
import './wipe.css';

export default function StartOver({ turn }: { turn: SeasonTurn }) {
  const { t } = useTranslation();
  const [faction, setFaction] = useState<Faction | null>(turn.faction);
  const { season, saved } = turn;
  const goes = (['quests', 'stations', 'items', 'keys'] as const).filter((k) => saved[k] > 0);

  return (
    <Modal
      title={t(season ? 'wipe.turn.title' : 'wipe.turn.titleManual')}
      onClose={turn.later}
      size="sm"
      footer={
        <>
          <Button variant="tertiary" onClick={season ? turn.keep : turn.later}>
            {season ? t('wipe.turn.keep') : t('common.cancel')}
          </Button>
          <Button variant="primary" onClick={() => turn.startOver(faction)}>
            {t('wipe.turn.go')}
          </Button>
        </>
      }
    >
      <div className="start-over">
        <p>{season ? t('wipe.turn.body', { name: season.name ?? t('wipe.season', { n: season.season }) }) : t('wipe.turn.bodyManual')}</p>
        {goes.length > 0 && (
          <div className="start-over__goes">
            <span>{t('wipe.turn.goes')}</span>
            {goes.map((k) => (
              <Chip key={k} size="sm">
                {t(`wipe.turn.${k}`, { count: saved[k] })}
              </Chip>
            ))}
          </div>
        )}
        <div className="start-over__faction">
          <span>{t('wipe.turn.faction')}</span>
          <Segmented
            fullWidth
            value={faction ?? 'unknown'}
            onChange={(v) => setFaction(v === 'unknown' ? null : (v as Faction))}
            options={[
              { id: 'USEC', label: 'USEC' },
              { id: 'BEAR', label: 'BEAR' },
              { id: 'unknown', label: t('planner.profile.unknownShort') },
            ]}
          />
        </div>
        {turn.tracked && <p className="start-over__note">{t('wipe.turn.tracker')}</p>}
        <p className="start-over__note">{t('wipe.turn.stays', { where: `${t('rail.plannerTitle')} → ${t('planner.tabs.summary')}` })}</p>
      </div>
    </Modal>
  );
}
