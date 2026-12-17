// A copy of what the player has in the app: progress, hideout, items, raids,
// markers, presets and settings. Everything lives in this PC's browser storage,
// so a wiped Windows profile or a new PC would start from nothing. One copy a
// day goes to a file (src-tauri/src/backup.rs), and the player can save or open
// one by hand.
import { invoke } from '@tauri-apps/api/core';
import { parseHistory } from '../state/raidHistory';
import { normalizeProgress } from '../state/localProgress';
import { parsePlanner } from '../state/planner';
import { countSaved, type Saved } from '../wipe/newCharacter';
import { safeGet, safeSet } from '../util/safeStorage';

/**
 * What goes in a copy. Not here: what is downloaded again by itself (game data,
 * wiki, wipe date), and what identifies this PC or lets another one in (linked
 * PCs, the phone's and the party's addresses, TarkovTracker's token).
 */
export const BACKUP_KEYS = [
  // The character
  'tc_local_progress_v1',
  'tc_planner_v1',
  'tc_raid_history_v1',
  'tc_trader_levels_v1',
  'tc_hideout_timers_v1',
  'tc_quest_items_v1',
  'tc_season_v1',
  'tc_before_start_over_v1',
  // Made by the player
  'tc_custom_pois_v1',
  'tc_weapon_presets_v1',
  'tc_gunsmith_last_v1',
  'tc_art_maps_v1',
  'tc_price_log_v1',
  // How they like the app
  'tc_lang_v1',
  'tc_onboarded_v1',
  'tc_appearance_v1',
  'tc_hotkeys_v1',
  'tc_minimap_v1',
  'tc_poi_filters_v4',
  'tc_route_v1',
  'tc_scav_v1',
  'tc_sounds_v1',
  'tc_startup_v1',
  'tc_assistant_v1',
  'tc_close_choice_v1',
  'tc_player_symbol_v1',
  'tc_ammo_buy_v1',
  'tc_follow_center',
  'tc_follow_area',
  'tc_follow_zoom',
  'tc_floor_lock',
  'tc_rail_side',
  'tc_rail_width',
] as const;

export interface Backup {
  app: 'tarkov-moa';
  format: 1;
  /** When it was made (ms). */
  at: number;
  /** The app's version then. */
  version: string | null;
  data: Record<string, string>;
}

export function makeBackup(version: string | null, now: number = Date.now()): Backup {
  const data: Record<string, string> = {};
  for (const key of BACKUP_KEYS) {
    const value = safeGet(key);
    if (value !== null) data[key] = value;
  }
  return { app: 'tarkov-moa', format: 1, at: now, version, data };
}

/** Null when the text is not a copy made by this app. Unknown keys are dropped. */
export function parseBackup(text: string): Backup | null {
  let raw: Partial<Backup> | null;
  try {
    raw = JSON.parse(text) as Partial<Backup> | null;
  } catch {
    return null;
  }
  if (!raw || raw.app !== 'tarkov-moa' || raw.format !== 1 || typeof raw.at !== 'number') return null;
  if (!raw.data || typeof raw.data !== 'object') return null;
  const data: Record<string, string> = {};
  for (const key of BACKUP_KEYS) {
    const value = raw.data[key];
    if (typeof value === 'string') data[key] = value;
  }
  return { app: 'tarkov-moa', format: 1, at: raw.at, version: typeof raw.version === 'string' ? raw.version : null, data };
}

export interface BackupContents extends Saved {
  raids: number;
}

function parsed(text: string | undefined): unknown {
  try {
    return JSON.parse(text ?? 'null');
  } catch {
    return null;
  }
}

/** What a copy has in it, counted, so the player can tell one from another. */
export function contentsOf(b: Backup): BackupContents {
  return {
    ...countSaved(normalizeProgress(parsed(b.data.tc_local_progress_v1)), parsePlanner(b.data.tc_planner_v1 ?? null)),
    raids: parseHistory(b.data.tc_raid_history_v1 ?? null).raids.length,
  };
}

/** Nothing worth a copy: a first run, or a character that just started over. */
export const nothingIn = (c: BackupContents): boolean => c.quests + c.stations + c.items + c.keys + c.raids === 0;

/**
 * Puts a copy in place of what is here. The app has to load again after it:
 * the screens keep what they read at the start. The big price log goes last,
 * so a full storage never costs the progress.
 */
export function putBack(b: Backup): void {
  const last = 'tc_price_log_v1';
  for (const key of [...BACKUP_KEYS.filter((k) => k !== last), last]) {
    const value = b.data[key];
    if (value !== undefined) safeSet(key, value);
    else {
      try {
        localStorage.removeItem(key);
      } catch {
        /* storage unavailable */
      }
    }
  }
}

// ---- the files -------------------------------------------------------------------

export interface StoredCopy {
  name: string;
  at: number;
}

/** "2026-12-17", in the player's own day. */
export function dayName(now: number = Date.now()): string {
  const d = new Date(now);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

export const listCopies = (): Promise<StoredCopy[]> => invoke<StoredCopy[]>('backup_list');
export const readCopy = async (name: string): Promise<Backup | null> => parseBackup(await invoke<string>('backup_read', { name }));

const store = (name: string, b: Backup): Promise<void> => invoke<void>('backup_save', { name, text: JSON.stringify(b) });

/** Today's copy, replacing an earlier one of today. False when there is nothing to keep. */
export async function saveToday(version: string | null, now: number = Date.now()): Promise<boolean> {
  const b = makeBackup(version, now);
  if (nothingIn(contentsOf(b))) return false;
  await store(dayName(now), b);
  return true;
}

/** What is here goes to a copy of its own first, then the app loads with `b`. */
export async function restore(b: Backup, version: string | null): Promise<void> {
  const now = makeBackup(version);
  if (!nothingIn(contentsOf(now))) await store(`${dayName()}-antes`, now);
  putBack(b);
  window.location.reload();
}

/** Asks where and saves. False when the player gave up. */
export async function saveToFile(version: string | null, title: string): Promise<boolean> {
  const { save } = await import('@tauri-apps/plugin-dialog');
  const path = await save({ title, defaultPath: `tarkov-moa-${dayName()}.json`, filters: [{ name: 'Tarkov MoA', extensions: ['json'] }] });
  if (!path) return false;
  await invoke<void>('backup_write_file', { path, text: JSON.stringify(makeBackup(version)) });
  return true;
}

/** Asks which and reads it. Undefined when the player gave up, null when it is not a copy. */
export async function openFile(title: string): Promise<Backup | null | undefined> {
  const { open } = await import('@tauri-apps/plugin-dialog');
  const path = await open({ title, multiple: false, directory: false, filters: [{ name: 'Tarkov MoA', extensions: ['json'] }] });
  if (typeof path !== 'string') return undefined;
  return parseBackup(await invoke<string>('backup_read_file', { path }));
}
