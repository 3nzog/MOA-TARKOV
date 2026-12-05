// The "Lock-on" opening (docs/DESIGN-DIRECTION.md §10): a map grid surfaces,
// hairlines draw through the centre, viewfinder brackets lock, the crosshair
// resolves with its brass centre and one ping, the wordmark rises, then the
// crosshair flies into its place on the spine while the veil lifts. Its last
// frame is the app's first frame.
//
// Only transform and opacity animate (about 9 layers, no WebGL, no canvas, no
// filters); the whole script is a few milliseconds of work. Any click or key
// skips it (the gesture is consumed); a hidden window ends it at once; a
// watchdog removes it 2.5 s after mount whatever happens. It never plays when
// Windows started the app hidden in the tray, unless asked again from Settings.
import { useEffect, useLayoutEffect, useRef } from 'react';
import { invoke } from '@tauri-apps/api/core';
import BrandMark from '../ui/BrandMark';
import { getAppearance } from '../appearance/useAppearance';
import { introMode } from './introMode';
import './intro.css';

const inTauri = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const STENCIL = '800 44px "Big Shoulders Stencil Display"';

/** When the flight to the spine starts and how long it takes (ms after play). */
const FLY_AT = 1540;
const FLY_MS = 520;
/** When the veil has lifted (the mark fades in place when there is no target). */
const END_AT = 2060;
const WATCHDOG_MS = 2500;
const STATIC_HOLD_MS = 600;
const LEAVE_MS = 200;

/** The real mark the opening lands on: the spine's, else the title bar's. */
function landingMark(): Element | null {
  return document.querySelector('.spine__mark svg') ?? document.querySelector('.titlebar__mark svg');
}

export default function Intro({ onDone, replay = false }: { onDone: () => void; replay?: boolean }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const flyXRef = useRef<HTMLDivElement>(null);
  const flyYRef = useRef<HTMLDivElement>(null);
  const doneRef = useRef(onDone);
  const finishedRef = useRef(false);
  useEffect(() => {
    doneRef.current = onDone;
  }, [onDone]);

  // Before the first paint: hide the real mark it will land on, or end at once
  // (nothing is painted) when the opening is off.
  useLayoutEffect(() => {
    const a = getAppearance();
    if (!a.intro || !a.animations) {
      finishedRef.current = true;
      doneRef.current();
      return;
    }
    const html = document.documentElement;
    if (document.querySelector('.spine__mark')) html.dataset.intro = 'spine';
    else if (document.querySelector('.titlebar__mark')) html.dataset.intro = 'titlebar';
    return () => {
      delete html.dataset.intro;
    };
  }, []);

  useEffect(() => {
    const el = rootRef.current;
    if (!el || finishedRef.current) return;
    let alive = true;
    const timers: number[] = [];
    const anims: Animation[] = [];
    let t0 = 0;
    let scheduled = false;

    const finish = () => {
      if (finishedRef.current) return;
      finishedRef.current = true;
      stop();
      delete document.documentElement.dataset.intro;
      doneRef.current();
    };
    // Skip and the still frame's end: the real mark shows through, the whole
    // overlay fades (opacity only), then it goes.
    const leave = () => {
      if (finishedRef.current) return;
      delete document.documentElement.dataset.intro;
      el.classList.add('is-leaving');
      timers.push(window.setTimeout(finish, LEAVE_MS));
    };
    const onSkip = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
      window.removeEventListener('pointerdown', onSkip, true);
      window.removeEventListener('keydown', onSkip, true);
      for (const a of anims) a.cancel();
      leave();
    };
    const onVisibility = () => {
      if (document.hidden) finish();
    };
    const onResize = () => {
      // Before the flight starts its target may move: measure again.
      if (!scheduled || performance.now() - t0 >= FLY_AT) return;
      for (const a of anims.splice(0)) a.cancel();
      schedule();
    };
    function stop() {
      alive = false;
      window.removeEventListener('pointerdown', onSkip, true);
      window.removeEventListener('keydown', onSkip, true);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('resize', onResize);
      for (const t of timers) window.clearTimeout(t);
      for (const a of anims) a.cancel();
    }

    // The flight: X and Y on two wrappers with different curves (a short arc),
    // created up front with measured pixels so it runs on the compositor.
    function schedule() {
      if (!alive || finishedRef.current) return;
      scheduled = true;
      const target = landingMark();
      const elapsed = performance.now() - t0;
      const mark = el?.querySelector<HTMLElement>('.intro__mark');
      // No mark to land on (plain browser), or the first-run dialog covers it:
      // the mark fades where it is, with the veil.
      if (!target || document.querySelector('.ui-modal-backdrop') || !mark) {
        if (mark) {
          anims.push(
            mark.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(0.96)' }], {
              duration: END_AT - 1700,
              delay: Math.max(0, 1700 - elapsed),
              easing: 'cubic-bezier(0.4, 0, 1, 1)',
              fill: 'forwards',
            }),
          );
        }
        timers.push(window.setTimeout(finish, Math.max(0, END_AT - elapsed)));
        return;
      }
      const r = target.getBoundingClientRect();
      const dx = r.left + r.width / 2 - window.innerWidth / 2;
      const dy = r.top + r.height / 2 - window.innerHeight / 2;
      const s = r.width / 88;
      const t = { duration: FLY_MS, delay: Math.max(0, FLY_AT - elapsed), fill: 'forwards' as const };
      const x = flyXRef.current?.animate([{ transform: 'none' }, { transform: `translateX(${dx}px)` }], {
        ...t,
        easing: 'cubic-bezier(.65,0,.35,1)',
      });
      const y = flyYRef.current?.animate([{ transform: 'none' }, { transform: `translateY(${dy}px) scale(${s})` }], {
        ...t,
        easing: 'cubic-bezier(.33,0,.15,1)',
      });
      if (x) anims.push(x);
      if (y) {
        anims.push(y);
        // A cancelled flight (skip, resize) rejects: that is not the end.
        y.finished.then(finish, () => undefined);
      } else timers.push(window.setTimeout(finish, Math.max(0, END_AT - elapsed)));
    }

    window.addEventListener('pointerdown', onSkip, true);
    window.addEventListener('keydown', onSkip, true);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('resize', onResize);
    timers.push(window.setTimeout(finish, WATCHDOG_MS));

    void (async () => {
      try {
        const fontReady = document.fonts?.load
          ? Promise.race([document.fonts.load(STENCIL).then(() => undefined), sleep(150)])
          : Promise.resolve();
        const [inTray] = await Promise.all([
          !replay && inTauri() ? invoke<boolean>('startup_in_tray').catch(() => false) : Promise.resolve(false),
          fontReady.catch(() => undefined),
        ]);
        if (!alive || finishedRef.current) return;
        const a = getAppearance();
        const mode = introMode({
          intro: a.intro,
          animations: a.animations,
          reducedMotion: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
          hidden: document.hidden,
          inTray,
        });
        // A fallback-font flash of the wordmark is worse than no wordmark.
        if (!document.fonts?.check?.(STENCIL)) el.classList.add('intro--no-word');
        if (mode === 'none') return finish();
        if (mode === 'static') {
          el.classList.add('intro--static');
          timers.push(window.setTimeout(leave, STATIC_HOLD_MS));
          return;
        }
        el.classList.add('intro--play');
        t0 = performance.now();
        requestAnimationFrame(() => schedule());
      } catch {
        finish();
      }
    })();

    return stop;
  }, [replay]);

  return (
    <div ref={rootRef} className="intro" role="presentation" aria-hidden="true">
      <div className="intro__veil" />
      <div className="intro__grid" />
      <div className="intro__h" />
      <div className="intro__v" />
      <div className="intro__lock" />
      <div className="intro__ping" />
      <div ref={flyXRef} className="intro__fly-x">
        <div ref={flyYRef} className="intro__fly-y">
          <div className="intro__mark">
            <BrandMark size={88} dot={false} />
            <span className="intro__dot" />
          </div>
        </div>
      </div>
      <div className="intro__word">Tarkov MoA</div>
    </div>
  );
}
