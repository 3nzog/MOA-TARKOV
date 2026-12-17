// Which way to go from where you were looking in the last screenshot: an arrow
// that turns. Too old to say, or no position: what the place is, instead.
import { useState, type ReactNode } from 'react';
import { ArrowUp } from '@phosphor-icons/react';
import type { Aim } from './guide';

export default function Heading({ aim, children, tone }: { aim: Aim | null; children: ReactNode; tone?: 'exit' | 'here' }) {
  const turn = aim?.turn ?? null;
  // Kept past ±180° so the arrow always turns the short way round.
  const [angle, setAngle] = useState(turn ?? 0);
  const next = turn === null ? angle : angle + ((((turn - angle) % 360) + 540) % 360) - 180;
  if (Math.abs(next - angle) >= 1) setAngle(next);
  return (
    <span className={`as-heading${tone ? ` as-heading--${tone}` : ''}`} aria-hidden="true">
      {turn === null || tone === 'here' ? children : <ArrowUp weight="bold" style={{ transform: `rotate(${Math.round(angle)}deg)` }} />}
    </span>
  );
}
