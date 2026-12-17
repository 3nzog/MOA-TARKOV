import { useTranslation } from 'react-i18next';
import { Hammer, House, Scroll } from '@phosphor-icons/react';
import type { Names } from '../planner/names';
import type { ItemUse } from './itemUses';
import './prices.css';

/** What an item is still good for, as small tags: quests, hideout upgrades, crafts. `max` at most, the rest as "+N". */
export default function UseTags({ list, names, max }: { list: ItemUse[]; names: Names; max: number }) {
  const { t } = useTranslation();
  if (list.length === 0) return null;
  return (
    <span className="price-card__uses">
      {list.slice(0, max).map((u, i) =>
        u.kind === 'quest' ? (
          <span key={i} className="price-use price-use--quest" title={t('prices.use.questHint')}>
            <Scroll weight="fill" /> {names.task(u.taskId)} ×{u.count}
            {u.fir ? ` · ${t('prices.use.fir')}` : ''}
          </span>
        ) : u.kind === 'hideout' ? (
          <span key={i} className="price-use price-use--hideout" title={t('prices.use.hideoutHint')}>
            <House weight="fill" /> {names.station(u.stationId)} {u.level} ×{u.count}
            {u.fir ? ` · ${t('prices.use.fir')}` : ''}
          </span>
        ) : (
          <span key={i} className={`price-use price-use--craft${u.ready ? '' : ' is-locked'}`} title={t(u.ready ? 'prices.use.craftHint' : 'prices.use.craftLocked')}>
            <Hammer weight="fill" /> {names.station(u.stationId)} {u.level} → {names.item(u.outputId)}
          </span>
        ),
      )}
      {list.length > max && <span className="price-use price-use--more">{t('prices.use.more', { n: list.length - max })}</span>}
    </span>
  );
}
