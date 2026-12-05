// The app's mark: the Phosphor crosshair (MIT, already bundled) with a brass
// centre dot — the one signature of the GRAPHITE look. The crosshair takes the
// text colour (currentColor); the dot is always the accent. The opening draws
// its own dot (an HTML element it can animate), so it asks for none here.
import { Crosshair } from '@phosphor-icons/react';

export default function BrandMark({
  size = '1em',
  className,
  dot = true,
}: {
  size?: number | string;
  className?: string;
  dot?: boolean;
}) {
  return (
    <Crosshair weight="regular" size={size} className={['brand-mark', className].filter(Boolean).join(' ')} aria-hidden>
      {dot && <circle className="brand-mark__dot" cx="128" cy="128" r="20" />}
    </Crosshair>
  );
}
