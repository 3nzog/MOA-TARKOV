import { useEffect, useState } from 'react';
import { safeSet } from '../util/safeStorage';

// Which screen side the Operator Rail lives on. People run this app on a
// secondary monitor — left rail suits a monitor right of the primary, and
// vice versa. Chosen during onboarding, changeable in Settings.
const RAIL_SIDE_KEY = 'tc_rail_side';
export type RailSide = 'left' | 'right';

// Screenshot follow-cam: center the map on each fresh position (default ON),
// showing this many metres around it. Offered in onboarding, changeable in Settings.
const FOLLOW_CENTER_KEY = 'tc_follow_center';
const FOLLOW_AREA_KEY = 'tc_follow_area';
export const FOLLOW_AREA = { min: 100, max: 1000, step: 50, default: 400 } as const;

/**
 * Until 1.3 "how near" was a zoom level (tc_follow_zoom), which meant something
 * else on every map. One that was changed by hand becomes the metres it showed
 * on Customs in a window 800 px tall; the old default gets the new one.
 */
export function followAreaFrom(area: string | null, oldZoom: string | null): number {
  const fit = (n: number) => Math.min(FOLLOW_AREA.max, Math.max(FOLLOW_AREA.min, Math.round(n / FOLLOW_AREA.step) * FOLLOW_AREA.step));
  const saved = Number(area);
  if (area !== null && Number.isFinite(saved) && saved > 0) return fit(saved);
  const zoom = Number(oldZoom);
  if (oldZoom === null || !Number.isFinite(zoom) || zoom === 1) return FOLLOW_AREA.default;
  return fit(800 / (0.239 * 2 ** zoom));
}
// When '1', the floor switcher is hidden and floor tracking is locked to AUTO.
const FLOOR_LOCK_KEY = 'tc_floor_lock';

// User preferences that persist across launches, each written back to
// localStorage whenever it changes (safeSet: a full storage must not throw
// from an effect and take the app down).
export function useSettings() {
  const [railSide, setRailSide] = useState<RailSide>(() =>
    localStorage.getItem(RAIL_SIDE_KEY) === 'right' ? 'right' : 'left',
  );
  const [followCenter, setFollowCenter] = useState<boolean>(
    () => localStorage.getItem(FOLLOW_CENTER_KEY) !== '0',
  );
  const [followArea, setFollowArea] = useState<number>(() =>
    followAreaFrom(localStorage.getItem(FOLLOW_AREA_KEY), localStorage.getItem('tc_follow_zoom')),
  );
  const [floorLock, setFloorLock] = useState<boolean>(
    () => localStorage.getItem(FLOOR_LOCK_KEY) === '1',
  );

  useEffect(() => {
    safeSet(RAIL_SIDE_KEY, railSide);
  }, [railSide]);
  useEffect(() => {
    safeSet(FOLLOW_CENTER_KEY, followCenter ? '1' : '0');
  }, [followCenter]);
  useEffect(() => {
    safeSet(FOLLOW_AREA_KEY, String(followArea));
  }, [followArea]);
  useEffect(() => {
    safeSet(FLOOR_LOCK_KEY, floorLock ? '1' : '0');
  }, [floorLock]);

  return {
    railSide,
    setRailSide,
    followCenter,
    setFollowCenter,
    followArea,
    setFollowArea,
    floorLock,
    setFloorLock,
  };
}
