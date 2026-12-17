// The countdown's data, kept fresh while the app is open: the file on GitHub
// is read on start, every hour, and when the window gets the focus (a small
// file, see wipe.ts); the count moves by itself at midnight, or hour by hour
// in the last two days.
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  fetchWipeDoc,
  localWipeDoc,
  msToNextChange,
  readTold,
  startedSeason,
  wipeNews,
  wipeView,
  writeTold,
  type StartedSeason,
  type WipeNews,
  type WipeView,
} from './wipe';

const EVERY_MS = 60 * 60_000;
// Alt-tabbing between the game and the app does not ask each time.
const FOCUS_GAP_MS = 20 * 60_000;

export interface Wipe {
  /** What to show about the next wipe; null while nothing is known of it. */
  view: WipeView | null;
  /** The season the game is in, or the last one. */
  started: StartedSeason | null;
}

export function useWipe(): Wipe {
  const [doc, setDoc] = useState(localWipeDoc);
  const [now, setNow] = useState(() => Date.now());
  // When what is shown stops being true, and which copy of the file it is of.
  const until = useRef(Infinity);
  const shown = useRef(doc?.generatedAt);

  useEffect(() => {
    let alive = true;
    let lastAsk = 0;
    const ask = async () => {
      lastAsk = Date.now();
      const fresh = await fetchWipeDoc();
      // The same file again: nothing to draw.
      if (!alive || !fresh || fresh.generatedAt === shown.current) return;
      shown.current = fresh.generatedAt;
      setDoc(fresh);
      setNow(Date.now());
    };
    const onFocus = () => {
      // The PC may have slept through a midnight: the count is redone here too.
      if (Date.now() >= until.current) setNow(Date.now());
      if (Date.now() - lastAsk >= FOCUS_GAP_MS) void ask();
    };
    void ask();
    const id = window.setInterval(() => void ask(), EVERY_MS);
    window.addEventListener('focus', onFocus);
    return () => {
      alive = false;
      window.clearInterval(id);
      window.removeEventListener('focus', onFocus);
    };
  }, []);

  const wipe = useMemo<Wipe>(() => {
    const at = new Date(now);
    return { view: wipeView(doc, at), started: startedSeason(doc, at) };
  }, [doc, now]);
  useEffect(() => {
    const wait = msToNextChange(wipe.view, new Date(now));
    until.current = now + wait;
    const id = window.setTimeout(() => setNow(Date.now()), wait);
    return () => window.clearTimeout(id);
  }, [wipe, now]);
  return wipe;
}

/** Says once each: a new date, the day before, the day, and the start. */
export function useWipeNews(view: WipeView | null, tell: (news: WipeNews, view: WipeView) => void): void {
  const latest = useRef(tell);
  useEffect(() => {
    latest.current = tell;
  }, [tell]);
  useEffect(() => {
    if (!view) return;
    const { news, told } = wipeNews(view, readTold());
    writeTold(told);
    if (news) latest.current(news, view);
  }, [view]);
}
