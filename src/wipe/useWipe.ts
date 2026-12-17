// The countdown's data, kept fresh while the app is open: the file on GitHub
// is read on start, every hour, and when the window gets the focus (a small
// file, see wipe.ts); the count moves by itself at midnight, or hour by hour
// in the last two days.
import { useEffect, useMemo, useRef, useState } from 'react';
import { fetchWipeDoc, localWipeDoc, msToNextChange, readTold, wipeNews, wipeView, writeTold, type WipeNews, type WipeView } from './wipe';

const EVERY_MS = 60 * 60_000;
// Alt-tabbing between the game and the app does not ask each time.
const FOCUS_GAP_MS = 20 * 60_000;

/** What to show about the next wipe; null while nothing is known of it. */
export function useWipe(): WipeView | null {
  const [doc, setDoc] = useState(localWipeDoc);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let alive = true;
    let lastAsk = 0;
    const ask = async () => {
      lastAsk = Date.now();
      const fresh = await fetchWipeDoc();
      if (alive && fresh) setDoc(fresh);
    };
    const onFocus = () => {
      // The PC may have slept through a midnight: the count is redone here too.
      setNow(Date.now());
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

  const view = useMemo(() => wipeView(doc, new Date(now)), [doc, now]);
  useEffect(() => {
    const id = window.setTimeout(() => setNow(Date.now()), msToNextChange(view, new Date(now)));
    return () => window.clearTimeout(id);
  }, [view, now]);
  return view;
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
