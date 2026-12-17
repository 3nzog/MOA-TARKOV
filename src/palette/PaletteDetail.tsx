// What the search knows about the chosen row: an item's prices and who still
// wants it, a cartridge's numbers, where a quest is, what an exit asks for, the
// maps of a boss. And where each of them can take you.
import { useMemo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRight, CheckCircle, Circle } from '@phosphor-icons/react';
import type { TarkovTask } from '../api/types';
import type { PlannerApi } from '../app/usePlanner';
import { classEffect, EFFECT_TINTS, type AmmoData } from '../ballistics/data';
import { itemIcon } from '../gunsmith/data';
import { dataLabels, reqLabels, useExitReqs } from '../map/extractReqs';
import { SUPPORTED_MAP_NAMES } from '../map/mapDefs';
import { raidMinutes } from '../map/raidDuration';
import type { Names } from '../planner/names';
import type { ExitAliases } from '../poi/extractPanel';
import type { Poi } from '../poi/types';
import { buildItemUses } from '../prices/itemUses';
import UseTags from '../prices/UseTags';
import { fleaPrice, formatRub, unitSellValue, valuePerSlot } from '../progression/economy';
import { aggregateNeeds } from '../progression/needs';
import type { QuestInfo } from '../progression/status';
import type { ProgressionData } from '../progression/types';
import { Button } from '../ui';
import { questPlace, type BossPlace } from './entries';
import type { PaletteGo } from './Palette';
import type { PaletteEntry } from './paletteIndex';

export interface PaletteFacts {
  data: ProgressionData | null;
  names: Names;
  tasks: TarkovTask[];
  statuses: Map<string, QuestInfo>;
  planner: PlannerApi;
  ammo: AmmoData | null;
  exits: Map<string, Poi[]>;
  bosses: Map<string, BossPlace[]>;
  locks: Map<string, Poi[]>;
  exitAliases: ExitAliases;
  selectedMapId: string | null;
  objectivesByMap: Record<string, unknown[]>;
}

interface Props {
  entry: PaletteEntry | null;
  facts: PaletteFacts;
  go: PaletteGo;
  leave: (entry: PaletteEntry, to: () => void) => void;
}

type Shown = Omit<Props, 'entry'> & { entry: PaletteEntry };

const MAX_USES = 8;
const MAX_OBJECTIVES = 6;
const CLASSES = [1, 2, 3, 4, 5, 6] as const;

export default function PaletteDetail({ entry, ...rest }: Props) {
  switch (entry?.kind) {
    case 'item':
    case 'ammo':
      return <ItemDetail entry={entry} {...rest} />;
    case 'quest':
      return <QuestDetail entry={entry} {...rest} />;
    case 'exit':
      return <ExitDetail entry={entry} {...rest} />;
    case 'boss':
      return <BossDetail entry={entry} {...rest} />;
    case 'map':
      return <MapDetail entry={entry} {...rest} />;
    default:
      return <Tips />;
  }
}

/** Nothing to tell about the row: what else can be typed here. */
function Tips() {
  const { t } = useTranslation();
  return (
    <div className="palette-tips">
      <p className="palette-tips__title">{t('palette.tips.title')}</p>
      <ul>
        {['item', 'key', 'ammo', 'quest', 'exit', 'boss'].map((k) => (
          <li key={k}>{t(`palette.tips.${k}`)}</li>
        ))}
      </ul>
      <p>{t('palette.tips.english')}</p>
    </div>
  );
}

function Head({ title, sub, icon }: { title: string; sub?: ReactNode; icon?: ReactNode }) {
  return (
    <header className="palette-head">
      {icon}
      <div>
        <h3>{title}</h3>
        {sub && <p>{sub}</p>}
      </div>
    </header>
  );
}

/** `first`: what Enter does too. */
function Go({ onClick, first, children }: { onClick: () => void; first?: boolean; children: ReactNode }) {
  return (
    <Button size="sm" variant={first ? 'primary' : 'secondary'} iconEnd={first ? <ArrowRight weight="bold" /> : undefined} onClick={onClick}>
      {children}
    </Button>
  );
}

function ItemDetail({ entry, facts, go, leave }: Shown) {
  const { t, i18n } = useTranslation();
  const { data, names, tasks, statuses, planner, ammo, locks } = facts;
  const { stationLevels, collected } = planner.planner;
  const checkedObjectives = planner.checkedObjectives;
  // Everything this character will still be asked for, now or later: what
  // tells "sell it" from "keep it".
  const uses = useMemo(() => {
    if (!data) return null;
    const needs = aggregateNeeds({ tasks, meta: data.tasks, statuses, scope: 'all', checkedObjectives, includeHideout: true, stations: data.stations, stationLevels });
    return buildItemUses(needs, data.crafts, collected, stationLevels);
  }, [data, tasks, statuses, checkedObjectives, stationLevels, collected]);
  if (!data) return null;

  const p = data.prices[entry.id];
  const round = entry.kind === 'ammo' ? ammo?.ammo[entry.id] : undefined;
  const best = unitSellValue(p);
  const flea = fleaPrice(p);
  const list = uses?.get(entry.id) ?? [];
  const doors = locks.get(entry.id) ?? [];
  const doorMaps = [...new Set(doors.map((d) => d.mapId))];
  const short = names.itemShort(entry.id);
  const size = p ? t('palette.size', { w: p.width, h: p.height }) : '';
  const day = data.pricesAt ? new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'short' }).format(data.pricesAt) : null;

  return (
    <>
      <Head
        title={entry.label}
        sub={[short === entry.label ? '' : short, round ? '' : size].filter(Boolean).join(' · ')}
        icon={<img className="palette-head__item" src={itemIcon(entry.id)} alt="" />}
      />
      {round && (
        <>
          <dl className="palette-stats">
            <div>
              <dt>{t('ballistics.col.pen')}</dt>
              <dd className="mono">{round.p ?? 0}</dd>
            </div>
            <div>
              <dt>{t('ballistics.col.damage')}</dt>
              <dd className="mono">{round.n && round.n > 1 ? `${round.n}×${round.d ?? 0}` : (round.d ?? 0)}</dd>
            </div>
            <div>
              <dt>{t('ballistics.col.frag')}</dt>
              <dd className="mono">{Math.round((round.f ?? 0) * 100)}%</dd>
            </div>
          </dl>
          <ul className="palette-classes" aria-label={t('ballistics.legend')}>
            {CLASSES.map((c) => {
              const e = classEffect(round.p, c);
              return (
                <li key={c} title={`${t('ballistics.classHint', { n: c })}: ${t(`ballistics.effect.${e}`)}`}>
                  <small>{t('ballistics.classShort', { n: c })}</small>
                  <span className={e === 0 ? 'is-zero' : undefined} style={{ background: EFFECT_TINTS[e] }}>
                    {e}
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {p && best !== null && !round && (
        <p className="palette-price">
          <strong className="mono">{formatRub(best)}</strong>
          <span>{flea !== null && flea >= (p.sellPrice ?? 0) ? t('palette.sellFlea') : t('palette.sellTrader', { trader: names.trader(p.sellTraderId) })}</span>
        </p>
      )}
      {p ? (
        <dl className="palette-prices">
          {!round && best !== null && p.width * p.height > 1 && (
            <>
              <dt>{t('palette.perSlot')}</dt>
              <dd className="mono">{formatRub(valuePerSlot(p))}</dd>
            </>
          )}
          <dt>{t('planner.market.flea24h')}</dt>
          <dd className="mono">{p.noFlea ? t('planner.market.noFlea') : formatRub(p.avg24h)}</dd>
          {!p.noFlea && p.lastLow !== null && (
            <>
              <dt>{t('planner.market.fleaLow')}</dt>
              <dd className="mono">{formatRub(p.lastLow)}</dd>
            </>
          )}
          {p.sellPrice !== null && (
            <>
              <dt>{t('palette.sellTo', { trader: names.trader(p.sellTraderId) })}</dt>
              <dd className="mono">{formatRub(p.sellPrice)}</dd>
            </>
          )}
          {p.buyPrice !== null && (
            <>
              <dt>
                {t('palette.buyFrom', { trader: names.trader(p.buyTraderId) })}
                {p.buyLevel ? ` ${t('ballistics.ll', { n: p.buyLevel })}` : ''}
              </dt>
              <dd className="mono">{formatRub(p.buyPrice)}</dd>
            </>
          )}
        </dl>
      ) : (
        <p>{t('planner.market.noPriceItem')}</p>
      )}
      {doors.length > 0 && (
        <section>
          <h4>{t('palette.opens', { count: doors.length })}</h4>
          <div className="palette-go">
            {doorMaps.map((m, i) => (
              <Go key={m} first={i === 0} onClick={() => leave(entry, () => go.place(m, doors.find((d) => d.mapId === m)!.position))}>
                {t('palette.showOn', { map: SUPPORTED_MAP_NAMES[m] })}
              </Go>
            ))}
          </div>
        </section>
      )}
      <section>
        <h4>{t('palette.needs')}</h4>
        {list.length > 0 ? <UseTags list={list} names={names} max={MAX_USES} /> : <p>{t('palette.noNeeds')}</p>}
      </section>
      <footer className="palette-go">
        {round ? (
          <Go first onClick={() => leave(entry, () => go.ammo(entry.id))}>
            {t('palette.inBallistics')}
          </Go>
        ) : (
          <Go first={doors.length === 0} onClick={() => leave(entry, () => go.item(entry.id))}>
            {t('palette.inPlanner')}
          </Go>
        )}
        {day && <small>{t('palette.pricesOf', { date: day })}</small>}
      </footer>
    </>
  );
}

function QuestDetail({ entry, facts, go, leave }: Shown) {
  const { t } = useTranslation();
  const { tasks, statuses, planner, names, data, selectedMapId } = facts;
  const ticked = planner.checkedObjectives;
  const task = tasks.find((q) => q.id === entry.id);
  if (!task) return null;
  const info = statuses.get(task.id);
  const place = questPlace(task, ticked, selectedMapId);
  const objectives = task.objectives ?? [];
  const keys = data?.tasks[task.id]?.neededKeys ?? [];
  const missing = (info?.lockReasons ?? []).map((r) =>
    r.kind === 'prereq' ? names.task(r.taskId) : r.kind === 'level' ? t('planner.quests.needsLevel', { level: r.need }) : t('planner.quests.needsFaction', { faction: r.need }),
  );
  return (
    <>
      <Head
        title={task.name}
        sub={
          <>
            {task.trader?.name}
            {info && <span className={`palette-status palette-status--${info.status}`}>{t(`planner.status.${info.status}`)}</span>}
          </>
        }
      />
      {missing.length > 0 && (
        <p>
          {t('palette.missing')} {missing.slice(0, 4).join(', ')}
          {missing.length > 4 && ` +${missing.length - 4}`}
        </p>
      )}
      <ul className="palette-objectives">
        {objectives.slice(0, MAX_OBJECTIVES).map((o) => (
          <li key={o.id} className={ticked.has(o.id) ? 'is-done' : undefined}>
            {ticked.has(o.id) ? <CheckCircle weight="fill" aria-hidden="true" /> : <Circle aria-hidden="true" />}
            <span>{o.description ?? o.type}</span>
          </li>
        ))}
        {objectives.length > MAX_OBJECTIVES && <li className="palette-objectives__more">+{objectives.length - MAX_OBJECTIVES}</li>}
      </ul>
      {keys.length > 0 && (
        <p>
          {t('planner.raid.keys')}: {keys.map((k) => k.keys.map(names.item).join(' / ')).join(', ')}
        </p>
      )}
      <footer className="palette-go">
        {place && (
          <Go first onClick={() => leave(entry, () => go.quest(task, place))}>
            {t('palette.showOn', { map: SUPPORTED_MAP_NAMES[place.mapId] })}
          </Go>
        )}
        <Go first={!place} onClick={() => leave(entry, () => go.questInPlanner(task.id))}>
          {t('palette.inPlanner')}
        </Go>
      </footer>
    </>
  );
}

function ExitDetail({ entry, facts, go, leave }: Shown) {
  const { t } = useTranslation();
  const same = facts.exits.get(entry.id) ?? [];
  const poi = same[0];
  const reqsOf = useExitReqs(poi?.mapId ?? null);
  if (!poi) return null;
  const reqs = reqsOf?.([...(facts.exitAliases[poi.id] ?? []), poi.label]) ?? null;
  const needs = reqs ? reqLabels(reqs, t) : dataLabels(poi, t);
  const sides = [...new Set(same.map((p) => (typeof p.meta?.faction === 'string' ? t(`mapCard.faction.${p.meta.faction}`, { defaultValue: '' }) : '')))].filter(Boolean);
  return (
    <>
      <Head title={poi.label} sub={[entry.hint, sides.join(' / ')].filter(Boolean).join(' · ')} />
      <section>
        <h4>{t('palette.asks')}</h4>
        {needs.length > 0 ? (
          <ul className="palette-asks">
            {needs.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        ) : (
          <p>{t('palette.asksNothing')}</p>
        )}
      </section>
      <footer className="palette-go">
        <Go first onClick={() => leave(entry, () => go.exit(poi))}>
          {t('palette.showOnMap')}
        </Go>
      </footer>
    </>
  );
}

const percent = (n: number): string => `${Math.round(n * 100)}%`;

function BossDetail({ entry, facts, go, leave }: Shown) {
  const { t } = useTranslation();
  const places = facts.bosses.get(entry.id) ?? [];
  return (
    <>
      <Head title={entry.label} sub={t('palette.bossChance')} />
      <ul className="palette-bars">
        {places.map((p) => (
          <li key={p.mapId}>
            <button type="button" onClick={() => leave(entry, () => (p.at ? go.place(p.mapId, p.at) : go.map(p.mapId)))}>
              <span>{SUPPORTED_MAP_NAMES[p.mapId]}</span>
              <span className="mono">{percent(p.chance)}</span>
              <i style={{ transform: `scaleX(${Math.min(1, p.chance)})` }} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      <p>{t('palette.bossHint')}</p>
    </>
  );
}

function MapDetail({ entry, facts, go, leave }: Shown) {
  const { t } = useTranslation();
  const mine = facts.objectivesByMap[entry.id]?.length ?? 0;
  const minutes = raidMinutes(entry.id);
  const bosses = [...facts.bosses]
    .flatMap(([name, places]) => places.filter((p) => p.mapId === entry.id && p.chance > 0).map((p) => ({ name, chance: p.chance })))
    .sort((a, b) => b.chance - a.chance);
  return (
    <>
      <Head title={entry.label} sub={minutes ? t('palette.raidLength', { min: minutes }) : undefined} />
      <p>{t('palette.objectivesHere', { count: mine })}</p>
      {bosses.length > 0 && (
        <section>
          <h4>{t('palette.kind.boss')}</h4>
          <dl className="palette-prices">
            {bosses.slice(0, 6).map((b) => (
              <div key={b.name} className="palette-prices__row">
                <dt>{b.name}</dt>
                <dd className="mono">{percent(b.chance)}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      <footer className="palette-go">
        <Go first onClick={() => leave(entry, () => go.map(entry.id))}>
          {t('palette.openMap')}
        </Go>
      </footer>
    </>
  );
}
