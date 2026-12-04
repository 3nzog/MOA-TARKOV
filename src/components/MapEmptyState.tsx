// The "select deployment" board — what the map stage shows before a map is
// chosen. Replaces the old italic "Select a map" line with something useful:
// one card per supported map with its live quest count and (when squadded)
// how many squadmates are currently positioned there.
//
// The pointer lights the tiles' borders (the Spotlight pattern): one listener
// on the grid, at most once per frame, writes --mx/--my on each tile relative
// to that tile; the CSS draws the light (App.css .map-empty-card::before).

import { useRef } from 'react';
import { Scroll, UsersThree } from "@phosphor-icons/react";
import { useTranslation } from 'react-i18next';
import BrandMark from '../ui/BrandMark';
import type { MapRow } from "./mapRows";

interface MapEmptyStateProps {
  rows: MapRow[];
  /** Squadmates currently positioned per map id (self excluded). */
  squadCounts: Record<string, number>;
  onSelect: (mapId: string) => void;
}

export default function MapEmptyState({ rows, squadCounts, onSelect }: MapEmptyStateProps) {
  const { t } = useTranslation();
  const frame = useRef(0);
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (frame.current) return;
    const { clientX, clientY } = e;
    const grid = e.currentTarget;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      for (const tile of grid.children as HTMLCollectionOf<HTMLElement>) {
        const r = tile.getBoundingClientRect();
        tile.style.setProperty('--mx', `${clientX - r.left}px`);
        tile.style.setProperty('--my', `${clientY - r.top}px`);
      }
    });
  };
  return (
    <div className="map-empty">
      <div className="map-empty__mark">
        <BrandMark />
      </div>
      <h2 className="map-empty__title">{t('mapEmpty.selectDeployment')}</h2>
      <p className="map-empty__sub">
        {t('mapEmpty.pickMapSub')}
      </p>
      <div className="map-empty__grid" onPointerMove={onPointerMove}>
        {rows.map((r) => {
          const squadHere = squadCounts[r.id] ?? 0;
          return (
            <button
              key={r.id}
              type="button"
              className="map-empty-card"
              onClick={() => onSelect(r.id)}
              title={t('mapEmpty.openMap', { name: r.name })}
            >
              <span className="map-empty-card__name">{r.name}</span>
              <span className="map-empty-card__meta">
                <span className={`map-empty-card__quests${r.count === 0 ? " zero" : ""}`}>
                  <Scroll weight="fill" />
                  {t('quests.questsWithCount', { count: r.count })}
                </span>
                {squadHere > 0 && (
                  <span className="map-empty-card__squad" title={t('mapEmpty.squadmateOnMap', { count: squadHere })}>
                    <UsersThree weight="fill" />
                    {squadHere}
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </div>
      <p className="map-empty__hint">
        {t('mapEmpty.questCountLive')}
      </p>
    </div>
  );
}
