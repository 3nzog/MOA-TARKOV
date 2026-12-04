// Token values that have to leave CSS as literal strings.
//
// Leaflet writes path colors into SVG presentation attributes (stroke="…"),
// where var(--token) does not resolve, so the few tokens the map layer needs
// are mirrored here. tokens.test.ts reads tokens.css and fails if any value
// drifts, so tokens.css stays the single source of truth.
export const TOKEN_HEX = {
  accent: '#c9a86a',
  textDim: '#aba7a2',
  bgSunken: '#090807',
  /** The player and squad on the map (the map stays dark in both themes). */
  mapLive: '#5ed9e6',
  /** The raid route on the map. */
  mapCold: '#8fe9ff',
  /** The marker palette (MARKER_COLORS in src/poi/registry.ts). */
  mkQuest: '#e8c254',
  mkUpcoming: '#9fb7cf',
  mkPmc: '#45c878',
  mkScav: '#d89a4a',
  mkTransit: '#4fb8d8',
  mkDanger: '#e05252',
  mkSniper: '#ff2d2d',
  mkMine: '#f08a24',
  mkKey: '#c9cdb8',
} as const;
