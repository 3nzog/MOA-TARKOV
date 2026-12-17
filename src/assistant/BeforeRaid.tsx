// The assistant between raids: which map pays off now, and for the chosen one
// what it is like today, the quests waiting there and what to pack for them.
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, ClipboardText, Clock, MoonStars, Path, Skull, SunDim, Timer } from '@phosphor-icons/react';
import type { ProgressionLoad } from '../app/useProgression';
import type { PlannerApi } from '../app/usePlanner';
import type { TarkovTask } from '../api/types';
import { useNow } from '../hooks/useNow';
import { raidMinutes } from '../map/raidDuration';
import { makeNames } from '../planner/names';
import type { Poi } from '../poi/types';
import { buildRaidPrep } from '../progression/raidPrep';
import type { DerivedQuestState } from '../quests/derive';
import { bossList, shortNumber } from '../route/describe';
import type { RouteWho } from '../route/plan';
import { useMapRanking } from '../route/rankMaps';
import type { RouteGoal, WeaponKind } from '../route/targets';
import type { RaidRoute } from '../route/useRaidRoute';
import { Button, SectionLabel, Segmented, Spinner } from '../ui';
import { gameTimes, hasGameTime, hhmm, isNight } from './tarkovTime';

/** What the ranking of maps is worked out from (the raid route's choices). */
export interface RankingInput {
  goal: RouteGoal;
  people: { who: RouteWho; state: DerivedQuestState | null | undefined }[];
  poisByMapId: Record<string, Poi[]>;
  hideoutNeeds?: ReadonlySet<string>;
  weaponKinds: WeaponKind[];
  onPickMap: (mapId: string) => void;
}

interface Props {
  ranking: RankingInput;
  mapId: string | null;
  mapName: string;
  route: RaidRoute;
  load: ProgressionLoad;
  tasks: TarkovTask[];
  /** The active quests of this map. */
  mapTasks: TarkovTask[];
  planner: PlannerApi;
  pois: Poi[];
  /** Squadmates with quests on this map. */
  mates: { id: string; name: string; color: string; count: number }[];
  onTask: (taskId: string) => void;
  onPlanner: () => void;
  onRoute: () => void;
}

const GOALS: readonly RouteGoal[] = ['quests', 'money', 'scavs', 'bosses'];
const TOP = 3;

/** The two times a raid can start at now, on the game's own clock. */
function GameClock() {
  const { t } = useTranslation();
  const now = useNow(4000);
  return (
    <span className="as-fact" title={t('assistant.before.gameTime')}>
      <Clock weight="bold" aria-hidden="true" />
      {gameTimes(now).map((m, i) => (
        <span key={i} className="as-fact__time mono">
          {isNight(m) ? <MoonStars weight="fill" aria-hidden="true" /> : <SunDim weight="bold" aria-hidden="true" />}
          {hhmm(m)}
        </span>
      ))}
    </span>
  );
}

function Ranking({ ranking, route, mapId }: { ranking: RankingInput; route: RaidRoute; mapId: string | null }) {
  const { t, i18n } = useTranslation();
  const { onPickMap, ...input } = ranking;
  const { ranks, computing } = useMapRanking({ enabled: true, ...input });
  const { goal } = ranking;
  const top = ranks?.[0]?.value ?? 0;
  const goals = useMemo(() => GOALS.map((id) => ({ id, label: t(`route.goal.${id}`) })), [t]);
  return (
    <section>
      <SectionLabel help={t('planner.raid.best.help')}>{t('assistant.before.where')}</SectionLabel>
      <Segmented
        fullWidth
        label={t('assistant.before.goal')}
        options={goals}
        // The hideout and weapons goals are picked in the route's own window.
        value={GOALS.includes(goal) ? goal : ('' as RouteGoal)}
        onChange={route.setGoal}
      />
      {ranks && ranks.length > 0 ? (
        <ol className={`as-rank${computing ? ' is-busy' : ''}`}>
          {ranks.slice(0, TOP).map((r) => (
            <li key={r.mapId}>
              <button type="button" className={r.mapId === mapId ? 'is-on' : undefined} aria-pressed={r.mapId === mapId} onClick={() => onPickMap(r.mapId)}>
                <span className="as-rank__bar" style={{ transform: `scaleX(${Math.max(0.04, r.value / (top || 1))})` }} aria-hidden="true" />
                <strong>{r.name}</strong>
                <small>
                  ~{Math.max(1, Math.round(r.minutes))} min · {t('route.hotShare', { pct: r.hotShare })}
                </small>
                <b className="mono">
                  {goal === 'quests'
                    ? t('route.worth.quests', { count: Math.round(r.value) })
                    : goal === 'money'
                      ? t('route.worth.money', { value: shortNumber(r.value, i18n.language) })
                      : goal === 'scavs'
                        ? t('route.worth.scavs', { count: Math.round(r.value) })
                        : goal === 'bosses'
                          ? t('route.worth.bossChance', { pct: Math.round(r.value) })
                          : `${Math.round((100 * r.value) / (top || 1))}%`}
                </b>
              </button>
            </li>
          ))}
        </ol>
      ) : (
        <p className="as-muted">
          {computing ? (
            <>
              <Spinner size="sm" /> {t('planner.raid.best.computing')}
            </>
          ) : (
            t('planner.raid.best.none')
          )}
        </p>
      )}
    </section>
  );
}

interface PackRow {
  key: string;
  itemId: string;
  name: string;
  what: string;
  ready: boolean;
  onToggle: () => void;
}

export default function BeforeRaid({ ranking, mapId, mapName, route, load, tasks, mapTasks, planner, pois, mates, onTask, onPlanner, onRoute }: Props) {
  const { t } = useTranslation();
  const data = load.state === 'ready' ? load.data : null;
  // What is already in the bag for this map; the keys remember on their own.
  const [packed, setPacked] = useState<{ map: string | null; ids: string[] }>({ map: mapId, ids: [] });
  const inBag = packed.map === mapId ? packed.ids : [];
  const names = useMemo(() => makeNames(data, tasks, '?'), [data, tasks]);
  const prep = useMemo(
    () => (data && mapId ? buildRaidPrep({ mapId, tasks: mapTasks, meta: data.tasks, checkedObjectives: planner.checkedObjectives, pois }) : null),
    [data, mapId, mapTasks, planner.checkedObjectives, pois],
  );

  const pack: PackRow[] = [];
  if (prep) {
    for (const k of prep.keys) {
      const owned = k.itemIds.find((id) => planner.keysOwned.has(id));
      pack.push({
        key: k.itemIds.join('|'),
        itemId: owned ?? k.itemIds[0],
        name: k.itemIds.map(names.item).join(` ${t('assistant.before.or')} `),
        what: k.taskIds.map(names.task).join(', '),
        ready: !!owned,
        onToggle: () => planner.toggleKeyOwned(owned ?? k.itemIds[0]),
      });
    }
    const carry = new Map<string, { count: number; tasks: Set<string> }>();
    for (const c of prep.carry) {
      const cur = carry.get(c.itemId) ?? { count: 0, tasks: new Set<string>() };
      cur.count += c.count;
      cur.tasks.add(names.task(c.taskId));
      carry.set(c.itemId, cur);
    }
    for (const [itemId, c] of carry) {
      pack.push({
        key: itemId,
        itemId,
        name: c.count > 1 ? `${c.count}× ${names.item(itemId)}` : names.item(itemId),
        what: [...c.tasks].join(', '),
        ready: inBag.includes(itemId),
        onToggle: () => setPacked({ map: mapId, ids: inBag.includes(itemId) ? inBag.filter((x) => x !== itemId) : [...inBag, itemId] }),
      });
    }
  }
  const missing = pack.filter((p) => !p.ready).length;
  const minutes = raidMinutes(mapId);

  return (
    <>
      <Ranking ranking={ranking} route={route} mapId={mapId} />

      {!mapId ? (
        <p className="as-muted">{t('planner.raid.pickMap')}</p>
      ) : (
        <>
          <section>
            <SectionLabel>{mapName}</SectionLabel>
            <div className="as-facts">
              {minutes !== null && (
                <span className="as-fact" title={t('assistant.before.length')}>
                  <Timer weight="bold" aria-hidden="true" /> <span className="mono">{t('assistant.minutes', { n: minutes })}</span>
                </span>
              )}
              {hasGameTime(mapId) && <GameClock />}
              {route.bosses.length > 0 && (
                <span className="as-fact" title={t('assistant.before.bosses')}>
                  <Skull weight="bold" aria-hidden="true" /> {bossList(route.bosses.slice(0, 3))}
                </span>
              )}
            </div>
            {mates.length > 0 && (
              <p className="as-mates">
                {mates.map((m) => (
                  <span key={m.id}>
                    <i style={{ background: m.color }} aria-hidden="true" />
                    {t('assistant.before.mate', { name: m.name, count: m.count })}
                  </span>
                ))}
              </p>
            )}
          </section>

          <section>
            <SectionLabel count={mapTasks.length}>{t('assistant.before.quests')}</SectionLabel>
            {mapTasks.length === 0 ? (
              <p className="as-muted">{t('quests.noActiveQuestsOnMap')}</p>
            ) : (
              <ul className="as-quests">
                {mapTasks.map((task) => {
                  const all = task.objectives ?? [];
                  const open = all.filter((o) => !planner.checkedObjectives.has(o.id)).length;
                  return (
                    <li key={task.id}>
                      <button type="button" onClick={() => onTask(task.id)} title={t('assistant.before.openQuest')}>
                        <span>{task.name}</span>
                        {all.length > 0 && (
                          <small className="mono">
                            {all.length - open}/{all.length}
                          </small>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {load.state === 'loading' && (
            <p className="as-muted">
              <Spinner size="sm" /> {t('common.loading')}
            </p>
          )}
          {pack.length > 0 && (
            <section>
              <SectionLabel help={t('assistant.before.packHelp')}>{t('assistant.before.pack')}</SectionLabel>
              <ul className="as-pack">
                {pack.map((p) => (
                  <li key={p.key}>
                    <button type="button" role="checkbox" aria-checked={p.ready} className={p.ready ? 'is-ready' : undefined} onClick={p.onToggle}>
                      <img src={`https://assets.tarkov.dev/${p.itemId}-icon.webp`} alt="" loading="lazy" />
                      <span>
                        <strong>{p.name}</strong>
                        <small>{p.what}</small>
                      </span>
                      <i aria-hidden="true">{p.ready && <Check weight="bold" />}</i>
                    </button>
                  </li>
                ))}
              </ul>
              <p className={missing === 0 ? 'as-ready' : 'as-muted'}>{missing === 0 ? t('assistant.before.packed') : t('assistant.before.missing', { count: missing })}</p>
            </section>
          )}
          {prep && prep.pickups.length > 0 && (
            <section>
              <SectionLabel>{t('assistant.before.pickups')}</SectionLabel>
              <ul className="as-rows">
                {prep.pickups.map((p) => (
                  <li key={p.objectiveId}>
                    <span>{names.questItem(p.questItemId)}</span>
                    <small>{names.task(p.taskId)}</small>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className="as-actions">
            <Button size="sm" icon={<Path weight="bold" />} onClick={onRoute}>
              {t('assistant.before.route')}
            </Button>
            <Button size="sm" variant="tertiary" icon={<ClipboardText weight="bold" />} onClick={onPlanner}>
              {t('assistant.before.planner')}
            </Button>
          </div>
        </>
      )}
    </>
  );
}
