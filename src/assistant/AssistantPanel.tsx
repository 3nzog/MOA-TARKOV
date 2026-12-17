// The game's assistant, in the side panel. It follows the raid: before one it
// says where to go and what to pack, during it the next step and the way out,
// after it what got done. Everything comes from what the app already knows
// (the game's logs, your screenshots, the map data); nothing is asked anywhere.
import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { MapTrifold } from '@phosphor-icons/react';
import type { ProgressionLoad } from '../app/useProgression';
import type { PlannerApi } from '../app/usePlanner';
import type { TarkovTask } from '../api/types';
import type { Poi } from '../poi/types';
import type { DerivedQuestState } from '../quests/derive';
import type { RouteExit, RouteStop } from '../route/plan';
import type { RaidRoute } from '../route/useRaidRoute';
import type { ScavWait } from '../scav/scavTimer';
import { learnSides, raidSide, type RaidHistory, type RaidSide } from '../state/raidHistory';
import { Button } from '../ui';
import AfterRaid from './AfterRaid';
import type { RankingInput } from '../route/rankMaps';
import BeforeRaid from './BeforeRaid';
import InRaid from './InRaid';
import type { Assistant } from './useAssistant';
import './assistant.css';

const NO_TASKS: TarkovTask[] = [];

export interface AssistantPanelProps {
  assistant: Assistant;
  mapId: string | null;
  mapName: string;
  /** The live raid's map, for the way back to it. */
  raidMapId: string | null;
  raidMapName: string;
  side: RaidSide | null;
  route: RaidRoute;
  itemNames: Record<string, string>;
  exitNote: (exitId: string) => string | null;
  load: ProgressionLoad;
  tasks: TarkovTask[];
  questState: DerivedQuestState | null;
  planner: PlannerApi;
  pois: Poi[];
  mates: { id: string; name: string; color: string; count: number }[];
  ranking: RankingInput;
  history: RaidHistory;
  scav: ScavWait;
  /** A map's name from the game's log ("bigmap"). */
  logMapName: (location: string | null) => string;
  onShowStop: (stop: RouteStop) => void;
  onShowExit: (exit: RouteExit) => void;
  onTask: (taskId: string) => void;
  onPlanner: () => void;
  onRoute: () => void;
}

export default function AssistantPanel(p: AssistantPanelProps) {
  const { t } = useTranslation();
  const { assistant, tasks, questState, planner } = p;
  const mapTasks = p.mapId && questState ? (questState.availableTasksByMap[p.mapId] ?? NO_TASKS) : NO_TASKS;

  const objectives = useMemo(() => {
    const out = new Map<string, { text: string; taskId: string }>();
    for (const task of tasks) for (const o of task.objectives ?? []) out.set(o.id, { text: o.description ?? task.name, taskId: task.id });
    return out;
  }, [tasks]);
  const questNames = useMemo(() => new Map(tasks.map((x) => [x.id, x.name])), [tasks]);
  const active = useMemo(() => new Set((questState?.available ?? []).map((x) => x.id)), [questState]);
  const objectiveName = useCallback((id: string) => objectives.get(id)?.text ?? t('assistant.unknownObjective'), [objectives, t]);
  const questName = useCallback((id: string) => questNames.get(id) ?? null, [questNames]);
  const stillOpen = (id: string) => {
    const o = objectives.get(id);
    return !!o && active.has(o.taskId) && !planner.checkedObjectives.has(id);
  };

  const { phase, facts, last } = assistant;
  return (
    <div className="assistant" data-phase={phase}>
      {phase === 'raid' ? (
        facts ? (
          <InRaid
            assistant={assistant}
            facts={facts}
            side={p.side}
            raidSeconds={p.route.raidSeconds}
            route={p.route}
            names={p.itemNames}
            exitNote={p.exitNote}
            objectiveName={objectiveName}
            onShowStop={p.onShowStop}
            onShowExit={p.onShowExit}
          />
        ) : (
          <div className="as-elsewhere">
            <MapTrifold weight="duotone" aria-hidden="true" />
            <p>{t('assistant.elsewhere', { map: p.raidMapName })}</p>
            {p.raidMapId && (
              <Button size="sm" variant="primary" onClick={() => p.ranking.onPickMap(p.raidMapId!)}>
                {t('assistant.backTo', { map: p.raidMapName })}
              </Button>
            )}
          </div>
        )
      ) : phase === 'after' && last ? (
        <AfterRaid
          assistant={assistant}
          raid={last}
          mapName={p.logMapName(last.location)}
          side={raidSide(last, learnSides(p.history))}
          history={p.history}
          scav={p.scav}
          questName={questName}
          objectiveName={objectiveName}
          stillOpen={stillOpen}
          onNext={assistant.close}
        />
      ) : (
        <BeforeRaid
          ranking={p.ranking}
          mapId={p.mapId}
          mapName={p.mapName}
          route={p.route}
          load={p.load}
          tasks={tasks}
          mapTasks={mapTasks}
          planner={planner}
          pois={p.pois}
          mates={p.mates}
          onTask={p.onTask}
          onPlanner={p.onPlanner}
          onRoute={p.onRoute}
        />
      )}
    </div>
  );
}
