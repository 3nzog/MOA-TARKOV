// Ctrl+K: type any name (item, cartridge, quest, exit, boss, map) or what you
// want the app to do. What it knows about the chosen one shows beside the list,
// so most questions ("what is this worth, who wants it?") end right here; Enter
// takes you there.
import { useCallback, useDeferredValue, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { MagnifyingGlass, MapTrifold, Scroll, SignOut, Skull } from '@phosphor-icons/react';
import type { TarkovTask } from '../api/types';
import type { HotkeyMap } from '../app/useHotkeys';
import type { ProgressionLoad } from '../app/useProgression';
import type { PlannerApi } from '../app/usePlanner';
import { itemIcon } from '../gunsmith/data';
import { makeNames } from '../planner/names';
import type { ExitAliases } from '../poi/extractPanel';
import type { Poi } from '../poi/types';
import { formatRub, unitSellValue } from '../progression/economy';
import type { QuestInfo } from '../progression/status';
import { Kbd, Spinner, useDialogFocus } from '../ui';
import { paletteActions, type PaletteHandlers } from './actions';
import PaletteDetail, { type PaletteFacts } from './PaletteDetail';
import { bossEntries, exitEntries, lockPlaces, mapEntries, questEntries, questPlace } from './entries';
import { groupHits, recentKeys, rememberKey, searchPalette, type PaletteEntry, type PaletteKind } from './paletteIndex';
import { usePaletteExtras, usePaletteIndex } from './usePaletteIndex';
import './palette.css';

export interface PaletteAction {
  id: string;
  label: string;
  /** Other words to find it by (its id already is one). */
  also?: string[];
  icon: ReactNode;
  hotkey?: string | null;
  run: () => void;
}

/** Where a result leads: the app closes the search and goes there. */
export interface PaletteGo {
  map: (mapId: string) => void;
  place: (mapId: string, at: { x: number; z: number }) => void;
  quest: (task: TarkovTask, place: { mapId: string; x: number; z: number; objectiveId: string }) => void;
  questInPlanner: (id: string) => void;
  exit: (poi: Poi) => void;
  ammo: (id: string) => void;
  item: (id: string) => void;
}

export interface PaletteProps {
  onClose: () => void;
  /** The shortcuts, shown beside what they do. */
  keys: HotkeyMap;
  on: PaletteHandlers;
  go: PaletteGo;
  load: ProgressionLoad;
  tasks: TarkovTask[];
  statuses: Map<string, QuestInfo>;
  planner: PlannerApi;
  poisByMapId: Record<string, Poi[]>;
  exitAliases: ExitAliases;
  selectedMapId: string | null;
  /** How many open objectives of yours each map has. */
  objectivesByMap: Record<string, unknown[]>;
}

/** Actions offered before anything is typed, beside the recent picks. */
const START_ACTIONS = 7;

interface Section {
  id: string;
  title: string;
  entries: PaletteEntry[];
}

const KIND_ICONS: Record<Exclude<PaletteKind, 'item' | 'ammo' | 'action'>, ReactNode> = {
  map: <MapTrifold />,
  quest: <Scroll />,
  exit: <SignOut />,
  boss: <Skull />,
};

export default function Palette(props: PaletteProps) {
  const { onClose, keys, on, go, load, tasks, statuses, planner, poisByMapId, exitAliases, selectedMapId, objectivesByMap } = props;
  const { t } = useTranslation();
  const actions = useMemo(() => paletteActions(t, keys, on), [t, keys, on]);
  const cardRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  useDialogFocus(cardRef, onClose);

  const [query, setQuery] = useState('');
  const typed = useDeferredValue(query.trim());
  const data = load.state === 'ready' ? load.data : null;
  const extras = usePaletteExtras();
  const { english } = extras;

  const exits = useMemo(() => exitEntries(poisByMapId, exitAliases, selectedMapId), [poisByMapId, exitAliases, selectedMapId]);
  const bosses = useMemo(() => bossEntries(poisByMapId), [poisByMapId]);
  const locks = useMemo(() => lockPlaces(poisByMapId), [poisByMapId]);
  const actionById = useMemo(() => new Map(actions.map((a) => [a.id, a])), [actions]);
  const rest = useMemo<PaletteEntry[]>(
    () => [
      ...actions.map((a): PaletteEntry => ({ key: `action:${a.id}`, kind: 'action', id: a.id, label: a.label, also: [a.id.replace(/-/g, ' '), ...(a.also ?? [])] })),
      ...mapEntries(),
      ...questEntries(tasks, statuses, english),
      ...exits.entries,
      ...bosses.entries,
    ],
    [actions, tasks, statuses, english, exits, bosses],
  );
  const { index, items } = usePaletteIndex(rest, data, extras);

  // Before anything is typed: the last picks and the main actions.
  const [recent] = useState(recentKeys);
  const sections = useMemo<Section[]>(() => {
    if (typed) return groupHits(searchPalette(index, typed)).map((g) => ({ id: g.kind, title: t(`palette.kind.${g.kind}`), entries: g.entries }));
    const byKey = new Map(index.map((x) => [x.entry.key, x.entry]));
    const last = recent.flatMap((k) => byKey.get(k) ?? []);
    const main = rest.filter((e) => e.kind === 'action' && !recent.includes(e.key)).slice(0, START_ACTIONS);
    return [
      { id: 'recent', title: t('palette.kind.recent'), entries: last },
      { id: 'action', title: t('palette.kind.action'), entries: main },
    ].filter((s) => s.entries.length > 0);
  }, [typed, index, rest, recent, t]);
  const flat = useMemo(() => sections.flatMap((s) => s.entries), [sections]);

  // The chosen row belongs to what was typed: new letters, back to the first.
  const [cursor, setCursor] = useState<{ typed: string; key: string | null }>({ typed: '', key: null });
  const at = Math.max(0, cursor.typed === typed ? flat.findIndex((e) => e.key === cursor.key) : 0);
  const active: PaletteEntry | null = flat[at] ?? null;
  const choose = useCallback((key: string) => setCursor({ typed, key }), [typed]);
  useEffect(() => {
    if (active) document.getElementById(`${listId}-${active.key}`)?.scrollIntoView({ block: 'nearest' });
  }, [active, listId]);

  const names = useMemo(() => makeNames(data, tasks, '?'), [data, tasks]);
  const facts: PaletteFacts = { data, names, tasks, statuses, planner, ammo: extras.ammo, exits: exits.byId, bosses: bosses.byName, locks, exitAliases, selectedMapId, objectivesByMap };

  const leave = (entry: PaletteEntry, to: () => void) => {
    rememberKey(entry.key);
    onClose();
    to();
  };
  /** Enter or a click: the most useful place for each kind. */
  const open = (entry: PaletteEntry) => {
    switch (entry.kind) {
      case 'action':
        return leave(entry, () => actionById.get(entry.id)?.run());
      case 'map':
        return leave(entry, () => go.map(entry.id));
      case 'quest': {
        const task = tasks.find((q) => q.id === entry.id);
        const place = task && questPlace(task, planner.checkedObjectives, selectedMapId);
        return leave(entry, () => (task && place ? go.quest(task, place) : go.questInPlanner(entry.id)));
      }
      case 'exit': {
        const poi = exits.byId.get(entry.id)?.[0];
        return poi && leave(entry, () => go.exit(poi));
      }
      case 'boss': {
        const best = bosses.byName.get(entry.id)?.[0];
        return best && leave(entry, () => (best.at ? go.place(best.mapId, best.at) : go.map(best.mapId)));
      }
      case 'ammo':
        return leave(entry, () => go.ammo(entry.id));
      case 'item': {
        const door = locks.get(entry.id)?.[0];
        return leave(entry, () => (door ? go.place(door.mapId, door.position) : go.item(entry.id)));
      }
    }
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (step !== 0 && flat.length > 0) {
      e.preventDefault();
      choose(flat[(at + step + flat.length) % flat.length].key);
    } else if (e.key === 'Enter' && active && !e.nativeEvent.isComposing) {
      e.preventDefault();
      open(active);
    }
  };

  const loading = load.state === 'loading' || load.state === 'idle' || !items;

  return createPortal(
    <div className="palette-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={cardRef} className="palette" role="dialog" aria-modal="true" aria-label={t('palette.title')} tabIndex={-1}>
        <div className="palette__search">
          <MagnifyingGlass weight="bold" aria-hidden="true" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder={t('palette.placeholder')}
            aria-label={t('palette.title')}
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={active ? `${listId}-${active.key}` : undefined}
            autoComplete="off"
            spellCheck={false}
          />
          {loading && load.state !== 'error' && <Spinner size="sm" />}
          <Kbd>Esc</Kbd>
        </div>

        <div className="palette__body">
          <div className="palette__list" id={listId} role="listbox" aria-label={t('palette.title')}>
            {sections.map((s) => (
              <div key={s.id} role="group" aria-label={s.title}>
                <div className="palette__kind" aria-hidden="true">
                  {s.title}
                </div>
                {s.entries.map((e) => (
                  <Row
                    key={e.key}
                    id={`${listId}-${e.key}`}
                    entry={e}
                    on={e.key === active?.key}
                    icon={e.kind === 'action' ? actionById.get(e.id)?.icon : undefined}
                    end={rowEnd(e, facts, actionById)}
                    onPoint={() => e.key !== active?.key && choose(e.key)}
                    onOpen={() => open(e)}
                  />
                ))}
              </div>
            ))}
            {typed && flat.length === 0 && (
              <p className="palette__none">{loading && load.state !== 'error' ? t('palette.loading') : t('palette.none', { query: typed })}</p>
            )}
          </div>
          <div className="palette__detail">
            <PaletteDetail entry={active} facts={facts} go={go} leave={leave} />
          </div>
        </div>

        <div className="palette__foot">
          <span>
            <Kbd>↑</Kbd>
            <Kbd>↓</Kbd> {t('palette.keys.choose')}
          </span>
          <span>
            <Kbd>Enter</Kbd> {t('palette.keys.open')}
          </span>
          {load.state === 'error' ? <span className="palette__error">{t('planner.loadError')}</span> : loading && <span>{t('palette.loading')}</span>}
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** The one number or word worth seeing without choosing the row. */
function rowEnd(e: PaletteEntry, facts: PaletteFacts, actions: Map<string, PaletteAction>): ReactNode {
  if (e.kind === 'item') {
    const v = unitSellValue(facts.data?.prices[e.id]);
    return v === null ? null : <span className="mono">{formatRub(v)}</span>;
  }
  if (e.kind === 'ammo') {
    const a = facts.ammo?.ammo[e.id];
    return a ? <span className="mono">{`${a.p ?? 0} / ${(a.d ?? 0) * (a.n ?? 1)}`}</span> : null;
  }
  if (e.kind === 'action') {
    const key = actions.get(e.id)?.hotkey;
    return key ? <Kbd>{key}</Kbd> : null;
  }
  return e.hint ? <span>{e.hint}</span> : null;
}

interface RowProps {
  id: string;
  entry: PaletteEntry;
  on: boolean;
  icon?: ReactNode;
  end: ReactNode;
  onPoint: () => void;
  onOpen: () => void;
}

function Row({ id, entry, on, icon, end, onPoint, onOpen }: RowProps) {
  return (
    <div
      id={id}
      role="option"
      aria-selected={on}
      className={`palette-row${on ? ' is-on' : ''}`}
      // Moving the mouse picks the row; the list sliding under it does not.
      onMouseMove={onPoint}
      // The typing stays where it is.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onOpen}
    >
      <span className={`palette-row__icon palette-row__icon--${entry.kind}`} aria-hidden="true">
        {entry.kind === 'item' || entry.kind === 'ammo' ? (
          <img src={itemIcon(entry.id)} alt="" loading="lazy" />
        ) : entry.kind === 'action' ? (
          icon
        ) : (
          KIND_ICONS[entry.kind]
        )}
      </span>
      <span className="palette-row__name">{entry.label}</span>
      {end && <span className="palette-row__end">{end}</span>}
    </div>
  );
}
