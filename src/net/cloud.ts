// The group's Supabase (set up by the player, scripts in the chat): each app
// says "I am here, on this version" every few minutes; the database itself
// watches GitHub and writes "new version" notices, plus any notice the player
// writes; the apps show them (also as a Windows notification, the app hidden
// in the tray). Settings lists who is on which version.
//
// The key is the project's publishable key: meant to ship inside the app. The
// database only lets it call moa_heartbeat / moa_roster / moa_diag and read
// active notices (row level security).
import { useEffect, useRef } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { appFetch } from '../api/http';
import { outOfSight, systemNotify } from '../services/systemNotify';
import type { Notify } from '../ui';

export const CLOUD_URL = 'https://ygcrrkgtqrumfrclxipg.supabase.co';
export const CLOUD_KEY = 'sb_publishable_giTqgjq3vZ_5eHc0fnZvOQ_NxHVxQp6';
const HEARTBEAT_MS = 5 * 60_000;
// Notices are rare (a new version, a word from the player who set this up):
// every 5 minutes is soon enough for one that arrives while the app sits in the
// tray, and the window getting the focus asks too. Every minute was 1,440
// requests a day, each on a new TLS connection, to read five rows.
const NOTICES_MS = 5 * 60_000;
// The focus asks only when the last ask is at least this old, so alt-tabbing
// between the game and the app does not send a request each time.
const NOTICES_FOCUS_GAP_MS = 60_000;
const SEEN_KEY = 'tc_cloud_seen_v1';
const INSTALL_KEY = 'tc_install_id_v1';

const inTauri = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

export interface Notice {
  id: number;
  message: string;
  level: 'info' | 'update' | 'warning';
  version: string | null;
  createdAt: string;
}

export interface RosterRow {
  playerName: string;
  pcName: string;
  appVersion: string;
  commit: string | null;
  role: 'game' | 'screen' | 'solo' | null;
  lastSeen: string;
  online: boolean;
  upToDate: boolean;
}

/** This install's random id (kept on this PC, never shown). */
export function installId(): string {
  try {
    const have = localStorage.getItem(INSTALL_KEY);
    if (have && /^[0-9a-f-]{36}$/.test(have)) return have;
    const fresh = crypto.randomUUID();
    localStorage.setItem(INSTALL_KEY, fresh);
    return fresh;
  } catch {
    return crypto.randomUUID();
  }
}

// The exact commit this copy runs. It cannot change while the app is open (the
// .bat updates the folder with the app closed, then reopens it), so it is
// asked once, not on every heartbeat: each ask was an IPC call, and a
// `git rev-parse` behind it. Only a real answer is kept: null (not a folder the
// .bat updates, or git failed) is asked again on the next heartbeat, as before.
let commitMemo: Promise<string | null> | null = null;

export function sourceCommit(): Promise<string | null> {
  if (!commitMemo) {
    const ask: Promise<string | null> = invoke<string | null>('source_commit').then(
      (commit) => {
        if (!commit && commitMemo === ask) commitMemo = null;
        return commit ?? null;
      },
      () => {
        if (commitMemo === ask) commitMemo = null;
        return null;
      },
    );
    commitMemo = ask;
  }
  return commitMemo;
}

const headers = { apikey: CLOUD_KEY, 'Content-Type': 'application/json' };

async function rpc<T>(name: string, body: Record<string, unknown>): Promise<T> {
  const res = await appFetch(`${CLOUD_URL}/rest/v1/rpc/${name}`, { method: 'POST', headers, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`${name}: ${res.status}`);
  const text = await res.text();
  return (text ? JSON.parse(text) : null) as T;
}

const str = (v: unknown, max: number): string | null => (typeof v === 'string' && v.length > 0 ? v.slice(0, max) : null);

/** Notices as the database sends them, checked (newest first). */
export function parseNotices(raw: unknown): Notice[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((r): Notice[] => {
    if (!r || typeof r !== 'object') return [];
    const o = r as Record<string, unknown>;
    const id = typeof o.id === 'number' ? o.id : Number(o.id);
    // Titles from GitHub's feed come with line breaks and indentation.
    const message = str(typeof o.message === 'string' ? o.message.replace(/\s+/g, ' ').trim() : null, 500);
    if (!Number.isFinite(id) || !message) return [];
    const level = o.level === 'update' || o.level === 'warning' ? o.level : 'info';
    return [{ id, message, level, version: str(o.version, 32), createdAt: str(o.created_at, 40) ?? '' }];
  });
}

/**
 * A "new version" that is only the day's prices, quests or wipe date: those
 * commits are titled "chore(data): …" (.github/workflows) and the app downloads
 * the data by itself, so there is nothing to update.
 */
export const isDataOnly = (n: Notice): boolean => n.level === 'update' && n.message.includes('chore(data)');

/** The notices not shown on this PC yet (oldest first). */
export function unseen(list: Notice[], seenId: number): Notice[] {
  return list.filter((n) => n.id > seenId).sort((a, b) => a.id - b.id);
}

export function parseRoster(raw: unknown): RosterRow[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((r): RosterRow[] => {
    if (!r || typeof r !== 'object') return [];
    const o = r as Record<string, unknown>;
    const role = o.role === 'game' || o.role === 'screen' || o.role === 'solo' ? o.role : null;
    return [
      {
        playerName: str(o.player_name, 40) ?? '?',
        pcName: str(o.pc_name, 64) ?? '?',
        appVersion: str(o.app_version, 32) ?? '?',
        commit: str(o.commit_sha, 40),
        role,
        lastSeen: str(o.last_seen, 40) ?? '',
        online: o.online === true,
        upToDate: o.up_to_date === true,
      },
    ];
  });
}

export const fetchRoster = async (): Promise<RosterRow[]> => parseRoster(await rpc('moa_roster', {}));

async function fetchNotices(): Promise<Notice[]> {
  const res = await appFetch(`${CLOUD_URL}/rest/v1/moa_announcements?select=id,message,level,version,created_at&order=id.desc&limit=5`, { headers });
  if (!res.ok) throw new Error(`notices: ${res.status}`);
  return parseNotices(await res.json());
}

function readSeen(): number | null {
  try {
    const v = Number(localStorage.getItem(SEEN_KEY));
    return localStorage.getItem(SEEN_KEY) === null || !Number.isFinite(v) ? null : v;
  } catch {
    return null;
  }
}

function writeSeen(id: number) {
  try {
    localStorage.setItem(SEEN_KEY, String(id));
  } catch {
    /* storage unavailable */
  }
}

export interface CloudInfo {
  playerName: string;
  pcName: string | null;
  role: 'game' | 'screen' | 'solo';
  appVersion: string | null;
}

/**
 * Runs while the app is open (also in the tray): the "I am here" every few
 * minutes (with the lines of the connection log about prints, linking and the
 * phone, for the remote diagnosis), and the notices every few minutes and when
 * the window gets the focus.
 */
export function useCloud(info: CloudInfo, notify: Notify, onUpdateNotice: () => void, title: string): void {
  const latest = useRef(info);
  useEffect(() => {
    latest.current = info;
  }, [info]);
  const cbs = useRef({ notify, onUpdateNotice, title });
  useEffect(() => {
    cbs.current = { notify, onUpdateNotice, title };
  }, [notify, onUpdateNotice, title]);

  // "I am here", now and every few minutes; again when what it says changes.
  const key = `${info.playerName}|${info.pcName}|${info.role}|${info.appVersion}`;
  useEffect(() => {
    if (!inTauri() || !latest.current.appVersion) return;
    let lastDiag = '';
    const beat = async () => {
      const i = latest.current;
      const commit = await sourceCommit();
      await rpc('moa_heartbeat', {
        p_install_id: installId(),
        p_player_name: i.playerName || null,
        p_pc_name: i.pcName,
        p_app_version: i.appVersion ?? '?',
        p_commit: commit,
        p_role: i.role,
      }).catch(() => undefined);
      const lines = await invoke<string[]>('net_log_tail').catch(() => [] as string[]);
      const diag = lines.join('\n');
      if (diag && diag !== lastDiag) {
        await rpc('moa_diag', { p_install_id: installId(), p_lines: diag })
          .then(() => {
            lastDiag = diag;
          })
          .catch(() => undefined);
      }
    };
    void beat();
    const id = window.setInterval(() => void beat(), HEARTBEAT_MS);
    return () => window.clearInterval(id);
  }, [key]);

  // Notices: shown once each, newest last. The first time on a PC only the
  // newest one is shown (not the whole history). Asked now, every few minutes,
  // and when the window gets the focus (see NOTICES_FOCUS_GAP_MS).
  useEffect(() => {
    if (!inTauri()) return;
    let lastAsk = 0;
    // One ask at a time: two answering together would show the same notice twice.
    let asking = false;
    const check = async () => {
      if (asking) return;
      asking = true;
      lastAsk = Date.now();
      try {
        const list = await fetchNotices().catch(() => null);
        if (!list) return;
        let seen = readSeen();
        if (seen === null) seen = list.length > 1 ? list[1].id : 0;
        const fresh = unseen(list, seen);
        for (const n of fresh) {
          if (isDataOnly(n)) continue;
          cbs.current.notify(n.message, { key: `notice-${n.id}` });
          if (outOfSight()) void systemNotify(cbs.current.title, n.message, true);
          if (n.level === 'update') cbs.current.onUpdateNotice();
        }
        const top = list[0]?.id ?? seen;
        if (top > seen) writeSeen(top);
        else if (readSeen() === null) writeSeen(seen);
      } finally {
        asking = false;
      }
    };
    const onFocus = () => {
      if (Date.now() - lastAsk >= NOTICES_FOCUS_GAP_MS) void check();
    };
    void check();
    const id = window.setInterval(() => void check(), NOTICES_MS);
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('focus', onFocus);
    };
  }, []);
}
