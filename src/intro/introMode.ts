// Whether the "Lock-on" opening plays (docs/DESIGN-DIRECTION.md §10.2):
// never when it is turned off, with animations off, with the window hidden or
// when Windows started the app hidden in the tray; the still frame instead of
// motion when the system asks for reduced motion.

export type IntroMode = 'none' | 'static' | 'play';

export function introMode(o: {
  intro: boolean;
  animations: boolean;
  reducedMotion: boolean;
  hidden: boolean;
  inTray: boolean;
}): IntroMode {
  if (!o.intro || !o.animations || o.hidden || o.inTray) return 'none';
  return o.reducedMotion ? 'static' : 'play';
}
