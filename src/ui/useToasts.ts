// What the app says in the corner: up to three at a time, the newest below.
// One with the key of another (a download's progress, the same sentence again)
// takes its place instead of piling up.
import { useCallback, useState } from 'react';

export type ToastVariant = 'info' | 'success' | 'warn' | 'error';

export interface ToastOptions {
  variant?: ToastVariant;
  /** Replaces the one with this key; without it, the sentence is the key. */
  key?: string;
}

export type Notify = (message: string, options?: ToastOptions) => void;

export interface ToastItem {
  key: string;
  message: string;
  variant: ToastVariant;
  /** Counts up: the same sentence said again starts its time over. */
  said: number;
}

export const MAX_TOASTS = 3;

/** Time to read it: six seconds, more for a long one; what went wrong stays longer. */
export function readingTime(message: string, variant: ToastVariant): number {
  return Math.max(variant === 'error' ? 15_000 : 6000, message.length * 70);
}

export function withToast(list: readonly ToastItem[], item: ToastItem): ToastItem[] {
  const at = list.findIndex((x) => x.key === item.key);
  if (at >= 0) return list.map((x, i) => (i === at ? item : x));
  return [...list, item].slice(-MAX_TOASTS);
}

/** `notify` and `dismiss` never change, so hooks can keep them in their deps. */
export function useToasts(): { toasts: ToastItem[]; notify: Notify; dismiss: (key: string) => void } {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const notify = useCallback<Notify>((message, options) => {
    const { key = message, variant = 'info' } = options ?? {};
    setToasts((list) => withToast(list, { key, message, variant, said: (list.find((x) => x.key === key)?.said ?? 0) + 1 }));
  }, []);
  const dismiss = useCallback((key: string) => setToasts((list) => list.filter((x) => x.key !== key)), []);
  return { toasts, notify, dismiss };
}
