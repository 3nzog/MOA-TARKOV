// What the X of the main window does: ask every time, or what the player chose
// in the question with "remember my choice" (Settings → General changes it).
import { useSyncExternalStore } from 'react';

export type CloseChoice = 'ask' | 'tray' | 'quit';
export const CLOSE_CHOICES: readonly CloseChoice[] = ['ask', 'tray', 'quit'];
const KEY = 'tc_close_choice_v1';

const listeners = new Set<() => void>();

export function closeChoice(): CloseChoice {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'tray' || v === 'quit' ? v : 'ask';
  } catch {
    return 'ask';
  }
}

export function setCloseChoice(choice: CloseChoice): void {
  try {
    if (choice === 'ask') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, choice);
  } catch {
    /* storage unavailable: it asks again */
  }
  for (const l of listeners) l();
}

export function useCloseChoice(): CloseChoice {
  return useSyncExternalStore((l) => {
    listeners.add(l);
    return () => listeners.delete(l);
  }, closeChoice);
}
