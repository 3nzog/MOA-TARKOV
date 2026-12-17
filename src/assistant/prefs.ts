// How the assistant behaves on this PC: whether it opens by itself when a raid
// starts and ends, the strip over the map, and the voice (off until asked for).
import { useSyncExternalStore } from 'react';

const KEY = 'tc_assistant_v1';

export interface AssistantPrefs {
  /** Opens by itself when a raid starts and when it ends. */
  auto: boolean;
  /** The line over the map in a raid, while the panel is out of sight. */
  strip: boolean;
  voice: boolean;
  /** The Windows voice to use; null picks one that speaks the app's language. */
  voiceName: string | null;
  /** How fast it speaks, 1 is normal. */
  rate: number;
}

export const RATE_MIN = 0.8;
export const RATE_MAX = 1.6;
export const DEFAULT_ASSISTANT: AssistantPrefs = { auto: true, strip: true, voice: false, voiceName: null, rate: 1.1 };

export function parseAssistantPrefs(raw: string | null): AssistantPrefs {
  try {
    const v = JSON.parse(raw ?? 'null') as Partial<AssistantPrefs> | null;
    if (!v || typeof v !== 'object') return { ...DEFAULT_ASSISTANT };
    const rate = typeof v.rate === 'number' && Number.isFinite(v.rate) ? v.rate : DEFAULT_ASSISTANT.rate;
    return {
      auto: v.auto !== false,
      strip: v.strip !== false,
      voice: v.voice === true,
      voiceName: typeof v.voiceName === 'string' && v.voiceName ? v.voiceName : null,
      rate: Math.min(RATE_MAX, Math.max(RATE_MIN, rate)),
    };
  } catch {
    return { ...DEFAULT_ASSISTANT };
  }
}

let current: AssistantPrefs = (() => {
  try {
    return parseAssistantPrefs(localStorage.getItem(KEY));
  } catch {
    return { ...DEFAULT_ASSISTANT };
  }
})();
const listeners = new Set<() => void>();

export function setAssistantPrefs(patch: Partial<AssistantPrefs>): void {
  current = { ...current, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* storage unavailable */
  }
  for (const l of listeners) l();
}

export const assistantPrefs = (): AssistantPrefs => current;

export function useAssistantPrefs(): AssistantPrefs {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    assistantPrefs,
    assistantPrefs,
  );
}
