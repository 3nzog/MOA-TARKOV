// The app's mark: the Phosphor crosshair (MIT, already bundled) with a brass
// centre dot — the one signature of the GRAPHITE look. The crosshair takes the
// text colour (currentColor); the dot is always the accent.
import { Crosshair } from '@phosphor-icons/react';

export default function BrandMark({ size = '1em', className }: { size?: number | string; className?: string }) {
  return (
    <Crosshair weight="regular" size={size} className={['brand-mark', className].filter(Boolean).join(' ')} aria-hidden>
      <circle className="brand-mark__dot" cx="128" cy="128" r="20" />
    </Crosshair>
  );
}
