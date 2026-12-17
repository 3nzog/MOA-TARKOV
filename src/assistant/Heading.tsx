// Which way to go from where you were looking in the last screenshot: an arrow
// that turns. Too old to say, or no position: what the place is, instead.
import type { ReactNode } from 'react';
import { ArrowUp } from '@phosphor-icons/react';
import type { Aim } from './guide';

export default function Heading({ aim, children, tone }: { aim: Aim | null; children: ReactNode; tone?: 'exit' | 'here' }) {
  const turn = aim?.turn ?? null;
  return (
    <span className={`as-heading${tone ? ` as-heading--${tone}` : ''}`} aria-hidden="true">
      {turn === null || tone === 'here' ? children : <ArrowUp weight="bold" style={{ transform: `rotate(${Math.round(turn)}deg)` }} />}
    </span>
  );
}
