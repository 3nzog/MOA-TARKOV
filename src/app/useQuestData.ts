import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { TarkovDevClient, type ApiLang } from '../api/tarkov-dev';
import type { TarkovTask } from '../api/types';
import { i18n } from '../i18n';
import { deriveQuestState, type DerivedQuestState } from '../quests/derive';
import {
  loadProgress,
  saveProgress,
  toTrackerProgress,
  type LocalProgress,
} from '../state/localProgress';

interface Options {
  /** Called with every newly derived state, right after it is rendered. */
  onDerived: (state: DerivedQuestState) => void;
  /** Surfaces a failed manual refresh (the initial load reports via `error`). */
  onRefreshError: (message: string) => void;
}

// The list before the first load: one shared empty array, so the memos keyed
// on `tasks` downstream hold still.
const NO_TASKS: TarkovTask[] = [];

// A progress change (a quest event) re-reads the task list at most this often.
// It used to re-read it on every event: a 400K-character JSON.parse of the
// cache, two extra renders for the loading flag, and a new array that every
// memo keyed on the tasks had to recompute (squadmates' pins included). The
// list moves only with game patches and its cache lives 24h, so an hourly look
// still picks up a new snapshot in an app left open in the tray for days.
export const TASKS_RECHECK_MS = 60 * 60_000;
// The same, while the list in memory is an old copy served because the source
// could not be reached (or there is none yet): the next quest event after this
// tries again, as every event used to.
export const TASKS_RETRY_MS = 60_000;

type LoadKind = 'initial' | 'language' | 'refresh' | 'recheck';

// The player's quest progress (persisted, fed by the log watcher) and the
// quest state derived from it against the tarkov.dev task list. The task list
// is fetched on mount, on a language switch and on a manual refresh; a quest
// event only changes the progress, and the state is derived again from the
// list already in memory.
export function useQuestData({ onDerived, onRefreshError }: Options) {
  const { t } = useTranslation();
  const [progress, setProgress] = useState<LocalProgress>(() => loadProgress());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Full task list (null until the first load), retained so squadmates' pins
  // can be re-derived from the quest IDs they broadcast (every client already
  // has the same list).
  const [taskList, setTaskList] = useState<TarkovTask[] | null>(null);
  const [lastSynced, setLastSynced] = useState<number | null>(null);
  // Set when quest data came from an expired cache because tarkov.dev was
  // unreachable; holds the timestamp of that copy. null = data is current.
  const [staleSince, setStaleSince] = useState<number | null>(null);

  const questState = useMemo(
    () => (taskList ? deriveQuestState(toTrackerProgress(progress), taskList) : null),
    [progress, taskList],
  );

  const cbs = useRef({ onDerived, onRefreshError, t });
  useEffect(() => {
    cbs.current = { onDerived, onRefreshError, t };
  }, [onDerived, onRefreshError, t]);

  // Each load is numbered, and only the newest may land: a slow load started
  // for the previous language must not overwrite the one for the new language.
  const seq = useRef(0);
  const inFlight = useRef(0);
  const lastTry = useRef(0);
  // What the list in memory is, for the re-check below.
  const current = useRef<{ tasks: TarkovTask[] | null; staleSince: number | null }>({
    tasks: null,
    staleSince: null,
  });

  const load = useCallback(async (kind: LoadKind): Promise<void> => {
    const my = ++seq.current;
    // A re-check runs behind a list already on screen: no spinner, no banner.
    const quiet = kind === 'recheck';
    lastTry.current = Date.now();
    inFlight.current += 1;
    if (!quiet) {
      setError(null);
      setLoading(true);
    }
    try {
      const devClient = new TarkovDevClient(i18n.language as ApiLang);
      const tasks = await devClient.getTasks();
      if (my !== seq.current) return;
      // The client serves an expired cache rather than failing when
      // tarkov.dev is unreachable. Surface that instead of pretending we
      // just synced — the honest "last synced" is when that copy was written.
      // (A manual refresh reports the same way, so one that reaches the
      // source again also clears the "old data" notice.)
      const { stale, servedAt } = devClient.staleInfo;
      const since = stale ? servedAt : null;
      // Still offline: the same old copy came back. Keeping the array already
      // in memory spares every memo keyed on it.
      const same = quiet && stale && since === current.current.staleSince && current.current.tasks !== null;
      current.current = { tasks: same ? current.current.tasks : tasks, staleSince: since };
      if (!same) setTaskList(tasks);
      setStaleSince(since);
      setLastSynced(stale ? servedAt : Date.now());
      setError(null);
    } catch (err) {
      if (my !== seq.current) return;
      if (kind === 'refresh') {
        console.warn('[quests] refresh failed:', err);
        cbs.current.onRefreshError(cbs.current.t('errors.refreshFailed'));
      } else if (!quiet || current.current.tasks === null) {
        // A failed re-check keeps the list it has; with none, it says why.
        console.warn('[quests] load failed:', err);
        setError(cbs.current.t('errors.failedToLoadQuestData'));
      }
    } finally {
      inFlight.current -= 1;
      if (!quiet && my === seq.current) setLoading(false);
    }
  }, []);

  // Initial load. This is the canonical "fetch from an external system on mount"
  // effect — load drives loading/error/result state as the request resolves,
  // which is the intended use of an effect rather than a cascade.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load('initial');
  }, [load]);

  // Persist progress whenever it changes.
  useEffect(() => {
    saveProgress(progress);
  }, [progress]);

  // tarkov.dev serves quest names per language, so a language switch re-fetches.
  useEffect(() => {
    const onLangChange = (): void => {
      void load('language');
    };
    i18n.on('languageChanged', onLangChange);
    return () => {
      i18n.off('languageChanged', onLangChange);
    };
  }, [load]);

  // A progress change is derived above from the list in memory. It only
  // re-reads the list when that is due (see TASKS_RECHECK_MS / TASKS_RETRY_MS),
  // and never while another load is running.
  useEffect(() => {
    if (inFlight.current > 0) return;
    const { tasks, staleSince: since } = current.current;
    const due = tasks && since === null ? TASKS_RECHECK_MS : TASKS_RETRY_MS;
    const age = Date.now() - lastTry.current;
    if (age >= 0 && age < due) return;
    void load('recheck');
  }, [progress, load]);

  // Every new state, once rendered (selections pointing at quests that are no
  // longer active are dropped there).
  useEffect(() => {
    if (questState) cbs.current.onDerived(questState);
  }, [questState]);

  const refresh = useCallback(() => load('refresh'), [load]);

  return {
    progress,
    setProgress,
    questState,
    tasks: taskList ?? NO_TASKS,
    loading,
    error,
    lastSynced,
    staleSince,
    refresh,
  };
}
