import { useMemo } from 'react';
import { useNow } from '../hooks/useNow';
import { guideAt, type Guide, type GuideFacts } from './guide';

/** The advice for this moment, worked out again every few seconds and at once on new facts. */
export function useGuide(facts: GuideFacts | null, everyMs = 2000): { guide: Guide | null; now: number } {
  const ticked = useNow(everyMs);
  // A screenshot newer than the last tick: the advice is never older than it.
  const now = Math.max(ticked, facts?.pos?.ts ?? 0);
  const guide = useMemo(() => (facts ? guideAt(facts, now) : null), [facts, now]);
  return { guide, now };
}
