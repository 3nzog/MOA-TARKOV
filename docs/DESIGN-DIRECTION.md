# Design Direction: GRAPHITE

> Tarkov MoA's visual system from 2026-12. It replaces THERMAL (2026-11) and
> FIELD GLASS (2026-06). Status: **specification, not yet implemented**
> (written 2026-12-04). Once implemented, the values live in
> [`src/ui/tokens.css`](../src/ui/tokens.css) and this file stays the reason
> behind them. [`DESIGN-SYSTEM.md`](DESIGN-SYSTEM.md) still describes THERMAL and
> must be rewritten from this file.

**In one paragraph.** Warm graphite surfaces that step up in lightness instead of
casting shadows, translucent hairlines, Inter in sentence case, one brass accent,
and colour only where it means something. Text sits on opaque surfaces; glass is
kept for the few controls that float on the map. Motion is short and quiet:
nothing loops forever, nothing runs while the game has the focus, and the app
opens with a 2.2-second "lock-on" of its crosshair mark that lands exactly on the
spine. The structure is the one the most-saved 21st.dev / shadcn components
share; the brass, the crosshair and the map are what make it Tarkov's.

---

## 0. How this direction was chosen

The owner asked for "um programa elegante", using the most downloaded and viewed
21st.dev components as the reference. Three complete directions were written
and judged on six criteria (1-10 each):

| Criterion | D1 Graphite | D2 Nightglass | D3 Range Card |
|---|---|---|---|
| Elegance, premium feel | 9 | 9 | 8 |
| Legibility over the map and in dense data screens | 9 | 6 | 9 |
| Consistency with popular 21st.dev / shadcn patterns | 10 | 9 | 7 |
| Fit for a Tarkov companion | 6 | 6 | 9 |
| Implementability with the token API and Appearance knobs | 8 | 7 | 7 |
| Performance safety | 7 | 3 | 6 |
| **Total (of 60)** | **49** | **40** | **46** |

- **D1 Graphite (winner): quiet-luxury monochrome.** The most faithful shadcn /
  coss structure: lightness elevation, translucent hairlines, opaque content
  panels and validated tokens. It lost points for its ivory default accent (the
  accent is almost the text colour, so state reads only by fill, and it looks
  generic next to a game) and for keeping a universal
  `html.app-unfocused *` transition rule.
- **D2 Nightglass: refined depth.** The most "liquid glass" look, and it keeps
  the current accent with no migration. But the spine and rail stay translucent
  over a moving map: text sits over motion, and faint text drops to 3.5-4.4:1
  over bright art. Blur also re-runs on every frame while the follow camera pans.
  Its unfocused state flips custom properties on `:root` and adds a universal
  `*` rule, which is exactly the full-document restyle this brief forbids.
- **D3 Range Card: tactical elegance.** The strongest Tarkov identity (olive,
  sand, brass, field-manual details) with solid legibility. But several choices
  drift from the shadcn idiom: monospaced figures everywhere, numbered sections
  and ledger rules, and 3/4/6/10/14 radii. The olive brings back the FIELD GLASS
  look the owner already moved away from. It also needs accent and glass-preset
  migrations, and it keeps the universal unfocused pause.

**Grafts taken into the winner:**

- **From D3:**
  - Brass as the default accent. It was D1's own fallback and the signature of
    the 2026-06 concept.
  - Lock-on (viewfinder) brackets, used in the opening and for keyboard focus
    on the map-select tiles.
  - Monospaced uppercase eyebrows for section labels, numbered on pages.
  - The graph-paper gun bench.
  - The marker palette as `--mk-*` tokens mirrored in `TOKEN_HEX`.
  - Whole-pixel control heights with `round()`.
  - `animation: none` for "animations off".
  - Dropping the SVG drop-shadow on sniper zones.
- **From D2:**
  - The glass fill formula, `floor + (1 - floor) * opacity`, which keeps the
    opacity slider and the presets meaningful without clamping them.
  - The outer keyline and `brightness(.8)` on dark glass.
  - `data-glass="solid"` to switch blur off entirely.
  - Theme-independent `--map-live` / `--map-cold`, and the minimap that is
    always dark.
  - Upcoming-quest names hidden until highlighted.
  - Inline setting descriptions.
  - A light-theme accent that is computed until it reaches 4.5:1.
  - The squadmate ping treated as information.
- **New in this spec:**
  - The brass-centred brand mark.
  - The "Lock-on" opening.
  - The `document.getAnimations()` unfocused pause.
  - The no-flash boot.

---

## 1. Rationale

**The job of the look.** MoA lives on a second monitor during a raid. It is
glanced at, not read: half a second to find your arrow and the extract, then
back to the game. Hierarchy has one task, which is to make what is alive
impossible to miss and everything else quiet. Elegance here is restraint plus
one signature.

**Why graphite and brass.**

- The components that dominate 21st.dev (shadcn/ui, Origin UI / coss, Aceternity
  and Kokonut sidebars, Sonner, Spotlight Card) share one grammar:
  - near-black surfaces that step up in lightness;
  - 6-13% white hairlines;
  - muted secondary text;
  - one accent for the primary action, focus and selection;
  - 32px controls and 8-12px radii;
  - 120-260ms motion.

  Graphite is that grammar, done carefully.
- Brass is the accent because:
  - it is the warm metal of cartridges, which is Tarkov's own vocabulary;
  - it reads premium without shouting;
  - it sits in the same hue family as the warm graphite, so the palette stays
    calm;
  - it gives dark ink 8.2:1 in the dark theme and white ink 5.6:1 in the light
    theme.

  Heat orange stays one click away in Settings.

**What changes from THERMAL:**

| THERMAL | GRAPHITE |
|---|---|
| Violet-black surfaces | Warm graphite (chroma ≤ 0.005) |
| Heat-orange default accent | Brass default accent (heat is still a swatch) |
| Stencil titles | Inter, sentence case. The stencil survives only in the wordmark |
| Glass on every surface | Glass only on map controls |
| Springs, glows, heat bars | Short expo-out motion, one lit indicator |
| Endless loops, an animation freeze while the game has focus | Capped loops paused with `getAnimations()` |
| A 105-473 ms WebGL opening | A compositor-only opening of about 2.2 s |

**What stays:**

- the Operator Rail layout (spine plus panel on the side the player picks);
- every Appearance knob;
- the marker palette;
- the dark map (now dark in both themes).

---

## 2. 21st.dev references

Per-component download and view counts are not public on 21st.dev. These
picks come from three sources:

- the "most bookmarked per category" lists in the 21st.dev blog;
- the Popular page (its unlabelled count, most likely saves);
- the most-viewed libraries: Aceternity 24M, Kokonut 16M, Magic UI 7.8M,
  Origin UI 4.4M.

Every pattern is re-specified with our own tokens: no code is copied and no
dependency is added (CSS and the Web Animations API instead of motion
libraries).

| Pattern | Source | What we take | Where in MoA |
|---|---|---|---|
| Sidebar (most bookmarked sidebar) | [Aceternity Sidebar](https://21st.dev/@manuarora700/components/sidebar), [shadcn Sidebar](https://21st.dev/@shadcn/components/sidebar), [Rail Panel Sidebar](https://21st.dev/@dhxwhy/components/rail-panel-sidebar) | Icon rail plus context panel, 32-34px rows, group labels, hover peek | Spine (56px) + rail panel (§7.3, §7.4) |
| Tubelight Navbar (most bookmarked nav) | [Tubelight Navbar](https://21st.dev/@ayushmxxn/components/tubelight-navbar) | The lit "lamp" indicator | 3×16 brass bar with a soft glow on the active spine item |
| Spotlight Card (most bookmarked card; 9.7k) | [Spotlight Card](https://21st.dev/@easemize/components/spotlight-card), Magic UI Magic Card | Pointer-following border light, one per view | Map-select board only (§7.7) |
| Expandable Tabs (most bookmarked tabs) | [Expandable Tabs](https://21st.dev/@victorwelander/components/expandable-tabs) | Icon tabs that reveal the selected label | Planner tabs inside the narrow rail |
| Vercel / Animated Tabs | [Vercel Tabs](https://21st.dev/@yadwinder/components/vercel-tabs), [Animated Tabs](https://21st.dev/@ibelick/components/animated-tabs) | Hover box plus sliding 2px underline | `.ui-tabs` |
| Liquid Glass Button (7.3k) | [Liquid Glass Button](https://21st.dev/@designali-in/components/liquid-glass-button) | Layered inset rim, hairline and keyline over blur | The map dock material only |
| Origin UI / coss primitives (Popular list) | [Popular components](https://21st.dev/community/components/popular), [Command](https://21st.dev/@originui/components/command) | 32px controls, 8px radii, 3px focus rings, 32px menu items, table rhythm | Buttons, inputs, select, slider, checkbox, menus, dialog, tables |
| Action Search Bar | [Kokonut Action Search Bar](https://21st.dev/@kokonutd/components/action-search-bar) | 120ms panel fade, 36px result rows, grouped results | Ammo search, item search, map picker |
| Sonner | [Sonner](https://21st.dev/@shadcn/components/sonner) | Corner stack, max 3, pause on hover | `.ui-toast` |
| Status Badge, Badge Delta | [Status Badge](https://21st.dev/@serafimcloud/components/status-badge), [Badge Delta](https://21st.dev/@serafimcloud/components/badge-delta) | Dot plus word pills, delta pills | Raid pill, link chip, KPI deltas |
| Empty State | [Empty State](https://21st.dev/@serafimcloud/components/empty-state) | Icon tile, title, one line, action | Every empty and no-results state |
| Kbd Button | [Kbd Button](https://21st.dev/@uiable/components/kbd-button) | 20px key chips | Hotkey hints, tooltips |
| Settings Panel (featured) | [Settings Panel](https://21st.dev/@aadixc0de/components/settings-panel) | Grouped cards with 48px rows | Settings modal |
| Dashboard with Collapsible Sidebar, Financial Markets Table | [Dashboard](https://21st.dev/@uniquesonu/components/dashboard-with-collapsible-sidebar), [Markets Table](https://21st.dev/@isaiahbjork/components/financial-markets-table) | KPI strip plus cards; dense tabular rows | Planner page, ammo table |

**Deliberately not taken:**

- WebGL, Spline and scroll heroes (most of the overall top 10);
- permanent glows;
- per-card pointer effects in grids;
- backdrop blur on large or full-width surfaces.

The 21st.dev guidance itself is one "wow" per view.

---

## 3. Principles

1. **Lightness is elevation.** In-flow surfaces never cast shadows; only
   floating layers do.
2. **Text never sits on glass it cannot win against.** Anything with text is
   opaque, except map cards, which have a measured legibility floor.
3. **One accent, one meaning.** Brass is used for the primary action, focus,
   selection indicators, switches that are on, and progress. Cyan means LIVE and
   nothing else.
4. **Colour always travels with a word, an icon or a dot.**
5. **Inter does the work.** Monospace is for codes and eyebrows; the stencil is
   for the wordmark.
6. **Motion confirms, it never performs.** It animates only transform and
   opacity, lasts 120-260ms, plays entrances once, and loops 3 times at most.
7. **The game comes first.** While MoA is unfocused it draws nothing it does
   not need to.
8. **Every value is a token, and every size multiplies its scale knob.**

---

## 4. Tokens

The blocks below are the complete replacement for `src/ui/tokens.css`. They
were checked on a scratch copy with these results:

- they parse with the repo's own lightningcss with no warnings;
- all 90 existing custom-property names are still declared (74 are added);
- every `var()` used anywhere in `src` still resolves;
- the `tokens.test.ts` regex finds the new literals for `TOKEN_HEX`, including
  the `--mk-*`, `--map-cold` and `--map-live` additions.

Contrast figures are WCAG ratios computed from these values.

### 4.1 Dark (default)

```css
/* ============================================================================
   GRAPHITE: design tokens (single source of truth for every window).
   Warm graphite surfaces, one brass accent, colour only where it means something.
   Elevation comes from lightness; glass is only for controls that sit on the map.
   tokens.test.ts reads the FIRST literal of --accent, --text-dim and --bg-sunken:
   keep the dark block first and TOKEN_HEX (src/ui/tokens.ts) equal to it.
   ========================================================================== */
:root {
  /* ---- Surfaces: warm graphite, OKLCH hue ~75, chroma <= 0.005 ---------------- */
  --bg-sunken: #090807;        /* deepest wells, segmented track, kbd */
  --bg: #0e0d0b;               /* canvas, title bar, spine, intro veil */
  --surface-1: #141311;        /* rail, pages, glass base */
  --surface-2: #1a1816;        /* cards inside panels, tables, raised rows */
  --surface-3: #22201e;        /* solid hover / pressed */
  --surface-overlay: #1c1b19;  /* NEW menus, popovers, dialogs, toasts */
  --surface-raised: #2a2826;   /* NEW segmented thumb, tooltip */

  /* One overlay ink drives every translucent state; the light theme flips it. */
  --tone: #fffaf2;                                                    /* NEW */
  --hover: color-mix(in srgb, var(--tone) 4.5%, transparent);         /* NEW */
  --pressed: color-mix(in srgb, var(--tone) 7%, transparent);         /* NEW */
  --selected: color-mix(in srgb, var(--tone) 8%, transparent);        /* NEW */
  --field: color-mix(in srgb, var(--tone) 3.5%, transparent);         /* NEW input fill */
  --border: color-mix(in srgb, var(--tone) 8%, transparent);          /* hairline */
  --border-strong: color-mix(in srgb, var(--tone) 13%, transparent);  /* dividers, control outlines */
  --border-hover: color-mix(in srgb, var(--tone) 18%, transparent);   /* NEW */

  /* ---- Text (contrast on --surface-1 / --surface-2) --------------------------- */
  --text: #edebe7;             /* 15.6 / 14.9 */
  --text-dim: #aba7a2;         /*  7.8 /  7.4 */
  --text-faint: #8c8884;       /*  5.3 /  5.0 (4.6 on --surface-3) */
  --text-ghost: #5f5c58;       /* NEW 2.8: disabled and decoration only */

  /* ---- Accent: brass. Settings > Appearance writes --accent-base / --accent-ink. */
  --accent: #c9a86a;           /* 8.2 on --surface-1; ink #10140f 8.2 */
  --accent-hover: color-mix(in srgb, var(--accent) 88%, var(--bg));
  --accent-pressed: color-mix(in srgb, var(--accent) 78%, var(--bg));
  --accent-ink: #10140f;       /* fallback; JS writes the max-contrast ink */
  --accent-soft: color-mix(in srgb, var(--accent) 12%, transparent);
  --accent-glow: color-mix(in srgb, var(--accent) 40%, transparent);
  --focus: color-mix(in srgb, var(--accent) 60%, transparent);       /* NEW focus outline */

  /* ---- Signals: always with a dot, icon or word. Soft fill = --soft-mix. ------- */
  --soft-mix: 14%;                                                     /* NEW */
  --live: #5ed9e6;             /* LIVE only: player, ping, connected (11.1) */
  --live-soft: color-mix(in srgb, var(--live) var(--soft-mix), transparent);
  --danger: #ed6865;           /* 6.0 */
  --danger-soft: color-mix(in srgb, var(--danger) var(--soft-mix), transparent);
  --warn: #f3ae51;             /* 9.7 */
  --warn-soft: color-mix(in srgb, var(--warn) var(--soft-mix), transparent);
  --info: #83abf4;             /* 8.0 */
  --info-soft: color-mix(in srgb, var(--info) var(--soft-mix), transparent);
  --success: #64cd8e;          /* NEW 9.4 (ballistics' missing token) */
  --success-soft: color-mix(in srgb, var(--success) var(--soft-mix), transparent);
  --quest: #ecd05a;            /* NEW quest yellow in the chrome (12.2) */
  --quest-soft: color-mix(in srgb, var(--quest) var(--soft-mix), transparent);
  --scav: #ef8f51;             /* NEW scav side (7.7) */
  --scav-soft: color-mix(in srgb, var(--scav) var(--soft-mix), transparent);
  --close-hover: #c42b1c;      /* NEW window close (white glyph 5.7) */
  --scrim: rgba(6, 5, 4, 0.6); /* NEW modal backdrop */
  --tooltip-bg: var(--surface-raised);  /* NEW */
  --tooltip-text: var(--text);          /* NEW */
  --switch-thumb: #e9e6e0;     /* NEW switch thumb when off */

  /* ---- Data-viz only (heat map, hot route). Never chrome. TS mirrors these. --- */
  --heat-0: #1b0a3a;
  --heat-1: #5b1a8c;
  --heat-2: #c2185b;
  --heat-3: #ff6f00;
  --heat-4: #ffd54f;
  --heat-5: #ffffff;
  --heat-scale: linear-gradient(90deg, var(--heat-0), var(--heat-1), var(--heat-2), var(--heat-3), var(--heat-4), var(--heat-5));
  --cold: #8fe9ff;             /* route in the chrome; RouteLayer LINE mirrors it */
  --glow-hot: 0 0 16px rgba(255, 111, 0, 0.28);
  --glow-cold: 0 0 14px rgba(143, 233, 255, 0.24);
  /* The canvas: one faint, static light from above. */
  --ambient:
    radial-gradient(1200px 640px at 50% -12%, color-mix(in srgb, var(--tone) 3.5%, transparent), transparent 70%),
    var(--bg);

  /* ---- On-map ink: the map stays dark in BOTH themes (never overridden) ------- */
  --map-bg: #0b0a09;                         /* NEW .map-stage, minimap well */
  --map-ink: #101208;                        /* marker and glyph outlines (unchanged) */
  --map-label: #ffffff;
  --map-label-dim: rgba(255, 255, 255, 0.64);                          /* NEW place names */
  --map-halo: 0 0 2px rgba(0, 0, 0, 0.92), 0 0 6px rgba(0, 0, 0, 0.55); /* NEW text-shadow */
  --map-chip: rgba(13, 12, 10, 0.82);        /* NEW quest-name pill */
  --map-live: #5ed9e6;                       /* NEW player / squad live colour on the map */
  --map-cold: #8fe9ff;                       /* NEW route stops on the map */
  --map-danger: #ff6b6b;                     /* NEW sniper / mine labels and zones */
  /* Marker palette: mirrors MARKER_COLORS (src/poi/registry.ts); add to TOKEN_HEX. */
  --mk-quest: #e8c254;
  --mk-upcoming: #9fb7cf;
  --mk-pmc: #45c878;
  --mk-scav: #d89a4a;
  --mk-transit: #4fb8d8;
  --mk-danger: #e05252;
  --mk-sniper: #ff2d2d;
  --mk-mine: #f08a24;
  --mk-key: #c9cdb8;

  /* ---- Typography ------------------------------------------------------------- */
  --font-ui: 'Inter Variable', 'Inter', 'Segoe UI Variable Text', 'Segoe UI', system-ui, sans-serif;
  --font-display: 'Inter Variable', 'Inter', 'Segoe UI Variable Display', 'Segoe UI', system-ui, sans-serif;
  --font-brand: 'Big Shoulders Stencil Display', 'Inter Variable', system-ui, sans-serif; /* NEW wordmark >= 28px only */
  --font-mono: 'JetBrains Mono Variable', 'JetBrains Mono', 'Cascadia Mono', Consolas, ui-monospace, monospace;

  --fs-nano: calc(11px * var(--font-scale, 1));        /* NEW eyebrows, tags, kbd, counts */
  --fs-micro: calc(12px * var(--font-scale, 1));       /* labels, hints, th, tooltips */
  --fs-caption: calc(13px * var(--font-scale, 1));     /* rows, menus, tabs, controls */
  --fs-body: calc(14px * var(--font-scale, 1));        /* body, root */
  --fs-heading: calc(15px * var(--font-scale, 1));     /* NEW panel / card / empty-state titles */
  --fs-body-lg: calc(16px * var(--font-scale, 1));
  --fs-title: calc(18px * var(--font-scale, 1));       /* dialog titles */
  --fs-display-sm: calc(20px * var(--font-scale, 1));  /* page titles (was 22, stencil) */
  --fs-stat: calc(24px * var(--font-scale, 1));        /* NEW KPI numerals */
  --fs-display: calc(28px * var(--font-scale, 1));     /* the one hero (was 30, stencil) */
  --lh-tight: 1.2;           /* NEW */
  --lh-snug: 1.35;           /* NEW */
  --lh-body: 1.5;            /* NEW */
  --lh-relaxed: 1.6;         /* NEW */
  --track-label: 0.06em;     /* uppercase eyebrows and tags (was 0.07em) */
  --track-wide: 0.14em;      /* NEW title-bar name; map place names use 0.12em */
  --track-body: -0.006em;    /* NEW 14px */
  --track-tight: -0.011em;   /* NEW 15-16px */
  --track-title: -0.015em;   /* NEW 18-20px */
  --track-display: -0.022em; /* NEW 24px and up */

  /* ---- Spacing (4px grid x density 0.8 / 1 / 1.18), unchanged ------------------ */
  --sp-0: calc(2px * var(--density, 1));
  --sp-1: calc(4px * var(--density, 1));
  --sp-2: calc(8px * var(--density, 1));
  --sp-3: calc(12px * var(--density, 1));
  --sp-4: calc(16px * var(--density, 1));
  --sp-5: calc(24px * var(--density, 1));
  --sp-6: calc(32px * var(--density, 1));
  --sp-7: calc(48px * var(--density, 1));
  --pad-panel: var(--sp-4);  /* NEW 16 */
  --pad-page: var(--sp-5);   /* NEW 24 */

  /* ---- Control heights follow density (compact / normal / roomy) --------------- */
  --h-xs: calc(24px + (var(--density, 1) - 1) * 10px);      /* NEW 22 / 24 / 26 */
  --h-sm: calc(28px + (var(--density, 1) - 1) * 20px);      /* NEW 24 / 28 / 32 */
  --h-md: calc(32px + (var(--density, 1) - 1) * 20px);      /* NEW 28 / 32 / 36 */
  --h-lg: calc(40px + (var(--density, 1) - 1) * 20px);      /* NEW 36 / 40 / 44 */
  --h-row: calc(34px + (var(--density, 1) - 1) * 20px);     /* NEW 30 / 34 / 38 list + table rows */
  --h-row-lg: calc(48px + (var(--density, 1) - 1) * 30px);  /* NEW 42 / 48 / 54 settings rows */
  --h-titlebar: 36px;        /* NEW fixed: drag region, caption buttons */
  --spine-w: 56px;           /* NEW mirrored in App.tsx chromeWidth */

  /* ---- Radius (corners preference) --------------------------------------------- */
  --r-xs: calc(4px * var(--radius-scale, 1));   /* NEW kbd, checkbox, tags */
  --r-sm: calc(6px * var(--radius-scale, 1));   /* was 5 */
  --r-md: calc(8px * var(--radius-scale, 1));
  --r-lg: calc(12px * var(--radius-scale, 1));
  --r-xl: calc(16px * var(--radius-scale, 1));  /* was 18 */
  --r-pill: 9999px;

  /* ---- Elevation: in-flow surfaces get none; only floating layers cast shadows -- */
  --edge: inset 0 1px 0 color-mix(in srgb, var(--tone) 5%, transparent);
  --elev-1: 0 1px 2px rgba(0, 0, 0, 0.35);
  --elev-2: 0 8px 24px -6px rgba(0, 0, 0, 0.55), 0 2px 6px -2px rgba(0, 0, 0, 0.35);
  --elev-3: 0 24px 64px -16px rgba(0, 0, 0, 0.7), 0 8px 20px -8px rgba(0, 0, 0, 0.4);

  /* ---- Motion ------------------------------------------------------------------ */
  --dur-fast: 120ms;   /* hover, press, colour, tooltip, menu exit */
  --dur-base: 180ms;   /* menus, dialogs, indicators, switch, page */
  --dur-slow: 260ms;   /* rail panel, map cards, toasts */
  --dur-grand: 420ms;  /* onboarding scenes only */
  --dur-exit: 140ms;   /* NEW every exit */
  --ease-out: cubic-bezier(0.16, 1, 0.3, 1);
  --ease-in-out: cubic-bezier(0.4, 0, 0.2, 1);
  --ease-in: cubic-bezier(0.4, 0, 1, 1);        /* NEW exits */
  --ease-pop: cubic-bezier(0.3, 1.25, 0.5, 1);  /* 2% overshoot: switch thumb, badge, intro dot */
  --ease-spring: linear(0, 0.075 5%, 0.234 10%, 0.411 15%, 0.574 20%, 0.708 25%, 0.81 30%, 0.884 35%, 0.935 40%, 0.967 45%, 0.987 50%, 0.998 55%, 1.004 60%, 1.006 70%, 1.003 85%, 1); /* 0.6% overshoot */
  --stagger: 24ms;     /* first mount of page cards only, max 6 */

  /* ---- Z scale ----------------------------------------------------------------- */
  --z-map-ui: 500;
  --z-rail: 800;
  --z-map-card: 900;   /* NEW replaces raw 900 */
  --z-modal: 1000;
  --z-toast: 1100;
  --z-titlebar: 1100;  /* NEW */
  --z-tooltip: 1200;
  --z-intro: 3000;     /* NEW replaces raw 3000 */
}

/* Whole-pixel control heights where round() exists (crisp hairlines at "roomy"). */
@supports (width: round(1.5px, 1px)) {
  :root {
    --h-xs: round(calc(24px + (var(--density, 1) - 1) * 10px), 1px);
    --h-sm: round(calc(28px + (var(--density, 1) - 1) * 20px), 1px);
    --h-md: round(calc(32px + (var(--density, 1) - 1) * 20px), 1px);
    --h-lg: round(calc(40px + (var(--density, 1) - 1) * 20px), 1px);
    --h-row: round(calc(34px + (var(--density, 1) - 1) * 20px), 1px);
    --h-row-lg: round(calc(48px + (var(--density, 1) - 1) * 30px), 1px);
  }
}

/* ---- Glass: only controls and cards that sit ON the map ------------------------
   Knob inputs are the "Frosted" defaults; appearance.ts writes the user's values
   on <html>. The opacity knob keeps its 0.15-1 range and its presets: each tier
   maps it onto a legibility floor instead of clamping it. */
:root {
  --glass-blur: 22px;
  --glass-opacity: 0.6;
  --glass-sat: 1.3;
  --glass-edge: 0.5;
  --glass-tint: #ffffff;
  --glass-dim: 0.8;                     /* NEW darkens the map seen through dark glass */
  --glass-keyline: rgba(0, 0, 0, 0.45); /* NEW outer 1px edge against bright map art */
  /* Icon-only docks: Clear .69 / Frosted .82 / Solid .96 (worst case .62). */
  --glass-fill-dock: calc((0.55 + 0.45 * var(--glass-opacity)) * 100%);  /* NEW */
  /* Text over the map (floor switcher, map / route / price cards, chips): .89 / .94 / .99. */
  --glass-fill-card: calc((0.84 + 0.16 * var(--glass-opacity)) * 100%);  /* NEW */
  --glass-bg:
    linear-gradient(color-mix(in srgb, var(--glass-tint) 5%, transparent), transparent 48px),
    color-mix(in srgb, var(--surface-1) var(--glass-fill-dock), transparent);
  --glass-bg-strong:
    linear-gradient(color-mix(in srgb, var(--glass-tint) 4%, transparent), transparent 48px),
    color-mix(in srgb, var(--surface-1) var(--glass-fill-card), transparent);
  /* NEW the same surfaces while the game has the focus: no blur. */
  --glass-bg-solid: color-mix(in srgb, var(--surface-1) 94%, transparent);
  /* NEW content panels (spine is --bg; rail, pages): opaque. The tint knob reaches them as a sheen. */
  --surface-panel:
    linear-gradient(color-mix(in srgb, var(--glass-tint) 3%, transparent), transparent 240px),
    var(--surface-1);
  --glass-filter: blur(var(--glass-blur)) saturate(var(--glass-sat)) brightness(var(--glass-dim));
  --glass-edge-light: color-mix(in srgb, #ffffff calc(var(--glass-edge) * 24%), transparent);
  --glass-hairline: color-mix(in srgb, var(--tone) calc(var(--glass-edge) * 18%), transparent);
  --glass-shadow:
    inset 0 1px 0 var(--glass-edge-light),
    inset 0 0 0 1px var(--glass-hairline),
    0 0 0 1px var(--glass-keyline),
    0 2px 6px -2px rgba(0, 0, 0, 0.3),
    0 16px 40px -18px rgba(0, 0, 0, 0.72);
}

/* The accent picked in Settings > Appearance arrives as --accent-base. */
:root { --accent: var(--accent-base, #c9a86a); }
```

### 4.2 Light theme, state blocks and motion switches

```css
/* ---- Light theme ("paper"): same structure, warm-black hairlines, white rim.
   Only the chrome flips: --map-*, --mk-*, --heat-* keep their dark-map values. */
:root[data-theme='light'] {
  color-scheme: light;
  /* JS writes --accent-light: #1c1b19 for near-white accents, else the accent
     darkened from 60% (in 2% steps) until it and its ink reach 4.5:1. */
  --accent: var(--accent-light, color-mix(in srgb, var(--accent-base, #c9a86a) 60%, black));
  --accent-hover: color-mix(in srgb, var(--accent) 90%, black);
  --accent-pressed: color-mix(in srgb, var(--accent) 80%, black);
  --accent-soft: color-mix(in srgb, var(--accent) 10%, transparent);
  --accent-glow: color-mix(in srgb, var(--accent) 35%, transparent);
  --focus: color-mix(in srgb, var(--accent) 55%, transparent);

  --tone: #1c1914;             /* flips --hover / --pressed / --selected / --edge tints */
  --field: #ffffff;            /* inputs are white wells with a border */
  --bg-sunken: #e9e7e3;
  --bg: #f4f2ef;
  --surface-1: #ffffff;
  --surface-2: #f7f6f3;
  --surface-3: #eeece8;
  --surface-overlay: #ffffff;
  --surface-raised: #ffffff;   /* segmented thumb on the grey --bg-sunken track */
  --border: rgba(28, 25, 20, 0.1);
  --border-strong: rgba(28, 25, 20, 0.16);
  --border-hover: rgba(28, 25, 20, 0.24);

  /* Text (contrast on white / --bg / --surface-3) */
  --text: #181613;             /* 18.1 / 16.2 / 15.3 */
  --text-dim: #4d4a46;         /*  8.8 /  7.9 /  7.5 */
  --text-faint: #6a6762;       /*  5.6 /  5.0 /  4.8 (4.6 on --bg-sunken) */
  --text-ghost: #a3a09b;       /*  disabled only */

  /* Signals darkened for paper: >= 4.6:1 on their own 10% soft fill */
  --soft-mix: 10%;
  --live: #006d82;
  --danger: #b13131;
  --warn: #955905;
  --info: #305eb7;
  --success: #117342;
  --quest: #7d6200;
  --scav: #a54b0e;
  --cold: #006d82;             /* the route in the chrome; the line on the map stays --map-cold */
  --scrim: rgba(28, 25, 20, 0.32);
  --tooltip-bg: #1c1b19;       /* tooltips invert in light */
  --tooltip-text: #f4f2ef;
  --switch-thumb: #ffffff;
  --glow-hot: 0 0 14px rgba(214, 84, 0, 0.18);
  --glow-cold: 0 0 12px rgba(0, 109, 130, 0.18);
  --ambient:
    radial-gradient(1200px 640px at 50% -12%, #ffffff, transparent 70%),
    var(--bg);

  --edge: inset 0 1px 0 rgba(255, 255, 255, 0.85);
  --elev-1: 0 1px 2px rgba(28, 25, 20, 0.08);
  --elev-2: 0 8px 24px -8px rgba(28, 25, 20, 0.16), 0 2px 6px -2px rgba(28, 25, 20, 0.08);
  --elev-3: 0 24px 56px -16px rgba(28, 25, 20, 0.22), 0 8px 20px -8px rgba(28, 25, 20, 0.1);

  /* Light glass over the (dark) map: same fills, no backdrop dimming */
  --glass-dim: 1;
  --glass-keyline: rgba(28, 25, 20, 0.12);
  --glass-shadow:
    inset 0 1px 0 var(--glass-edge-light),
    inset 0 0 0 1px var(--glass-hairline),
    0 0 0 1px var(--glass-keyline),
    0 2px 6px -2px rgba(28, 25, 20, 0.12),
    0 16px 40px -20px rgba(28, 25, 20, 0.28);
}

/* ---- After the light block (later rule wins at equal specificity) ----------- */
/* Solid glass (opacity >= 0.9, JS sets data-glass): no backdrop filter at all. */
:root[data-glass='solid'] { --glass-filter: none; }

/* The minimap overlay sits on the game: always the dark map-side values. */
:root.minimap-root[data-theme] {
  color-scheme: dark;
  --tone: #fffaf2;
  --text: #edebe7;
  --text-dim: #aba7a2;
  --border: color-mix(in srgb, #fffaf2 8%, transparent);
  --border-strong: color-mix(in srgb, #fffaf2 13%, transparent);
  --surface-2: #1a1816;
  --danger: #ed6865;
  --live: #5ed9e6;
}

/* ---- Reduced motion and "animations off": every duration token collapses ---- */
@media (prefers-reduced-motion: reduce) {
  :root { --dur-fast: 0ms; --dur-base: 0ms; --dur-slow: 0ms; --dur-grand: 0ms; --dur-exit: 0ms; --stagger: 0ms; }
}
:root[data-motion='off'] { --dur-fast: 0ms; --dur-base: 0ms; --dur-slow: 0ms; --dur-grand: 0ms; --dur-exit: 0ms; --stagger: 0ms; }
/* Toggled only from Settings, so the universal selector is acceptable here.
   `animation: none`, not 0.01ms: nothing can stop on its first frame, and no
   code listens for animationend. */
:root[data-motion='off'] *,
:root[data-motion='off'] *::before,
:root[data-motion='off'] *::after {
  animation: none !important;
  transition-duration: 0.01ms !important;
}
```

### 4.3 Measured legibility (worst cases)

**Dark theme**

| Pair | Ratio |
|---|---|
| `--text` / `--text-dim` / `--text-faint` on `--surface-1` | 15.6 / 7.8 / 5.3 |
| The same on `--surface-3` | 13.6 / 6.8 / 4.6 |
| The same on a `--selected` row | 12.8 / 6.4 / 4.3 |

On a selected row, meta text uses `--text-dim`.

**Light theme**

| Pair | Ratio |
|---|---|
| `--text` / `--text-dim` / `--text-faint` on white | 18.1 / 8.8 / 5.6 |
| `--text-faint` on `--bg-sunken` | 4.6 |

**Accent**

| Pair | Ratio |
|---|---|
| Brass on `--surface-1` | 8.2 |
| Ink on brass | 8.2 |
| Light-theme brass `#796540` on white | 5.6 |
| White ink on light-theme brass | 5.6 |

With the `inkFor` fix (§4.4), every built-in swatch gets an ink of 6.0:1 or
better in dark.

**Glass over pure-white map art**

These are the worst cases: opacity knob at 0.15, dark theme, `brightness(.8)`.

| Surface | `--text` | `--text-dim` | `--text-faint` |
|---|---|---|---|
| Card glass | 11.7 | 5.8 | 4.0 |
| Dock icons | 5.8 | | |

So `--text-faint` is never used on glass. At the Frosted default, card text is
13.9 and dim text is 6.9 over white.

### 4.4 Runtime contract (JS that writes or mirrors tokens)

- **`src/ui/tokens.ts`**: `TOKEN_HEX = { accent: '#c9a86a', textDim: '#aba7a2', bgSunken: '#090807', mapLive: '#5ed9e6', mapCold: '#8fe9ff', mkQuest: '#e8c254', mkUpcoming: '#9fb7cf', mkPmc: '#45c878', mkScav: '#d89a4a', mkTransit: '#4fb8d8', mkDanger: '#e05252', mkSniper: '#ff2d2d', mkMine: '#f08a24', mkKey: '#c9cdb8' }`.
  `tokens.test.ts` then guards the map colours held in TS:
  - `MARKER_COLORS` reads `TOKEN_HEX.mk*`;
  - RouteLayer `LINE` and the minimap `ROUTE_COLOR` read `TOKEN_HEX.mapCold`;
  - MarkerLayer's `#9fb7cf` reads `TOKEN_HEX.mkUpcoming`.
- **Default accent** (`appearance.ts`):
  - `ACCENTS` keeps every id and moves `brass` (`#c9a86a`, already a swatch) to
    index 0, so `DEFAULT_APPEARANCE.accent` is brass. `heat` stays in the list.
  - Add `migrateToGraphite` under a new key, `tc_look_graphite`. It runs after
    `migrateToThermal` and moves a save still on `#ff7a2f` (the untouched THERMAL
    default) to `#c9a86a`, once. Any other pick is kept.
  - Update `appearance.test.ts:98` to `'#c9a86a'`; the migration tests that use
    `DEFAULT_APPEARANCE.accent` keep passing.
  - If the owner prefers to keep heat as the default, change only the default
    literal, `TOKEN_HEX.accent` and the test, and skip the migration.
- **`inkFor`** returns whichever of `#10140f` and `#ffffff` gives more contrast,
  with no fixed threshold:
  - violet goes from 2.6 to 7.1:1;
  - red goes from 3.1 to 6.1:1;
  - the existing `inkFor` tests pass.
- **`--accent-light`**: JS writes it in every theme, and only the light block
  reads it.
  - A near-white accent (luminance above 0.6) gets `#1c1b19`.
  - Any other accent is darkened from a 0.60 keep in 0.02 steps until it reaches
    4.5:1 on `#ffffff` and on `#f4f2ef`, and its best ink also reaches 4.5:1.
    Every built-in swatch stops at 0.60 except mint, which stops at 0.56.
  - `--accent-ink` is `inkFor` of the colour actually shown. This ends today's
    drift between the JS (0.68) and the CSS (72%).
- **`data-glass`**: `root.dataset.glass = a.glass.opacity >= 0.9 ? 'solid' : 'glass'`.
  No clamp, slider or preset changes: the fill formulas map the whole 0.15-1
  range onto floors.
- **`--font-scale`, `--density`, `--radius-scale`, `--marker-scale`, `--label-scale`, `--map-brightness`, `data-theme`, `data-layout`, `data-motion`, `data-cone`**:
  unchanged.
- **`PlayerMarker.tsx:21`**: `var(--live)` becomes `var(--map-live)`.
  Otherwise the light theme would draw a dark-teal player on the dark map.

---

## 5. Typography

**Families.** All are installed already; no new package.

- **Inter Variable** for every UI string, including display sizes.
  - In `main.tsx`, import `@fontsource-variable/inter/opsz.css` instead of
    `index.css`. It is the same package and the same family name, and it adds
    the `opsz` 14-32 axis, so sizes of 20px and up draw with Inter Display
    letterforms. Cost: about 25 KB per subset.
  - The fontsource Inter subsets keep only `calt`, `ccmp`, `dnom`, `frac`,
    `locl`, `numr`, `pnum` and `tnum` (checked with fontTools in the Graphite
    audit). `font-variant-numeric: tabular-nums` works; `cv11`, `ss01`, `zero`
    and `case` do nothing, so don't declare them.
- **JetBrains Mono Variable** for:
  - codes: squad code, link code, API key, `.ui-input--mono`, logs;
  - the version string;
  - section eyebrows (§7.5).
- **Big Shoulders Stencil Display 800** (`--font-brand`) for the wordmark only:
  the opening (44px) and the onboarding welcome (48px).
  - Latin only: never for translated strings, never below 28px, never on the map.
  - The 600 import, and both Barlow Condensed imports, are dropped once nothing
    uses them.

**Scale** (all sizes × `--font-scale`; map text × `--label-scale` instead):

| Token | Size | Line height | Weight | Tracking | Use |
|---|---|---|---|---|---|
| `--fs-nano` | 11 | 16 | 500 eyebrows, 600 tags and counts | +0.06em caps; 0 otherwise | eyebrows (mono), tags, kbd, count badges, chart ticks, map meta; the absolute minimum |
| `--fs-micro` | 12 | 16 | 400/500 | 0 | field labels, hints, table headers, tooltips, meta lines |
| `--fs-caption` | 13 | 18 | 400 copy, 500 controls | -0.003em | rows, menus, tabs, controls, toasts: the workhorse |
| `--fs-body` | 14 | 20 | 400 | `--track-body` | body copy, lg controls, map-picker name (600) |
| `--fs-heading` | 15 | 20 | 600 | `--track-tight` | rail title, card titles, map-card titles, empty states, map tiles |
| `--fs-body-lg` | 16 | 24 | 400/500 | `--track-tight` | phone body, onboarding copy |
| `--fs-title` | 18 | 24 | 600 | `--track-title` | dialog titles |
| `--fs-display-sm` | 20 | 26 | 600 | `--track-title` | page titles |
| `--fs-stat` | 24 | 28 | 600, tabular | `--track-display` | KPI values |
| `--fs-display` | 28 | 32 | 600 | `--track-display` | the map-select hero, onboarding step hero |
| brand | 44 / 48 | 1 | 800 caps | +0.04em | opening wordmark / onboarding welcome |

**Rules.**

- **Weights.** UI uses only 400, 500 and 600. There are no 700/800 Inter
  headings (the THERMAL 800 titles go). 700 is used only for the minimap "N".
- **Case.** Sentence case for every title, button, tab, nav item, card name and
  dialog title. Uppercase is used only for:
  - eyebrows (mono, +0.06em);
  - tags such as FIR, PIN, PMC and SCAV (Inter 11/600, +0.04em);
  - the title-bar name (+0.14em);
  - map place names (+0.12em).

  The component pass removes `text-transform: uppercase` and positive tracking
  from every old stencil consumer: `.map-empty__title`, `.map-empty-card__name`,
  `.gs-title h2`, `.gs-stage-head h3`, `.price-card__head strong`,
  `.rail-panel__title`, `.ui-modal__title`, `.page-view__head h2`,
  `.qi-title h2`, `.bl-pick`, `.relay-screen h2` and the planner section titles.
- **Numerals.**
  - `font-variant-numeric: tabular-nums` on everything that updates or aligns:
    clock, counts, prices, tables, slider values, KPIs, the version chip.
  - The global `.mono` class (48 uses, no rule today) becomes
    `.mono { font-variant-numeric: tabular-nums; }` in Inter. Real codes use
    `--font-mono` explicitly.
- **Colour roles.**
  - `--text` is primary.
  - `--text-dim` is secondary: subtitles, table headers, field labels,
    eyebrows, inactive icons.
  - `--text-faint` is tertiary: hints, placeholders, counts, footers. It is used
    only on opaque surfaces.
  - `--text-ghost` is for disabled text only.
  - Placeholders are weight 400, so they never read as a chosen value.
- **Measure.**
  - Paragraphs are at most 64ch, dialog descriptions 60ch and empty-state copy
    44ch.
  - `text-wrap: balance` on titles; `text-wrap: pretty` on descriptions.
  - Row titles truncate to 1 line; item and quest names clamp to 2 lines.
  - Slot names and setting labels wrap and are never truncated.
- **CJK.** `:lang(ja) .ui-section-label, :lang(zh) .ui-section-label` use
  `--font-ui` with no caps and no tracking. `setupI18n` must keep `<html lang>`
  current.
- **Font-scale coverage.** The 97 hard-coded px font sizes map to tokens:

  | Old size | Token |
  |---|---|
  | below 12 | `--fs-nano` |
  | 12 | `--fs-micro` |
  | 13 | `--fs-caption` |
  | 14 | `--fs-body` |
  | 15 | `--fs-heading` |
  | 16-17 | `--fs-body-lg` |
  | 18-19 | `--fs-title` |
  | 20-22 | `--fs-display-sm` |
  | 24-26 | `--fs-stat` |
  | 28 and up | `--fs-display` |

  Fractional sizes (10.5px, 12.5px) go.

---

## 6. Materials, layout and the page rule

### 6.1 The material ladder

Every surface uses exactly one of these:

| Material | Fill | Blur | Used by |
|---|---|---|---|
| **Canvas** | `--ambient` (static) | none | `body`; the gaps of the floating layout |
| **Map** | `--map-bg` (both themes) | none | `.map-stage`, `.leaflet-container` |
| **Panel** (opaque) | `--bg` for the spine and title bar; `--surface-panel` for the rail and pages | none | Spine, rail panel, page views, title bar |
| **Overlay** (opaque) | `--surface-overlay` | none | Menus, popovers, dialogs, toasts, the `.bl-hits` dropdown; tooltips use `--tooltip-bg` |
| **Card glass** | `--glass-bg-strong` (.86-.99) | `--glass-filter` | Text that floats on the map: floor switcher, map / route / price cards, scav chip, raid-side ask |
| **Dock glass** | `--glass-bg` (.62-.96) | `--glass-filter` | Icon-only docks: zoom, tools; the settings glass sample |

**Inside a material:**

- cards are `--surface-2`;
- states use `--hover`, `--pressed` and `--selected`;
- wells use `--field` or `--bg-sunken`;
- raised controls get the `--edge` rim.

Floating layers (panels of the floating layout, cards, dialogs) carry
`--glass-shadow`, whose keyline separates them from bright map art. In-flow
surfaces carry no shadow.

The glass knobs reach the opaque panels only through:

- the tint, as a 3% sheen in `--surface-panel`;
- the edge, as the rim and hairline in `--glass-shadow`.

The Settings copy for the glass group becomes "Vidro dos controles sobre o mapa".

### 6.2 Shell geometry

- **Title bar.**
  - `var(--h-titlebar)` 36px, opaque `--bg`, `border-bottom: 1px solid var(--border)`.
  - No backdrop filter, because its backdrop never changes.
- **Floating layout** (default).
  - Shell padding 10, gap 10.
  - **Spine and rail join into one slab:**
    - the rail gets `margin-inline-start: -10px` (`-end` on `.shell--right`);
    - corner radii: spine `16 0 0 16` while the rail is open (16 all round when
      closed), rail `0 16 16 0` (mirrored for `.shell--right`);
    - a 1px `--border` seam between them.
  - Both pieces carry `box-shadow: var(--glass-shadow), var(--elev-3)` and no
    backdrop filter.
  - **`App.tsx` chrome width** (it mirrors `--spine-w` and the padding):

    ```ts
    const chromeWidth = appearance.layout !== 'floating' || compact.compact
      ? 0
      : 10 + 56 + (railSection && !pageOpen ? railWidth.width : 0) + 10;
    ```

    `FollowCamera` (reads `--chrome-w`) and MapInfoCard (queries
    `.spine, .rail-panel`) keep working unchanged.
- **Docked layout.**
  - Spine `--bg` with `border-inline-end: 1px solid var(--border)`.
  - Rail `--surface-panel` with the same border.
  - No radii, no shadows.
- **Map docks.**
  - One 44px-wide column on the chrome side, at
    `left: calc(var(--chrome-w) + 2px)` (12px from the slab; mirrored on
    `.shell--right`).
  - Floors at the top (12), tools centred, zoom at the bottom (12), 8px between
    groups.

### 6.3 Page-view background rule

Pages are Planner, Quest items, Gunsmith and Ammo. They are data screens, so
they never show the map.

1. **Opaque.** `.page-view` uses `background: var(--surface-panel)`. It never
   uses a `--glass-*` fill or a backdrop filter, in either layout and in any
   glass preset.
2. **The map is hidden behind a page.**
   - `.shell--page .map-stage { visibility: hidden; pointer-events: none; }` in
     both layouts (today only docked).
   - Docks, banners, the scav chip, the raid-side ask and map cards go with it.
   - Nothing is painted, composited or blurred behind a page.
   - Optional: FollowCamera skips `setView` while a page is open.
3. **Floating.**
   - The page is a card: radius `--r-xl`, `box-shadow: var(--glass-shadow), var(--elev-3)`, 10px from the spine.
   - The gaps show the static `--ambient` canvas.
   - **Docked:** flush, no radius.
4. **Inner surfaces are opaque too.**
   - Cards `--surface-2`.
   - Sticky headers (`.bl-table th`, `.gs-cat`, group headers) `--surface-1` or
     `--surface-2`, never a translucent fill that lets rows show through.
   - `.page-view > .gs` stays transparent so it inherits the page surface.
5. **Entrance.** `page-view-in`: opacity plus `translateY(4px)`, `--dur-base`,
   `--ease-out`, fill **backwards**.
6. **Content.** Max width 1120, centred; body padding `--pad-page`.

---

## 7. Components (numeric specs)

Values assume normal density, font scale 1 and corners 1. Where a token is
named, use the token, so that the density, text-size and corners knobs keep
working.

### 7.1 One state language

- **States.**
  - Hover: `--hover`.
  - Pressed: `--pressed`.
  - Selected: `--selected` plus an indicator.
- **Indicators.**
  - Spine: a lit bar (§7.3).
  - Rows, settings nav and the floor list: a `::before` bar, 2×16 at
    `inset-inline-start: 0`, vertically centred, radius `0 2px 2px 0`, `--accent`.
  - Tabs: a 2px underline.
  - Segmented: a raised thumb.
  - Chips: an `--accent-soft` fill.
  - Selected text and icons stay `--text`, not brass.
- **An accent fill appears only on:**
  - the single primary action of a view;
  - a switch that is on;
  - a checked checkbox;
  - the slider thumb;
  - progress;
  - an emphasis count badge;
  - an engaged map tool (soft fill).
- **Focus.**
  - `:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }`.
    This replaces the THERMAL 4px halo.
  - Rows and cells inside scrollers use offset -2px.
  - Inputs use their border plus ring (§7.12).
  - Containers focused by code (`.ui-modal`, `[tabindex='-1']`) never show an
    outline, so there is no orange frame on Settings.
- **Selection.** `::selection { background: color-mix(in srgb, var(--accent) 30%, transparent); color: var(--text); }`.
- **Disabled.** Opacity 0.5 and no shadow.
- **Scrollbars.**
  - 10px wide.
  - Thumb `color-mix(in srgb, var(--tone) 16%, transparent)` with a 3px
    transparent border (about 4px visible), 26% on hover, pill radius.
  - Transparent track.
- **Icons.** Phosphor regular.
  - 16 in controls and rows, 18 in docks and panel actions, 20 in the spine.
  - The fill weight only for the active spine item.
  - Never duotone, never glowing.
- **Brand mark** (`src/ui/BrandMark.tsx`, new). It is the Phosphor crosshair
  (regular path, MIT, already bundled) plus a centre dot:
  `<circle class="brand-mark__dot" cx="128" cy="128" r="20">` with
  `.brand-mark__dot { fill: var(--accent); }`. The crosshair is
  `currentColor`; the brass centre is the app's one signature.

  | Place | Size | Colour |
  |---|---|---|
  | Title bar | 16 | `--text-dim` |
  | Spine | 22 | `--text` |
  | Map-select | 40 | `--text-dim` |
  | Onboarding | 48 | `--text` |
  | Opening | 88 | `--text` |

- **Base `button` rule** (App.css; it also styles the minimap and phone windows):
  - Padding 6px 12px; `font: 500 var(--fs-caption)/1.35 inherit`.
  - Background `--pressed`, 1px `--border`, radius `--r-md`, colour `--text`.
  - Hover: `color-mix(in srgb, var(--tone) 10%, transparent)` with
    `--border-strong`.
  - Transitions use tokens; the raw 0.12s goes.

### 7.2 Title bar (`.titlebar`)

- **Bar.** Height 36, opaque `--bg`, bottom hairline, padding-left 12, gap 8,
  `z-index: var(--z-titlebar)`. Drag regions are unchanged.
- **`__mark`**: BrandMark 16, `--text-dim`.
- **`__name`**: Inter 11/600, uppercase, `--track-wide`, `--text-dim`. No
  stencil.
- **Link chip**: a 24px status pill (§7.14).
- **`__update`**:
  - 24 tall, padding `0 10px 0 8px`, pill radius.
  - Background `--accent`, text `--accent-ink`, 12/600, 14px icon, gap 6.
  - Hover `--accent-hover`.
  - Attention: a `::after` ring that scales from 1 to 1.35 and fades, 1.6s, 3
    runs (transform and opacity, no box-shadow keyframes).
  - Busy: opacity 0.7 plus a 12px spinner.
  - The yellow gradient and the lift go.
- **`__btn`** (caption buttons):
  - 46×36, 14px regular glyph in `--text-dim`.
  - Hover `--selected` with `--text`; active `--hover`.
  - **Close.** Hover background `--close-hover` with a `#fff` glyph (5.7:1).
    Active `color-mix(in srgb, #c42b1c 85%, black)`.

### 7.3 Spine (`.spine`)

- **Container.**
  - Width `--spine-w` 56, padding `8px 0`, gap 4.
  - Background `--bg` in both layouts; no backdrop filter.
  - Floating: slab rules (§6.2).
- **`__mark`**: a 40×40 box with BrandMark 22 in `--text`, margin-bottom 8. No
  glow, no animation.
- **`__btn`**:
  - 40×40, radius `--r-md`, 20px icons in `--text-dim` (8.1:1, was 3.7:1).
  - Hover `--hover` with `--text`, `--dur-fast`. Press: scale 0.96.
  - No lift, no spring. Disabled 0.35.
- **`__btn--active`** (Tubelight pattern):
  - Background `--selected`, icon `--text` in the fill weight.
  - `::before` indicator: 3×16 at `inset-inline-start: -8px` (the spine's outer
    edge), top 12, radius `0 2px 2px 0` (mirrored on `.shell--right`).
  - Indicator colour `--accent`, with a static `box-shadow: 0 0 8px var(--accent-glow)`.
  - Shown in both layouts; the floating `display: none` goes.
  - Entrance: scaleY 0.4 to 1 plus opacity, `--dur-base`, `--ease-out`.
- **Parked section** (the panel is closed but the section is remembered; needs a
  JS class): indicator at 35%, no fill, tooltip "Mostrar painel".
- **`__badge`**:
  - Top 3, right 3; 16 tall, min-width 16, padding `0 4px`, pill radius.
  - Inter 11/600, tabular.
  - Colours: background `--accent`, text `--accent-ink`, with a
    `box-shadow: 0 0 0 2px var(--bg)` cut-out ring.
  - A live squad count uses `--live` with `--bg-sunken` text.
- **`__rule`**: 24×1 `--border`, margin `6px 0`.
- **`__btn--update::after`**: inset 4, radius `--r-md`, 1px `--accent-glow`,
  opacity 0.2 to 0.8, 2.2s, 3 runs.
- **Tooltips.** On the map side, offset 8, open delay 80ms.

### 7.4 Rail panel (`.rail-panel`)

- **Container.**
  - Width `var(--rail-w)`; the default (356) and the hook's limits are unchanged.
  - Background `--surface-panel`; never translucent, no backdrop filter.
- **`__header`**:
  - Min-height 48, padding `12px 16px 8px`.
  - Title: `--fs-heading` 15/600, `--track-tight`, sentence case. The heat bar
    `::after` goes.
  - Actions: 28px tertiary icon buttons, gap 2.
- **`__map`**: padding `0 12px 12px`, `border-bottom: 1px solid var(--border)`.
  The picker trigger is 36 tall (§7.16).
- **`__body`**:
  - Padding `8px 8px 16px`. Rows add 8, so text sits 16 from the edge.
  - Sections are 16 apart.
  - When it scrolls: `mask-image: linear-gradient(#000 calc(100% - 16px), transparent)`.
- **`__footer`**: height 36, padding `0 16px`, top hairline, 12px `--text-faint`,
  tabular.
- **`__version`**: 20 tall, padding `0 8px`, radius `--r-sm`, `--hover` fill,
  mono 11/500 `--text-dim`; `--text` on hover.
- **Entrance.** `rail-panel-in-left` / `-right`: opacity plus
  `translateX(∓8px)`, `--dur-slow`, `--ease-out`, fill backwards. No blur, scale
  or spring.
- **`.rail-resizer`**: an 8px hit zone with a 1px line. The line is transparent
  at rest, `--border-hover` on hover and `--accent` while dragging.
- **Narrow panel.** `@container rail (max-width: 280px)`: paddings 16 → 12.
- **`.compact-exit`** moves from `planner.css` to `shell.css`: a 32px pill on
  `--glass-bg-strong`.

### 7.5 Section label: the eyebrow (`.ui-section-label`)

- **Type.** JetBrains Mono 11/500, uppercase, `--track-label`, `--text-dim`,
  line-height 16.
- **Rule.** `::after` is a 1px `--border` line (flex 1) after an 8px gap.
- **Count.** Mono 11, tabular, `--text-faint`.
- **Margins.** 20 above and 8 below (16 above inside the rail; 0 for the first
  label).
- **Numbered on pages only.** Inside `.page-view__body`:
  - `counter-reset: section`;
  - `.ui-section-label::before { counter-increment: section; content: counter(section, decimal-leading-zero); color: var(--text-faint); margin-inline-end: 8px; }`.

  It reads "01  NECESSIDADES ────── 3".
- **Field labels.** `.ui-field__label` is Inter 12/500 `--text-dim`, sentence
  case: no stencil, no caps.

### 7.6 List rows (quests, objectives, exits, squad, intel, best maps)

- **Box.**
  - Min-height `--h-row` 34, padding `7px 8px`, radius `--r-md`, gap 10.
  - 2px between rows, transparent background.
  - The `--bg-sunken` wells and accent borders go.
- **Leading.** A 16px icon in `--text-faint`, or a 28px tile (radius `--r-sm`,
  `--hover` fill, 1px `--border`).
- **Text.**
  - Title 13/500 `--text`, line-height 18, one-line ellipsis.
  - Meta 12 `--text-dim`.
  - Trailing values 12, tabular, right-aligned.
- **States.**
  - Hover `--hover`, 100ms.
  - `.hovered` (hovered on the map): `--hover` plus `inset 0 0 0 1px var(--border-strong)`.
  - `.pinned` / `.selected`: `--selected` plus the 2×16 indicator.
  - Keyboard focus: outline offset -2px.
  - Done or locked: 0.55.
  - Trailing actions fade from 0 to 1 over 100ms on `:hover` and `:focus-within`.
- **Objectives.**
  - Margin-top 4, padding-left 12.
  - Items: min-height 22, 12/400 `--text-dim`, a 4px bullet in `--text-faint`.
  - Hover `--hover` with `--text`; pinned `--accent-soft` with `--text`.
- **Group headers.** Sticky, 28 tall, eyebrow style, on an opaque `--surface-1`.
- **Spacing.** No dividers; 16 between groups. No stagger on live lists.
- **"Mostrar bloqueadas (35)"**: a 32px tertiary row, not bare text.
  - A 12px chevron that rotates 90° over `--dur-base`.
  - 13/500 `--text-dim` and a neutral count badge.
- **Intel.**
  - "Mostrar tudo / Ocultar tudo" moves into a 28px "⋯" header menu.
  - Group rows: 36 tall. A 12px chevron, 13/600 label, count badge and a sm
    switch.
  - Item rows: 30 tall, indent 28, in this order:
    - a 20×20 glyph chip (radius `--r-sm`, `color-mix(in srgb, <marker> 16%, transparent)`, 12px glyph);
    - the label, 13/400;
    - the count, 12, tabular, `--text-faint`;
    - a 16px checkbox.
  - Sticky group headers and a 16px bottom fade.
  - The labels in `src/poi/facets.ts` are localized.

### 7.7 Cards and the two featured effects

- **`.ui-card`.**
  - `--surface-2`, 1px `--border`, radius `--r-lg`, `box-shadow: var(--edge)`.
  - Padding: sm 12, md 16, lg 24.
  - Header: gap 4, title `--fs-heading` 15/600, description 13 `--text-dim`,
    28px tertiary icon actions at the top right.
  - Footer band: top hairline, `color-mix(in srgb, var(--tone) 2%, transparent)`,
    padding `12px 16px`, buttons right-aligned with gap 8.
  - `--interactive`: on hover, `--border-strong` plus a
    `linear-gradient(var(--hover), var(--hover))` overlay, 150ms. Active: scale
    0.995.
  - `--selected`: border `color-mix(in srgb, var(--accent) 45%, transparent)`
    plus an `--accent-soft` overlay.
  - `--sunken`: `--bg-sunken`, no rim.
- **Featured A: Spotlight** (21st.dev Spotlight Card / Magic Card). Map-select
  board only, one per app.
  - One pointer listener on the grid, rAF-throttled, writes `--mx` / `--my` on
    each tile, relative to that tile.
  - The tile's `::before` is
    `radial-gradient(240px circle at var(--mx) var(--my), color-mix(in srgb, var(--tone) 10%, transparent), transparent 70%)`.
  - It is masked to the 1px border ring with
    `mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)` and
    `mask-composite: exclude`.
  - A 4% inner glow sits behind it.
  - Fades in over `--dur-base` when the pointer enters the grid.
  - No animation loop; off with animations off.
- **Featured B: Lock-on brackets** (from the opening).
  - Keyboard `:focus-visible` on map-select tiles.
  - `::after` at inset -4 draws four 12px L-corners, 2px, in `--accent`, with 8
    linear-gradients (the same technique as `.intro__lock`).
  - Opacity plus scale 1.04 to 1 over `--dur-fast`.
  - It sits with a 1px accent border; there is no pointer code.

### 7.8 KPI tile (`.planner-stats > div`)

- **Grid.** `repeat(auto-fill, minmax(160px, 1fr))`, gap 12.
- **Tile.** Padding 16, radius `--r-lg`, `--surface-2`, 1px `--border`,
  `--edge`.
- **Label.** 12/500 `--text-dim`.
- **Value.** `--fs-stat` 24/600, tabular, `--track-display`. Unit: 13
  `--text-faint`.
- **Delta** (Badge Delta). A 20px pill, 11/600, on `--success-soft` or
  `--danger-soft`, with a 10px arrow.
- **Kappa progress.**
  - A 4px bar, radius 2.
  - Track `color-mix(in srgb, var(--tone) 8%, transparent)`, fill `--accent`.
  - "0/13" in 12, tabular.
- **Page width.** Rail layouts (`space-between` rows, `minmax(76px)`) are never
  reused at page width.

### 7.9 Data tables (`.bl-table`, planner tables, gunsmith stats)

- **Wrapper.** Radius `--r-lg`, 1px `--border`, `--surface-2`, overflow hidden
  (`overflow-x: auto`).
- **`th`.**
  - 36 tall, padding `0 12px`, 12/500 `--text-dim` (was faint, 3.06:1), sentence
    case. Numbers are right-aligned.
  - Sticky at top 0 on an **opaque** `--surface-2`, with a bottom
    `--border-strong` line.
  - Sortable headers are buttons:
    - radius `--r-sm`, padding `2px 6px`, hover `--hover`;
    - a 12px sort icon, `--text-faint` (`--text` on the active column);
    - `aria-sort` set.
- **`td`.**
  - Height `--h-row`, padding `0 12px`, 13px, tabular, numbers right-aligned.
  - 1px `--border` horizontal dividers, none after the last row. No zebra.
- **Rows.**
  - Hover `--hover`.
  - `.is-hover` (linked from the chart): `--selected` plus the indicator on the
    first cell.
  - `.is-seen`: `inset 2px 0 0 var(--info)`.
  - Best value: 600 weight plus a "melhor" tag on `--success-soft`.
- **Armour-class cells.** 24×20, radius `--r-xs`, 12/600, tabular, `--text`,
  with a calm tint instead of traffic-light fills with white text:

  | Class | Fill | Text |
  |---|---|---|
  | 0 | transparent | `--text-ghost` |
  | 1-2 | `color-mix(--danger 20%)` | `--text` |
  | 3 | `color-mix(--warn 20%)` | `--text` |
  | 4 | `color-mix(--success 18%)` | `--text` |
  | 5-6 | `color-mix(--success 30%)` | `--text` |

  A "Classe" header (24 tall, 11/600, `--text-faint`) spans the six columns.
- **"Não dá pra comprar agora".**
  - The group row is 32 tall on `color-mix(in srgb, var(--tone) 2.5%, transparent)`,
    with a 12px lock icon and 12/500 `--text-dim` text.
  - The rows after it are at 0.55, except the buy cell.
- **Inline bars.** 4px, radius 2, track at 8% tone, fill `--text-dim` (best:
  `--success`).
- **Long tables** (more than 200 rows) use `content-visibility: auto` on row
  groups, or virtualize.

### 7.10 Tabs and segmented controls

- **`.ui-seg`**.
  - **Track.**
    - Padding 3 and gap 2. The 3px is fixed: `Segmented.tsx` positions the
      thumb at `left: 3`.
    - `--bg-sunken` with `inset 0 0 0 1px var(--border)`, radius `--r-md`.
  - **Options.**
    - Height `calc(var(--h-md) - 6px)` = 26, padding `0 12px`.
    - 13/500 `--text-dim`, gap 6, 14px icons.
    - `--text` on hover and when selected.
  - **Thumb.**
    - Top and bottom 3.
    - Radius `calc(max(0px, var(--r-md) - 3px))`, so the corners nest.
    - `--surface-raised` with `inset 0 1px 0`, `0 0 0 1px var(--border)` and
      `0 1px 2px rgba(0,0,0,.3)`; in light: white with `--elev-1`.
    - Transform and width animate over `--dur-base` with `--ease-in-out`.
    - No accent underline, no gradient.
  - **Width.** The control sizes to its content. `--full` only for three options
    or fewer in a column of 360px or less. More than four options become a
    select.
- **`.ui-tabs`**.
  - A bottom hairline, gap 4.
  - Triggers: 32 tall, padding `0 10px`, radius `--r-sm`, 13/500 `--text-dim`.
    - Hover: `--text` on `--hover` (the Vercel-tabs hover box).
    - Selected: `--text`.
  - Indicator: 2px, radius 1, `--accent`, bottom -1. Transform and width animate
    over `--dur-base` with `--ease-in-out`; the existing JS measurement is kept.
- **Planner tabs in the narrow rail** (Expandable Tabs).
  - 32px icon-only triggers with 16px icons.
  - The selected trigger shows its label on `--selected`, padding `0 10px`.
  - The width changes at once; the label fades in over `--dur-base`. Layout is
    never animated.
  - At page width they are labelled underline tabs.

### 7.11 Buttons (`.ui-btn`) and icon buttons (`.ui-iconbtn`)

| Size | Height | Padding-x | Text | Radius | Gap | Icon |
|---|---|---|---|---|---|---|
| sm | `--h-sm` 28 | 10 | 13/500 | `--r-sm` | 6 | 14 |
| md | `--h-md` 32 | 14 | 13/500 | `--r-md` | 8 | 16 |
| lg | `--h-lg` 40 | 18 | 14/500 | `--r-md` | 8 | 18 |

- **primary** (at most one per view):
  - `--accent` fill, `--accent-ink` text, 1px transparent border.
  - `box-shadow: inset 0 1px 0 rgba(255,255,255,.22), 0 1px 2px rgba(0,0,0,.35)`.
  - Hover: `--accent-hover`.
  - Active: `--accent-pressed` with `inset 0 1px 1px rgba(0,0,0,.12)`, scale
    0.98.
  - No gradient, glow, lift or brightness filter.
- **secondary** (default): `--pressed`, 1px `--border`, `--edge`, `--text`.
  Hover: 10% tone with `--border-strong`. Active: `--hover`.
- **tertiary**: transparent, `--text-dim`. Hover `--hover` with `--text`; active
  `--pressed`.
- **ghost**: transparent, `--accent` text. Hover `--accent-soft`.
- **danger** (soft): `--danger-soft`, `--danger` text, 1px at 28% danger. Hover
  22%.
- **danger-solid** (new; final confirmations only):
  - Dark: `color-mix(in srgb, var(--danger) 78%, black)`, `#fff` text (4.8:1).
  - Light: `--danger`, `#fff` text (6.3:1).
- **Loading.** A 14px spinner in the icon slot, the width kept, `aria-busy`.
- **Transitions.** Background, border-colour, colour and box-shadow over
  `--dur-fast`; transform over 100ms.
- **Icon buttons:**

  | Size | Box | Icon | Radius |
  |---|---|---|---|
  | sm | 28 | 16 | `--r-sm` |
  | md | 32 | 18 | `--r-md` |
  | lg | 40 | 20 | `--r-md` |

  - The default is tertiary; press scale 0.94.
  - `aria-pressed`: `--accent-soft` with an `--accent` icon and
    `inset 0 0 0 1px color-mix(in srgb, var(--accent) 35%, transparent)`.
  - Danger hover: `--danger-soft` with `--danger`.

### 7.12 Inputs, select, field

- **Box.**
  - Height `--h-md` 32 (sm 28, lg 40), padding `0 10px` (lg `0 12px`).
  - Radius `--r-md`, `--field` fill, 1px `--border-strong`.
  - Text 13 (lg 14) `--text`; placeholder `--text-faint` at weight 400.
- **States.**
  - Hover: `--border-hover`.
  - Focus: no outline; border `color-mix(in srgb, var(--accent) 60%, transparent)`
    plus `0 0 0 3px color-mix(in srgb, var(--accent) 18%, transparent)`.
  - Invalid: border at 70% danger, ring at 22%.
  - Disabled: 0.5.
- **Leading icon.** 15px at left 10; the text starts at 32.
- **`--mono`**: JetBrains Mono 13 with +0.06em tracking.
- **Textarea.** Min-height 88, padding `8px 10px`, line-height 1.5.
- **Select.** Padding-right 30; a 14px chevron at right 10 in `--text-faint`
  (`--text-dim` on hover). The open list follows §7.16.
- **`.ui-field`**: gap 6.
  - Label 12/500 `--text-dim`.
  - Hint 12 `--text-faint`, line-height 1.45.
  - Error 12 `--danger` with a 12px icon.

### 7.13 Switch, checkbox, slider

- **Switch** (`.ui-toggle`).
  - Sizes: md track 32×18 with a 14px thumb, inset 2, travelling 14; sm 28×16
    with a 12px thumb travelling 12. No border.
  - Off: track at 16% tone plus `inset 0 0 0 1px var(--border)`; thumb
    `--switch-thumb` with `0 1px 2px rgba(0,0,0,.4)`.
  - On: track `--accent`, thumb `--accent-ink`.
  - Motion: the thumb transform takes `--dur-base` with `--ease-pop` (2%
    overshoot); the track colour takes 150ms.
  - No gradient, no glow. In Settings the whole row toggles.
- **Checkbox** (new `.ui-check`; it replaces the native checkboxes in Intel and
  objectives).
  - 16×16, radius `--r-xs`, 1px `--border-strong`, `--field`.
  - Checked: `--accent` with a 10px check (stroke 2) in `--accent-ink`.
  - Indeterminate: an 8×2 bar.
  - Colour-only transition, 100ms.
- **Slider.**
  - Track 4px, pill, 14% tone; an optional `--accent` fill from an inline
    `--pct`.
  - Thumb: 14px `--accent`, a 2px `--surface-1` border,
    `0 1px 3px rgba(0,0,0,.45)`. Hover scale 1.12; focus ring
    `0 0 0 4px color-mix(in srgb, var(--accent) 25%, transparent)`.
  - Value: 12, tabular, `--text-dim`, min-width 44, right-aligned.

### 7.14 Chips, pills, badges, tags, kbd

- **Chip** (`.ui-chip`).
  - Height 24 (sm 20), padding `0 10px` (sm `0 8px`), pill radius.
  - 1px `--border`, transparent, 12/500 `--text-dim`, gap 6, 6px dot.
  - Count: 11, tabular, `--text-faint`.
  - Clickable hover: `--hover` with `--text` and `--border-strong`.
  - Pressed: `--accent-soft`, border at 40% accent, `--text`.
  - No lift, no glow.
- **Status pill** (raid pill, link chip, connection, map-card chips).
  - Height 24 (raid pill 28), padding `0 10px`, pill, 12/500, gap 6, 6px dot.
  - Tone X: `--X-soft` fill, `--X` text, `1px color-mix(in srgb, var(--X) 22%, transparent)`.
  - Neutral: `--hover` with `--text-dim` and `--border`.
  - Always a dot or icon plus a word.
- **Count badge.**
  - 18 tall, min-width 18, padding `0 5px`, 11/600, tabular.
  - Neutral: `--pressed` with `--text`. Emphasis: `--accent` with `--accent-ink`.
  - Hidden at 0; capped at 99+.
- **Tag** (FIR, PIN, PMC, SCAV, "melhor").
  - 18 tall, padding `0 6px`, radius `--r-xs`, 11/600 uppercase +0.04em.
  - Outline variant: 1px `--border-strong`, `--text-dim`.
  - Solid variant: `--accent` with `--accent-ink`. `.pin-tag` and
    `.poi-toggle-btn.active` must use `--accent-ink`, not `--bg`.
- **Kbd** (`.ui-kbd`).
  - 20 tall, min-width 20, padding `0 5px`, radius `--r-xs`.
  - `--hover` fill, 1px `--border` (no 2px bottom border).
  - Inter 11/500, tabular, `--text-dim`; 4px between keys.

### 7.15 Tooltip and help

- **`.ui-tip`**.
  - `--tooltip-bg` with `--tooltip-text`; a 1px `--border-strong` in dark only.
  - Radius `--r-sm`, padding `4px 8px`, 12/500, line-height 16, max-width 260,
    `--elev-2`.
  - `--wide`: 320, padding `8px 10px`, 13/400, line-height 1.45.
  - Hint: 11, tabular, `--text-dim` (`--text-faint` would be 4.2:1 on
    `--surface-raised`).
- **Delays.**
  - The `Tooltip.tsx` default goes from 350 to 200ms; spine 80, HelpTip 120.
  - The gap stays 8.
  - Enter: `tip-in` (the `translate` property, because `Tooltip.tsx` writes an
    inline `transform`), `--dur-fast`. Exit: instant.
- **`.ui-help`**.
  - A 16px circle with a 24px hit area (`::before` inset -4).
  - 1px `--border-strong`, 11/600 `--text-faint`.
  - Hover and focus: `--text` with `--border-hover` and `--hover`. No accent.

### 7.16 Menus, popovers, select lists, search

- **Surface.**
  - `--surface-overlay`, 1px `--border-strong`, radius `--r-lg`, padding 4,
    `--elev-2`.
  - Min-width 180, max-height 340, side offset 4.
- **Items.**
  - 32 tall, padding `0 8px`, radius `--r-md` (12 - 4, nested), 13px (the name
    at 500), gap 8.
  - 16px icons in `--text-faint`.
  - Hover or active descendant: `--hover`.
  - Selected: `--selected` with a 14px check in `--text`.
- **Group labels.** The eyebrow style in `--text-faint`, padding `6px 8px 4px`.
- **Separator.** 1px `--border`, margin `4px -4px`.
- **Counts.** 12, tabular, `--text-faint`. The dotted leader goes.
- **Motion.** Enter: `menu-in` from the trigger, `--dur-base`. Exit: opacity,
  `--dur-fast`.
- **Map-picker trigger.**
  - `calc(var(--h-md) + 4px)` = 36, padding `0 10px`, `--field`, 1px
    `--border-strong`, radius `--r-md`.
  - Name 14/600; caret 12 `--text-faint`, rotating 180°.
  - Count 12, tabular: `--text-dim` above 0, `--text-faint` at 0, never accent.
  - Placeholder 14/400 `--text-faint`.
- **Search** (Kokonut Action Search Bar): ammo, items, map picker.
  - A field (§7.12) with a 16px search icon, a 20px clear button and a "Ctrl K"
    kbd hint.
  - Results use the menu surface with 36px items, grouped past 10 results.
  - The panel fades in over 120ms with `cubic-bezier(.23,1,.32,1)`.

### 7.17 Modal (`.ui-modal-backdrop`, `.ui-modal`)

- **Backdrop.**
  - `--scrim` plus `backdrop-filter: blur(6px)`.
  - `perf.css` removes the blur while the window is unfocused.
  - Fades over `--dur-base`. The violet radial goes.
- **Panel.**
  - `--surface-overlay`, opaque (not glass), 1px `--border-strong`.
  - Radius `--r-xl`, `box-shadow: var(--edge), var(--elev-3)`.
  - Widths: sm 400, md 520, lg 880. Max-height `min(86vh, 880px)`.
- **Header.** Padding `20px 20px 12px 24px`. Title `--fs-title` 18/600,
  `--track-title`, sentence case. Close: an sm IconButton (28).
- **Body.** Padding `0 24px 20px`; it scrolls, with a 16px bottom fade when
  scrollable.
- **Footer.** Padding `14px 24px`, top hairline, a 2% tone band, gap 8, actions
  right-aligned.
- **Motion.** Enter: `ui-pop`, `--dur-base`. Exit: `--dur-exit` with
  `--ease-in`, to opacity 0 and scale 0.98.
- **Alert.** A 40px `--danger-soft` circle with a 20px `--danger` icon; actions
  are a tertiary "Cancelar" and a danger-solid button.

### 7.18 Toast (Sonner)

- **Placement.** Bottom 20, on the map side away from the chrome, 20 from that
  edge.
  - `.app-container[data-rail-side='right']` puts it on the left. `App.tsx`
    writes the attribute; use it instead of `:has()`.
- **Size.** Width `min(360px, 100vw - 40px)`, min-height 44.
- **Surface.**
  - Radius `--r-lg`, `--surface-overlay` (opaque), 1px `--border-strong`.
  - Shadow `0 12px 32px -8px rgba(0,0,0,.6)`; `--elev-2` in light.
- **Content.**
  - Padding `10px 12px`, gap 10.
  - A 16px status icon: success `--success` (not `--live`), error `--danger`,
    warn `--warn`, info `--info`.
  - Message 13/500 `--text`; second line 12 `--text-dim`.
  - Action: a 24px tertiary button. Close: 20px.
  - No coloured left bar, no glow.
- **Lifetime.**
  - Success and info: 4000ms. With an action: 8000ms. Errors stay until
    dismissed.
  - Pause on hover and focus.
  - At most 3 stacked, gap 8, each older one scaled 4% down. `aria-live="polite"`.
- **Motion.** Enter `toast-in` over `--dur-slow`; exit over `--dur-exit`.

### 7.19 Empty state

- **Layout.** A centred column, gap 16, padding 32, max-width 400.
- **Icon tile.** 44px, radius `--r-lg`, `--hover` fill, 1px `--border`, `--edge`,
  a 22px `--text-dim` icon.
- **Title.** `--fs-heading` 15/600, balanced.
- **Copy.** 13, line-height 1.6, `--text-dim`, max 44ch, balanced.
- **Actions.** Primary plus tertiary, gap 8.
- **Copy rules.** At most three sentences. "No results" repeats the query and
  offers "Limpar filtros".
- **Phone.** The bare one-line phone message becomes this pattern.

### 7.20 Map-select board (`.map-empty`)

- **Rail.** Stays closed until a map exists, so the hero centres in the canvas.
- **Header.**
  - Mark: BrandMark 40 in `--text-dim`, no glow.
  - Title: `--fs-display` 28/600, `--track-display`, sentence case.
  - Subtitle: 14 `--text-dim`, max 56ch, balanced.
- **Grid.** `repeat(auto-fill, minmax(176px, 1fr))`, gap 12, max-width 820.
- **Tile** (`.map-empty-card`).
  - Padding `14px 16px`, radius `--r-lg`, `--surface-1`, 1px `--border`,
    `--edge`.
  - Name `--fs-heading` 15/600.
  - Meta 12, tabular, `--text-dim`:
    - "0 missões" (plural fixed) in `--text-faint` at 0;
    - above 0, `--text` with a 6px accent dot;
    - squad members with a 6px `--live` dot.
- **States.**
  - Hover: `--border-strong`, the `--hover` overlay and `translateY(-1px)` over
    `--dur-fast`. Active: scale 0.99.
  - Pointer: Spotlight. Keyboard focus: lock-on brackets (§7.7).
- **A 12th tile**, "Detectar pelo print": dashed 1px `--border-strong`, a 20px
  icon. It closes the orphan row.

### 7.21 Settings (modal lg 880)

- **Layout.** `200px | 1fr`, gap 24, min-height 460.
- **Nav.**
  - Items 32 tall, padding `0 10px`, gap 10, radius `--r-md`, 13/500
    `--text-dim`, 16px icon.
  - Hover `--hover` with `--text`.
  - `.is-on`: `--selected` plus the 2×16 indicator, `--text`. No accent text.
- **Groups.** Wrapped in `.settings-group` cards (`--surface-2`, 1px `--border`,
  `--r-lg`), with the eyebrow above (margins `20px 4px 8px`). A TSX wrapper, not
  `:has()`.
- **Rows** (Settings Panel pattern).
  - Min-height `--h-row-lg` 48, padding `10px 16px`, 1px `--border` between rows.
  - Label 13/500 `--text`.
  - Description 12 `--text-faint`, under the label, max 52ch, always visible. It
    replaces the "?" help whenever it fits in 90 characters.
  - The control column is 220 wide; switches size themselves.
- **Pane switch.** Opacity plus `translateY(4px)`, `--dur-base`.
- **Appearance tab.**
  - Swatches: 24px, gap 8. Selected:
    `0 0 0 2px var(--surface-2), 0 0 0 4px var(--text)` plus a 12px ink check.
  - Glass sample: 84px on `--map-bg`, with three 40% spots in `--live`, `--warn`
    and `--accent` (replaces the olive `#252b24`).
  - Marker preview: on `--map-bg` with a 16px grid of `rgba(255,255,255,.05)`;
    its sway runs 2 times.
- **Hotkeys.** `.hotkey-list` moves out of the lazy `planner.css`. Today it is
  unstyled until the Planner has been opened once.

### 7.22 Pages

- **Shared header** (`.page-view__head`, `.gs-top`, `.qi-head`).
  - Min-height 56, padding `12px 24px`, gap 16, bottom hairline.
  - Title `--fs-display-sm` 20/600, `--track-title`; subtitle 13 `--text-dim`.
  - Actions on the right, gap 8, at most one primary. A map picker in the
    header is 280 wide.
- **Body.**
  - Padding 24, content max-width 1120, centred.
  - Sections 24 apart, 12 inside; numbered eyebrows.
  - Card grids: `repeat(auto-fill, minmax(280px, 1fr))`, gap 16.
  - On first mount only, page cards stagger 24ms × index (max 6) with
    `ui-rise`.
- **Planner.**
  - A KPI strip (§7.8). Kappa carries the progress bar.
  - A profile card: a 140px label column plus the controls. No full-width
    `space-between` rows.
  - "Próximas sugeridas" as a table: Missão · Trader · Desbloqueia.
  - A raid-history card with an empty state and "Sincronizar logs antigos".
- **Quest items** (`.qi`).
  - **Toolbar.** 44 tall: search 240, chips, a BEAR/USEC segmented control and
    a scope segmented control.
  - **Grid.** `repeat(auto-fill, minmax(176px, 1fr))`, gap 12.
  - **Card.**
    - `--surface-2`, 1px `--border`, `--r-lg`, padding 12.
    - `content-visibility: auto; contain-intrinsic-size: auto 148px`.
    - Icon tile: 56px, `--r-md`, `--hover` fill.
    - Line 1: "23×" 15/600, tabular, `--text`, with an outline FIR tag.
    - Line 2: the name, 13/500, clamped to 2 lines.
    - Line 3: "3 missões", 12 `--text-faint`.
  - **States.** Done: 0.5 plus a 14px `--success` check. Open: spans 2 columns.
  - No orange or yellow text (the hard-coded `#ff9a5c`, `#ffd60a` and `#5ee07f`
    go).
- **Gunsmith.**
  - **Columns.** `264 | 1fr | 304` (`220 | 1fr | 272` below 1100px). Side panes
    are `--surface-1` with 1px `--border` dividers.
  - **`.gs-cat`**: sticky, 28 tall, opaque.
  - **Weapon rows.** 44 tall:
    - a 40×28 thumbnail on `--surface-3`, so dark guns stay visible;
    - the name, 13/500, on one line;
    - the calibre, 12 `--text-faint`, formatted "5.56×45 NATO".
  - **Bench stage.**
    - Background: `--bg`, plus `radial-gradient(60% 50% at 50% 45%, color-mix(in srgb, var(--tone) 5%, transparent), transparent 70%)`.
    - Graph paper: 24px lines at 3% tone, 120px majors at 5%. No olive.
    - Wires: 1px at 22% tone.
  - **Cells.**
    - Keep the 76×84 geometry and `BenchStage`'s EDGE 10 and GAP 6.
    - 92% `--surface-2`, 1px `--border`, `--r-md`.
    - Selected: border at 50% accent. Required but empty: dashed
      `--border-strong`. OK dot: `--success`, not `--live`.
    - Slot labels: 11/500, sentence case, `--text-dim`, two lines, never
      truncated.
  - **`.gs-pop`**: 380 wide (`BenchStage` clamps it to `W - 390`),
    `--surface-overlay`, `--r-lg`, `--elev-3`, `menu-in`.
  - **Stat bars.** 4px. Better shows `--success`, worse shows `--danger`, with
    deltas.
  - **Header.** An inline 240px preset name, one primary "Salvar", a secondary
    "Níveis" and a "⋯" menu.
  - **Trader levels.** A popover grid with a 120px label column.
- **Ammo.**
  - **Header.** A 320px combobox with a 32px weapon thumbnail.
  - **Layout at 1100px and wider.** A KPI card next to a chart card (min-height
    320), then the table (§7.9).
  - **Chart.**
    - Gridlines `--border`, axes `--border-strong`.
    - Ticks 11, tabular, `--text-faint`.
    - Class bands alternate a 2.5% tone, with 11/600 caps labels.
  - **Points.** Radius 4 (6 on hover):
    - buyable: `--text`;
    - not buyable: hollow, 1.5px `--text-ghost`;
    - best: `--success`;
    - hovered: a 2px `--accent` ring.
  - **Labels.** 11/500 `--text-dim` with `paint-order: stroke` and a 3px
    `--surface-2` stroke, nudged apart. Hover shows a `.ui-tip`.

### 7.23 Raid pill (`.raid-pill`)

- **Pill.** 28 tall, padding `0 10px`, `--live-soft` fill, 1px at 24% live,
  13/500 `--text`.
- **Dot.** 6px `--live`, 3 pulses.
- **Clock.** 13/600, tabular, `--text`. No text-shadow, no glow.
- **Side tag.** 20 tall, 11/600 caps: scav `--scav-soft` / `--scav`; PMC
  `--info-soft` / `--info`.

### 7.24 Onboarding

- **Size.** The modal is 640 wide; `.ob-root` keeps `min-height: 460px`.
- **Welcome.** BrandMark 48 plus the wordmark in `--font-brand` 800 at 48px,
  +0.04em.
- **Steps.** Titles 20/600; body 14, line-height 1.6, `--text-dim`.
- **Dots.** 6px `--border-strong`; the active one is an 18×6 `--accent` pill.
- **Scenes.** Drawn with `--surface-2` blocks and `--border` hairlines.
- **Arrow glow.** `rgba(61,220,151,.6)` becomes `--live`. `.ob-pos-ring` runs 3
  times.

### 7.25 Phone (`?view=phone`)

- **Bar.** 52 tall plus the top safe area, padding `0 16px`, `--surface-panel`
  with a bottom hairline. The negative right margin goes.
- **Controls.** Status pill with a dot. Buttons 40×40 with a 44px hit area and
  20px icons.
- **Empty state.**
  - An icon tile on `--live-soft`.
  - "Conecte ao PC" at 16/600.
  - Three numbered steps with mono indices.
  - A 40px primary "Tentar de novo".
- **Follow button.** A 44px circle on `--glass-bg-solid`. No backdrop filter on
  the phone.
- **Touch targets.** 44px or more everywhere.

---

## 8. Motion

### 8.1 Roles

| Token | Value | Role |
|---|---|---|
| `--dur-fast` | 120ms | hover, press, colour, tooltip, menu exit |
| `--dur-base` | 180ms | menus, dialogs, indicators, switch, page, pane |
| `--dur-slow` | 260ms | rail panel, map cards, toasts |
| `--dur-grand` | 420ms | onboarding scenes |
| `--dur-exit` | 140ms | every exit |
| `--ease-out` | `(.16, 1, .3, 1)` | every entrance |
| `--ease-in` | `(.4, 0, 1, 1)` | exits |
| `--ease-in-out` | `(.4, 0, .2, 1)` | things that slide between two resting places |
| `--ease-pop` | `(.3, 1.25, .5, 1)` | 2% overshoot: switch thumb, a badge appearing, the opening's dot |
| `--ease-spring` | `linear()` | 0.6% overshoot, optional; never on panels, dialogs, toasts or pages |

**Rules.**

- Only `transform` and `opacity` animate.
- Colour, border and box-shadow may only *transition*, in micro-interactions of
  180ms or less.
- Never animate `filter`, `backdrop-filter`, `width`, `height` or `box-shadow`
  keyframes. The one exception is the tab and segmented indicator width, which
  the existing JS measures.
- Entrances use `animation-fill-mode: backwards`, never `both`: a finished
  entrance holds no animated value. That keeps backdrop filters working and
  means nothing can stay invisible.
- Every duration comes from a token, so "animations off" and reduced motion
  reach it.

### 8.2 Shared keyframes

These replace every `thermal-*` keyframe and the blurred `glass-in` and
`rail-panel-in-*`. Define them once (`ui.css` / `shell.css`) and delete the
duplicates.

```css
@keyframes ui-fade { from { opacity: 0; } }
@keyframes ui-rise { from { opacity: 0; transform: translateY(4px); } }
@keyframes ui-pop { from { opacity: 0; transform: translateY(4px) scale(0.97); } }
@keyframes menu-in { from { opacity: 0; transform: translateY(-4px) scale(0.98); } }
@keyframes rail-panel-in-left { from { opacity: 0; transform: translateX(-8px); } }
@keyframes rail-panel-in-right { from { opacity: 0; transform: translateX(8px); } }
@keyframes glass-in { from { opacity: 0; transform: translateY(6px) scale(0.99); } }
@keyframes page-view-in { from { opacity: 0; transform: translateY(4px); } }
@keyframes settings-pane-in { from { opacity: 0; transform: translateY(4px); } }
@keyframes tip-in { from { opacity: 0; translate: 0 2px; } }
@keyframes toast-in { from { opacity: 0; transform: translateY(8px); } }
@keyframes ring-out { from { opacity: 0.8; transform: scale(1); } to { opacity: 0; transform: scale(1.35); } }
```

### 8.3 Per component

| Component | Motion |
|---|---|
| Buttons, rows, chips | Colour over `--dur-fast`; press scale 0.98 (icon buttons 0.94, spine 0.96, cards 0.995), 100ms. No lifts except the -1px on map tiles. |
| Focus ring | Appears at once. |
| Switch / checkbox | Thumb `--dur-base` with `--ease-pop` / colour only, 100ms. |
| Tabs, segmented, spine indicator | Transform (and width) over `--dur-base` with `--ease-in-out`. |
| Tooltip | `tip-in`, `--dur-fast`; exit instant. |
| Menus, popovers, map picker, `.gs-pop`, `.bl-hits` | `menu-in`, `--dur-base`, origin at the trigger; exit opacity over `--dur-fast`. |
| Dialog | Backdrop `ui-fade`, `--dur-base`; panel `ui-pop`, `--dur-base`; exit `--dur-exit` to opacity 0 / scale 0.98. |
| Toast | `toast-in`, `--dur-slow`; exit `--dur-exit`. |
| Rail panel | `rail-panel-in-*`, `--dur-slow`, fill backwards; closing is instant (it unmounts). |
| Floating spine, map / route / price cards, squad menu | `glass-in`, `--dur-slow`, fill backwards. |
| Page view, settings pane | `page-view-in` / `settings-pane-in`, `--dur-base`, fill backwards. |
| Page cards | First mount only: `ui-rise`, `--stagger` × index, max 6. Never on live lists (`.quest-list`, `.route-list`, `.locked-list`, `.best-maps__list`). |
| Count-up numbers | 400ms or less (`useCountUp` already jumps when motion is off). |
| Spotlight | Pointer-driven custom properties, fades in over `--dur-base`; no loop. |
| Map | No CSS transitions on Leaflet panes, image layers, markers or the minimap rotor (zoom flicker). POI highlight: scale 1.25 over `--dur-fast` with `--ease-pop`. |

**Removed outright:**

- the heat drift and the mark "breathe";
- the heat-bar width animation;
- springs on rows and cards;
- the primary-button lift and brightness;
- chip lift and glow;
- the raid-pill glow;
- the flowing route dashes.

### 8.4 Loops

None runs forever. Each rests in a defined final state.

| Loop | Duration | Runs |
|---|---|---|
| `.raid-pill__dot`, `.floor-live-dot`, `.squad-conn-connected .squad-conn-dot` (opacity) | 2s | 3 |
| `.tc-mk__ping`, main window and phone | 2.6s | 3 |
| `.tc-mk__ping`, minimap overlay | none | 0 (the overlay draws zero frames at rest) |
| `.tc-shared .tc-poi-glyph::after` (rests as a static ring at 0.6) | 1.8s | 3 |
| `.tc-poi-danger .tc-poi-glyph` (scale) | 1.4s | 3 |
| `.tc-route-stop--next::after` | 1.6s | 3 |
| `.spine__btn--update::after` | 2.2s | 3 |
| `.titlebar__update` ring (was 6) | 1.6s | 3 |
| `.ob-pos-ring` | 2.2s | 3 |
| `.appearance-marker__mk .tc-mk__dir` (settings preview) | 5s | 2 |
| `.tc-route-line` dashes | none | 0 |
| Spinners | 0.7-0.9s | only while mounted; paused when unfocused |
| `.tc-squadmate-ping.is-pinging` (one shot, information) | 0.9s | 1 per fresh position; it keeps playing while unfocused, rate-limited in `SquadmateLayer` to one per member per 3s so it can never become a de-facto loop |

### 8.5 Reduced motion and "animations off"

- **Reduced motion.**
  - Every duration token is 0.
  - The decorative loops get `animation: none` (`perf.css` §11.2).
  - Menus, tooltips and the dialog may keep an opacity-only fade of 120ms or
    less.
  - The opening uses its static fallback (§10.8).
- **"Animations off"** (`data-motion='off'`).
  - Durations are 0, every element gets `animation: none !important`, and
    transitions are 0.01ms.
  - `useCountUp` jumps to the value and the opening is skipped.
  - The Spotlight still follows the pointer, without the fade.

---

## 9. Map overlay rules

### 9.1 What may sit on the map

| Tier | Surfaces | Fill | Text allowed | Worst case (white art, opacity 0.15) |
|---|---|---|---|---|
| Panels | Spine, rail, title bar, pages, dialogs, toasts, menus | opaque | all roles | n/a |
| Card glass | Floor switcher, map / route / price cards, scav chip, raid-side ask | `--glass-bg-strong` 0.86-0.99 + blur | `--text`, `--text-dim` (never faint) | text 11.7, dim 5.8 |
| Dock glass | Zoom and tools docks | `--glass-bg` 0.62-0.96 + blur | icons in `--text` | icons 5.8 |
| Banners | `.shell-error`, `.shell-warn` | opaque `color-mix(in srgb, <status> 14%, var(--surface-1))` + 1px at 32% status | `--text` | n/a |
| Map labels | Exits, places, quest names | none: halo or chip | §9.5 | §9.5 |

- Text never sits directly on map art except map labels, which always have a
  halo or a chip.
- Every glass surface carries `--glass-shadow`: a top rim, an inner hairline,
  and the outer keyline that holds its edge against bright art.

### 9.2 Blur budget

- **At rest,** at most five blurred surfaces are on screen:
  - the dock column (up to three docks);
  - one map card;
  - one banner.

  Each is at most 380×480px.
- **Full-window blur** is allowed only for the modal scrim (6px), and only while
  the window has focus.
- **Never blurred:**
  - title bar, spine, rail and pages;
  - dialogs, toasts and menus;
  - tables, sticky headers and rows;
  - the minimap and the phone.
- **No blur at all** in three cases:
  - while the game has focus (§11.1);
  - with `data-glass='solid'` (opacity 0.9 or more);
  - behind a page.
- **No SVG filters on map paths.** The drop-shadow on `path.tc-zone-sniper` goes.
  The danger glyph keeps a single static drop-shadow.

### 9.3 Placement and map fit

- **Docks** (§6.2).
  - Radius `--r-lg`, padding 4, gap 2.
  - Buttons 36×36, radius `--r-md`, 18px icons in `--text`. Hover `--pressed`;
    pressed `--selected`.
  - An engaged tool gets `--accent-soft` with an inset 1px at 35% accent.
  - The tools-dock buttons go from 48 to 36.
- **Floor switcher.**
  - 148 wide. Rows 30 tall, 13/500; floor counts 11, tabular, `--text-dim`.
  - Selected floor: `--selected` plus the indicator (no inverted accent fill).
  - Auto/live: `--live-soft` with `--live` text and a 6px dot.
  - Optional: collapse it to a 44px current-floor button with a 160px popover.
- **Map cards.**
  - `z-index: var(--z-map-card)`, 340 wide (the price card 380), padding
    `14px 16px`.
  - Head: a 28px icon tile (quest: `--quest-soft` / `--quest`; extract:
    `--success-soft` / `--success`), title 15/600, meta 12 `--text-dim`.
  - Body: 13 `--text-dim`, line-height 1.5.
  - Chips: PMC `--info`, Scav `--scav`, shared `--accent-soft`, requirement
    `--warn`.
  - Screenshots: 160×96, `--r-md`, 1px `--border`.
  - `useCardPlacement` (hidden, then `left`/`top` written by JS) is unchanged.
- **Scav chip and raid-side ask.** 32px card-glass pills, 13/500. They centre on
  the visible map, not the window: `left: calc(var(--chrome-w) + (100% - var(--chrome-w)) / 2)`
  on `.shell--left`, mirrored on the right.
- **Map fit** (`fitBounds`).
  - Chrome side: padding `chromeWidth + 72` (12 gap + 44 docks + 16).
  - Every other side: 24.
  - The whole map then shows beside the chrome; today the right edge is clipped.

### 9.4 The map stage

- **Background.** `.map-stage`, `.leaflet-container` and the minimap use
  `--map-bg` in both themes. The light theme only flips the chrome, so the black
  coastline frame on a lilac canvas disappears.
- **Brightness.** The `--map-brightness` knob and its selectors are unchanged.

### 9.5 Label system

These rules apply to the main map, the minimap and the phone.

| Tier | Element | Spec |
|---|---|---|
| T0 | Player and squad markers (`.tc-mk*`) | Markup, classes and `--c` unchanged (`appearance.test.ts`). Disc ring 2px `#fff` plus 1px `rgba(0,0,0,.35)`. Highlight: scale 1.25 plus `drop-shadow(0 0 6px var(--accent-glow))`. |
| T1 | Exits (`.tc-poi-label`) | Inter 12 × `--label-scale`, 600, +0.01em, natural case, `--map-label`, `text-shadow: var(--map-halo)`. `-webkit-text-stroke` goes (it eats letterforms). Other players' exits at 0.55; requirement glyphs 14px; flare glows 3px. |
| T2 | Active quest names (`.tc-quest-label`) | 11 × `--label-scale`, 600, `--mk-quest` text on a `--map-chip` pill (7.7:1 even over white art). Radius 4, padding `1px 6px`, 1px `rgba(255,255,255,.08)` border, max-width 180 with ellipsis. |
| T3 | Places (`.tc-place-label`) | Inter 11 × `--size` × `--label-scale`, 600, uppercase, +0.12em, `--map-label-dim` (4.6:1 on mid-grey art), `text-shadow: 0 0 3px rgba(0,0,0,.75)`. No stencil, no glow. |
| T4 | Upcoming quests (`.tc-quest-upcoming`) | Glyph at 0.72 in `--mk-upcoming`. The name stays hidden unless highlighted: `.tc-quest-upcoming:not(.tc-hl) .tc-quest-label { display: none; }`. |
| Grid labels | `.tc-grid-label` | Mono 11 at 50% white; no stencil. |

- **Visibility.** Quest names show on hover, on pin, or at zoom ≥ min + 1. JS
  adds a zoom class on `zoomend`.
- **Collisions** (JS, on `zoomend` only).
  - Priority: player > squad > pinned quest > active quest > exit > place >
    upcoming.
  - On an overlap of more than 4px, the lower tier hides.
  - This ends the four-times-stacked "Carga Abandonada".
- **Size floor.** Map text is at least 11px × `--label-scale`, and never appears
  without a halo or a chip.

### 9.6 Markers, zones, route

- **Glyph outline.** `--map-ink`, round joins (unchanged).
- **Sniper ring.** `--mk-sniper`, 1.5px, dash 4 4, at 0.75; fill 8%.
- **Minefield.** `--mk-mine`, dash 2 4, fill 10%.
- **Other zones.** At most one neutral hue, `rgba(236,233,226,.5)`.
- **Route.**
  - The line is `--map-cold`, 3px, with a 1px `--map-ink` casing.
  - Hot stretches: 4px `--heat-3` (`HOT_LINE` mirrors it).
  - Stop rings use `--map-cold`. The next stop pulses 3 times.

### 9.7 Minimap overlay

The overlay is transparent and click-through, sits over the game, and never has
focus.

- **Well.**
  - `color-mix(in srgb, var(--map-bg) 90%, transparent)`, so `--text-dim` holds
    6.6:1 over a white scene.
  - 1px `rgba(255,255,255,.1)` border and an inner `0 0 0 1px rgba(0,0,0,.4)`
    ring.
  - `0 8px 24px rgba(0,0,0,.45)`.
  - Never a backdrop filter.
- **Tokens.** The `:root.minimap-root[data-theme]` block keeps it dark in both
  themes.
- **"N".** Inter 11/700 `--text`, top 6.
- **Raid clock.** Moves to the bottom rim (bottom 8), so it no longer collides
  with the N.
  - A 20px pill on `rgba(10,9,8,.72)`, 12/600, tabular.
  - Low time in `--danger` (was `#ff8a8a`). `#eceee8` becomes `--text`.
- **Exit names.** 11/600 with the map halo. Markers × 0.8, with no ping
  animation.
- **Idle.** An "Aguardando raid" chip, 20px.
- **Unlocked edit mode.** A 1px dashed `--accent` border.

### 9.8 Phone map

- The same tiers and tokens as the main map, with labels × 1.1.
- Opaque chrome and no blur.
- Touch targets 44px or more.

---

## 10. Opening animation: "Lock-on"

### 10.1 Concept

MoA is a tactical map companion and its mark is a crosshair, so the opening is
the sight acquiring the target and handing the app to you.

1. A map grid surfaces out of the canvas.
2. Two hairlines draw through the centre.
3. Four viewfinder brackets converge and lock.
4. The crosshair resolves.
5. Its brass centre lights up and sends one ping, the same shape as the LIVE
   signal.
6. The wordmark rises.
7. Then the crosshair flies a short arc into its permanent place on the spine
   while the veil lifts on the app.

The last frame of the opening is the first frame of the app.

It uses the new language throughout:

- graphite, hairlines and one brass point;
- expo-out motion with 2% overshoot at most;
- no glow, no blur, no WebGL.

It replaces `GlassIntro.tsx` + `glassReveal.ts`. That reveal had a WebGL2
shader and a 1024² SDF build that costs 105 ms at 1x and 473 ms at 4x on the
main thread, plus tens of MB of transient buffers.

### 10.2 When it plays

| Condition | Result |
|---|---|
| `appearance.intro === false` | Nothing mounts. |
| `data-motion='off'` (animations off) | Nothing mounts. |
| Started hidden in the tray (`--bandeja`) | It never plays: not at boot, and not later when the window is shown from the tray or by "game-launched". |
| Document hidden at mount, or it becomes hidden mid-way | Ends at once, no animation. |
| `prefers-reduced-motion: reduce` | Static fallback (§10.8). |
| Otherwise | Full play, main window only (never the minimap or phone). |

```ts
export type IntroMode = 'none' | 'static' | 'play';
export function introMode(o: {
  intro: boolean; animations: boolean; reducedMotion: boolean; hidden: boolean; inTray: boolean;
}): IntroMode {
  if (!o.intro || !o.animations || o.hidden || o.inTray) return 'none';
  return o.reducedMotion ? 'static' : 'play';
}
```

The tray flag comes from Rust. `started_in_tray()` already exists; expose it:

```rust
// src-tauri/src/startup.rs (register it in main.rs's generate_handler!)
#[tauri::command]
pub fn startup_in_tray() -> bool {
    started_in_tray()
}
```

The overlay mounts with only its veil, which is the window's own colour. It
waits for `invoke('startup_in_tray')` (a few ms) and the stencil font (150ms at
most) before choosing a mode, so nothing visible happens if it then decides
"none".

### 10.3 Timeline

Times are ms after `.intro--play` is set. That happens at most 150ms after
mount (the font wait), so the whole opening is at most about 2.25 s. A watchdog
removes the overlay 2.5 s after mount whatever happens.

| t (ms) | Element | Motion | Easing |
|---|---|---|---|
| 0-400 | Grid (64px squares, 7% tone, vignetted) | opacity 0→1, scale 1.06→1 | `--ease-out` |
| 120-620 | Hairlines H and V | scaleX / scaleY 0→1 | `--ease-out` |
| 380-780 | Lock brackets (132px box, 14px corners, 2px) | opacity 0→1, scale 1.6→1 | `--ease-out` |
| 560-960 | Crosshair (88px, `--text`) | opacity 0→1, scale 0.86→1 | `--ease-out` |
| 760-920 | Brass centre dot (13.75px) | scale 0→1 | `--ease-pop` |
| 780-1500 | Ping ring (1.5px `--accent`) | opacity 0.7→0, scale 0.2→2.4 | `--ease-out` |
| 900-1300 | Wordmark "TARKOV MOA" (stencil 800, 44px) | opacity 0→1, translateY 8→0 | `--ease-out` |
| 1300-1520 | Hold: the locked frame | none | none |
| 1520-1740 | Grid, hairlines, brackets, wordmark | opacity →0 | `--ease-in` |
| 1540-2060 | Crosshair + dot fly to the spine mark | translateX on one wrapper, translateY + scale on the other (a short arc) | X `(.65,0,.35,1)`, Y `(.33,0,.15,1)` |
| 1700-2060 | Veil | opacity 1→0 | `--ease-in-out` |
| 2060 | Swap (same task) | remove `html[data-intro]` (the real mark appears, identical) and unmount | none |

**Target of the flight.**

- `.spine__mark svg` (BrandMark 22).
- If the spine is not there (compact mode), `.titlebar__mark svg` (16).
- If neither exists (plain browser), or a dialog backdrop is open (first-run
  onboarding, where the real mark sits under a scrim), the mark instead fades
  in place (opacity 0, scale 0.96) with the veil, over 1700-2060.

The brass dot in the opening is the same circle as BrandMark's (its diameter
is 40/256 of the mark's size), so 13.75px × 0.25 lands on the spine's 3.44px
dot exactly.

### 10.4 Structure

```html
<div class="intro intro--play" role="presentation" aria-hidden="true">
  <div class="intro__veil"></div>
  <div class="intro__grid"></div>
  <div class="intro__h"></div>
  <div class="intro__v"></div>
  <div class="intro__lock"></div>
  <div class="intro__ping"></div>
  <div class="intro__fly-x"><div class="intro__fly-y">
    <div class="intro__mark"><!-- <BrandMark size={88} dot={false} /> --><span class="intro__dot"></span></div>
  </div></div>
  <div class="intro__word">Tarkov MoA</div>
</div>
```

These are 11 small nodes and about 9 composited layers. Every animated property
is `transform` or `opacity`.

### 10.5 Reference CSS (`src/intro/intro.css`)

This was parse-checked with the repo's lightningcss.

```css
/* src/intro/intro.css: the "Lock-on" opening (src/intro/Intro.tsx). */
.intro {
  position: fixed;
  inset: 0;
  z-index: var(--z-intro);
  contain: strict;
  --intro-grid: color-mix(in srgb, var(--tone) 7%, transparent);
  --intro-hair: color-mix(in srgb, var(--tone) 22%, transparent);
  --intro-lock: var(--text-dim);
}
.intro > * { position: absolute; pointer-events: none; }

/* The veil is the window's own background colour: the first frame changes nothing. */
.intro__veil { inset: 0; background: var(--bg); }

/* A map grid, vignetted into the veil (painted once, no mask). */
.intro__grid {
  inset: 0;
  opacity: 0;
  background:
    radial-gradient(closest-side, transparent 35%, var(--bg) 100%),
    linear-gradient(90deg, var(--intro-grid) 1px, transparent 1px) 50% 50% / 64px 64px,
    linear-gradient(var(--intro-grid) 1px, transparent 1px) 50% 50% / 64px 64px;
}

/* Reticle hairlines through the centre. */
.intro__h {
  left: 0;
  right: 0;
  top: calc(50% - 0.5px);
  height: 1px;
  background: linear-gradient(90deg, transparent, var(--intro-hair) 30%, var(--intro-hair) 70%, transparent);
  transform: scaleX(0);
}
.intro__v {
  top: 0;
  bottom: 0;
  left: calc(50% - 0.5px);
  width: 1px;
  background: linear-gradient(transparent, var(--intro-hair) 30%, var(--intro-hair) 70%, transparent);
  transform: scaleY(0);
}

/* Lock-on brackets: four 14px corners drawn by one element. */
.intro__lock {
  left: calc(50% - 66px);
  top: calc(50% - 66px);
  width: 132px;
  height: 132px;
  opacity: 0;
  transform: scale(1.6);
  background:
    linear-gradient(var(--intro-lock), var(--intro-lock)) 0 0 / 14px 2px no-repeat,
    linear-gradient(var(--intro-lock), var(--intro-lock)) 0 0 / 2px 14px no-repeat,
    linear-gradient(var(--intro-lock), var(--intro-lock)) 100% 0 / 14px 2px no-repeat,
    linear-gradient(var(--intro-lock), var(--intro-lock)) 100% 0 / 2px 14px no-repeat,
    linear-gradient(var(--intro-lock), var(--intro-lock)) 0 100% / 14px 2px no-repeat,
    linear-gradient(var(--intro-lock), var(--intro-lock)) 0 100% / 2px 14px no-repeat,
    linear-gradient(var(--intro-lock), var(--intro-lock)) 100% 100% / 14px 2px no-repeat,
    linear-gradient(var(--intro-lock), var(--intro-lock)) 100% 100% / 2px 14px no-repeat;
}

/* One brass ping, the LIVE signal's shape. */
.intro__ping {
  left: calc(50% - 44px);
  top: calc(50% - 44px);
  width: 88px;
  height: 88px;
  border: 1.5px solid var(--accent);
  border-radius: 50%;
  opacity: 0;
  transform: scale(0.2);
}

/* The flight to the spine: X and Y on two wrappers (different curves = a short arc). */
.intro__fly-x,
.intro__fly-y { left: 50%; top: 50%; width: 0; height: 0; }
.intro__fly-y { position: absolute; left: 0; top: 0; }

/* The mark: <BrandMark size={88} dot={false} /> plus an HTML dot (composited). */
.intro__mark {
  position: absolute;
  left: -44px;
  top: -44px;
  width: 88px;
  height: 88px;
  color: var(--text);
  opacity: 0;
  transform: scale(0.86);
}
.intro__mark svg { display: block; width: 100%; height: 100%; }
.intro__dot {
  position: absolute;
  left: calc(50% - 6.875px);
  top: calc(50% - 6.875px);
  width: 13.75px;           /* 88 x 40/256: the BrandMark dot at this size */
  height: 13.75px;
  border-radius: 50%;
  background: var(--accent);
  transform: scale(0);
}

/* The wordmark (Latin only; hidden when the stencil is not loaded in time). */
.intro__word {
  left: 0;
  right: 0;
  top: calc(50% + 76px);
  text-align: center;
  font: 800 44px/1 var(--font-brand);
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--text);
  opacity: 0;
  transform: translateY(8px);
}
.intro--no-word .intro__word { display: none; }

/* ---- Play: a fixed timeline, milliseconds from the moment .intro--play is set ---- */
.intro--play .intro__grid { animation: intro-grid 400ms var(--ease-out) forwards, intro-out 220ms var(--ease-in) 1520ms forwards; }
.intro--play .intro__h,
.intro--play .intro__v { animation: intro-settle 500ms var(--ease-out) 120ms forwards, intro-out 220ms var(--ease-in) 1520ms forwards; }
.intro--play .intro__lock { animation: intro-lock 400ms var(--ease-out) 380ms forwards, intro-out 220ms var(--ease-in) 1520ms forwards; }
.intro--play .intro__mark { animation: intro-lock 400ms var(--ease-out) 560ms forwards; }
.intro--play .intro__dot { animation: intro-settle 160ms var(--ease-pop) 760ms forwards; }
.intro--play .intro__ping { animation: intro-ping 720ms var(--ease-out) 780ms forwards; }
.intro--play .intro__word { animation: intro-lock 400ms var(--ease-out) 900ms forwards, intro-out 220ms var(--ease-in) 1520ms forwards; }
.intro--play .intro__veil { animation: intro-out 360ms var(--ease-in-out) 1700ms forwards; }
/* The flight itself (1540-2060 ms) is one Web Animation per wrapper, created by
   Intro.tsx right after the first frame with measured pixels and a computed delay. */

@keyframes intro-grid { from { opacity: 0; transform: scale(1.06); } to { opacity: 1; transform: none; } }
@keyframes intro-settle { to { transform: none; } }
@keyframes intro-lock { to { opacity: 1; transform: none; } }
@keyframes intro-ping { from { opacity: 0.7; transform: scale(0.2); } to { opacity: 0; transform: scale(2.4); } }
@keyframes intro-out { to { opacity: 0; } }

/* ---- Static fallback (reduced motion): the locked frame, no movement ---- */
.intro--static .intro__grid,
.intro--static .intro__lock,
.intro--static .intro__mark,
.intro--static .intro__word { opacity: 1; transform: none; }
.intro--static .intro__h,
.intro--static .intro__v,
.intro--static .intro__dot { transform: none; }

/* ---- Leaving (skip, static end): the whole overlay fades, opacity only ---- */
.intro.is-leaving { animation: intro-out 180ms var(--ease-in) forwards; pointer-events: none; }

/* While the intro is up, the real mark it lands on stays hidden (same frame swap). */
html[data-intro='spine'] .spine__mark,
html[data-intro='titlebar'] .titlebar__mark { opacity: 0; }
```

The opening runs on its own fixed timeline, so it uses literal durations
instead of `--dur-*`. It never runs with motion off, and reduced motion takes
the static path.

### 10.6 Script contract (`src/intro/Intro.tsx`)

1. **Mount.** `App.tsx` renders `<Intro onDone>` in the same commit as the
   shell, as it does today for `GlassIntro` at line 1046.
   - In `useLayoutEffect`:
     - if `intro` or `animations` is off, call `onDone()` with no paint;
     - otherwise set `document.documentElement.dataset.intro` to `'spine'` or
       `'titlebar'`.
   - The first paint shows the veil, which is identical to the window
     background.
2. **Decide.** In `useEffect`:

   ```ts
   const [inTray] = await Promise.all([
     inTauri() ? invoke<boolean>('startup_in_tray').catch(() => false) : Promise.resolve(false),
     Promise.race([document.fonts.load('800 44px "Big Shoulders Stencil Display"'), sleep(150)]),
   ]);
   ```

   - Compute `introMode({ …, reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches, hidden: document.hidden, inTray })`.
   - If the stencil is not loaded by then, add `.intro--no-word`. A
     fallback-font flash of the wordmark is worse than no wordmark.
   - `'none'`: `finish()`. `'static'`: set `.intro--static`. `'play'`: set
     `.intro--play` and record `t0 = performance.now()`.
3. **Schedule the flight** on the next `requestAnimationFrame`, when layout is
   clean and the measurement is cheap:

   ```ts
   const r = target.getBoundingClientRect();             // .spine__mark svg or .titlebar__mark svg
   const dx = r.left + r.width / 2 - innerWidth / 2;
   const dy = r.top + r.height / 2 - innerHeight / 2;
   const s = r.width / 88;
   const delay = Math.max(0, 1540 - (performance.now() - t0));
   const t = { duration: 520, delay, fill: 'forwards' } as const;
   flyX.animate([{ transform: 'none' }, { transform: `translateX(${dx}px)` }], { ...t, easing: 'cubic-bezier(.65,0,.35,1)' });
   flyY.animate([{ transform: 'none' }, { transform: `translateY(${dy}px) scale(${s})` }], { ...t, easing: 'cubic-bezier(.33,0,.15,1)' })
     .finished.then(finish, () => {}); // a cancelled flight rejects: ignore it
   ```

   - The flight is created up front with explicit pixels, so it runs on the
     compositor at 1540ms even if the main thread is busy then.
   - On `resize` before 1540ms, cancel both animations and schedule them again.
4. **Finish.** In one task:
   - remove the listeners;
   - `delete document.documentElement.dataset.intro`;
   - `onDone()` (unmount).

   The real mark appears in exactly the frame the copy disappears, at the same
   place and size.
5. **StrictMode.** The effects must be idempotent in development: cleanup
   cancels timers, animations and listeners.

### 10.7 Skip, hidden, watchdog

- **Skip.** `pointerdown` or `keydown` on `window`, in the capture phase, once.
  1. Delete `data-intro` first, so the real mark shows through.
  2. Add `.is-leaving`: the overlay fades over 180ms and stops taking pointer
     events.
  3. Unmount 200ms later, on a timer. The children's `animationend` events
     bubble to the overlay, so don't use them for this.

  The skip gesture is consumed; it never activates what is under the pointer.
  The app is interactive within 200ms of the skip.
- **Hidden.** `visibilitychange` to hidden calls `finish()` at once.
- **Watchdog.** `setTimeout(finish, 2500)` from mount. Nothing can hold the app
  back.
- **Errors.** Any exception in the opening calls `finish()`. An error boundary
  around `<Intro>` renders nothing on error.

### 10.8 Static fallback

Used for reduced motion:

- The locked composition (grid, hairlines, brackets, mark with its brass dot,
  wordmark) shows without any movement for 600ms.
- Then `.is-leaving` fades the whole overlay over 180ms, opacity only.
- There is no flight and no ping.
- The total is under 1 s, and it is skippable the same way.

It is also the composition used for screenshots and the store page.

### 10.9 No-flash boot

These make the opening start and end without a flash.

1. **Window background.** Add `"backgroundColor": "#0e0d0b"` to the main window
   in `tauri.conf.json` (supported since Tauri 2.1; the repo is on 2.11). The
   native window and the webview paint the dark canvas before any HTML.
2. **Pre-paint theme.**
   - `index.html` gets `<meta name="color-scheme" content="dark light">` and a
     tiny inline script before the module script. It sets `data-theme` and the
     `<html>` background from the saved appearance.
   - It skips the minimap: that window is transparent, and must never get a
     background.
   - CSP is `null`, so inline scripts are allowed.
   - `initAppearance()` removes the inline background afterwards.

   ```html
   <script>
     try {
       if (!/[?&]view=minimap\b/.test(location.search)) {
         var a = JSON.parse(localStorage.getItem('tc_appearance_v1') || '{}');
         var light = a.theme === 'light';
         document.documentElement.dataset.theme = light ? 'light' : 'dark';
         document.documentElement.style.background = light ? '#f4f2ef' : '#0e0d0b';
       }
     } catch (e) {}
   </script>
   ```

3. **Show the window after the first frame** (recommended).
   - Today Rust shows the main window in `setup`, before the page has painted.
   - Instead, the page calls the existing `main_show` command after its first
     frame (a double `requestAnimationFrame`), and only when `startup_in_tray`
     is false.
   - Rust keeps a 2 s fallback that shows the window anyway if the page never
     calls.
   - The first frame the player sees is then the veil, in their theme. A light
     theme no longer gets a dark frame.
4. **The end.**
   - The app has been mounted under the veil from the first commit. Its own
     entrance animations (spine, rail, onboarding dialog) finish underneath
     well before 1.7 s.
   - When the veil reaches 0, the app is at rest and the mark sits exactly on
     its counterpart.
   - The swap and the unmount happen in one task, so no frame shows both marks
     or neither.

### 10.10 Budget and acceptance checks

| Check | Target |
|---|---|
| Total time from mount | ≤ 2.5 s, enforced by the watchdog (typically 2.06 s + ≤ 150 ms font wait) |
| Main-thread work of the opening | No task over 50 ms. The whole opening's JS is under 5 ms: mount, one rect read, two `animate()` calls. |
| GPU | About 9 composited layers. Only transform and opacity. No filters, canvas or WebGL. |
| First frame | Equals the window background colour (`#0e0d0b` / `#f4f2ef`). |
| Last frame | Veil at 0 and the crosshair on the spine mark; the next frame is the app with the real mark. |
| Skip | App interactive in ≤ 200 ms; the skip click never reaches the app. |
| Gating | Unit tests for `introMode`. The tray start never mounts a visible overlay. Animations off mounts nothing. Reduced motion is static. |
| Deleted | `glassReveal.ts` and the 7 s guard. |

---

## 11. Performance rules

### 11.1 The game has the focus: pause, don't restyle

**The problem today.** `thermal.css` pauses everything with
`html.app-unfocused *, *::before, *::after { animation-play-state: paused !important; transition: none !important; }`.
A universal selector under a class that toggles on `<html>` makes Blink restyle
the whole document on every alt-tab: 7-86 ms measured. It also freezes entrance
animations on their first frame (`opacity: 0`). That is why a page or card
opened by an in-game screenshot stays invisible until MoA gets the focus.

**The rule.** Pause the *running loops* through the Web Animations API, which
needs no style recalculation. Let one *narrow* stylesheet rule hold loops that
start while unfocused. Leave one-shot entrances and transitions alone, so they
finish (all are 260ms or less).

This replaces `useStillWhenUnfocused` in `src/MainWindow.tsx`:

```ts
/**
 * While another window (the game) has the focus, this one holds still: the
 * loops that are running pause through the Web Animations API (no style
 * recalc), loops that start meanwhile wait (one narrow rule in ui/perf.css),
 * and one-shot entrances and transitions finish normally.
 */
function useStillWhenUnfocused() {
  useEffect(() => {
    const root = document.documentElement;
    const held: Animation[] = [];
    const isLoop = (a: Animation) => {
      const n = a.effect?.getTiming().iterations ?? 1;
      return n === Infinity || n > 1;
    };
    const resume = () => {
      for (const a of held.splice(0)) if (a.playState === 'paused') a.play();
    };
    const sync = () => {
      const away = document.hidden || !document.hasFocus();
      if (away === root.classList.contains('app-unfocused')) return; // focus + blur both fire: act once
      root.classList.toggle('app-unfocused', away); // narrow invalidation only (perf.css)
      if (!away) return resume();
      if (typeof document.getAnimations !== 'function') return; // jsdom
      for (const a of document.getAnimations()) {
        if (a.playState === 'running' && isLoop(a)) {
          a.pause();
          held.push(a);
        }
      }
    };
    sync();
    window.addEventListener('focus', sync);
    window.addEventListener('blur', sync);
    document.addEventListener('visibilitychange', sync);
    return () => {
      window.removeEventListener('focus', sync);
      window.removeEventListener('blur', sync);
      document.removeEventListener('visibilitychange', sync);
      root.classList.remove('app-unfocused');
      resume();
    };
  }, []);
}
```

**Notes.**

- The class is toggled first. `getAnimations()` then flushes only that narrow
  invalidation. Loops already paused by the CSS rule report `paused` and are
  left to CSS.
- A `pause()` / `play()` call through the API overrides `animation-play-state`
  for that animation, by spec. That is why the hook keeps its own list and
  resumes exactly what it paused. Animations whose element was removed come
  back `idle` and are skipped.
- Transitions (`CSSTransition`) and one-shots (`iterations` 1) are never paused.
  The squadmate's ping keeps playing while gaming, because it is information
  (§8.4).

### 11.2 `src/ui/perf.css` (all windows)

`main.tsx` imports it right after `./index.css`, so the minimap overlay and the
phone get the caps too. The minimap never loaded `thermal.css`, and its player
ping looped forever.

The performance block of `thermal.css` moves here, so nothing is lost when
`thermal.css` is deleted. This was parse-checked with the repo's lightningcss.

```css
/* src/ui/perf.css: imported in main.tsx right after './index.css', so the
   main window, the minimap overlay and the phone page all get it. */

/* 1. Nothing loops forever. Signals pulse at most 3 times and rest. (Set the count
      where each animation is declared; these !important caps are the guard.) */
.raid-pill__dot,
.floor-live-dot,
.squad-conn-connected .squad-conn-dot,
.tc-mk__ping,
.tc-shared .tc-poi-glyph::after,
.tc-poi-danger .tc-poi-glyph,
.tc-route-stop--next::after,
.spine__btn--update::after,
.titlebar__update,
.titlebar__update::after,
.ob-pos-ring {
  animation-iteration-count: 3 !important;
}
.appearance-marker__mk .tc-mk__dir { animation-iteration-count: 2 !important; }
.tc-route-line,
.minimap .tc-mk__ping { animation: none !important; }

/* 2. Another window (the game) has the focus. MainWindow pauses the loops that
      are running (document.getAnimations()); loops that START meanwhile wait here.
      Every selector ends in a class that only looping elements carry, so toggling
      html.app-unfocused restyles a few dozen elements, never the document.
      NEVER write `html.app-unfocused *` (measured 7-86 ms per alt-tab). */
html.app-unfocused .raid-pill__dot,
html.app-unfocused .floor-live-dot,
html.app-unfocused .squad-conn-dot,
html.app-unfocused .tc-mk__ping,
html.app-unfocused .tc-shared .tc-poi-glyph::after,
html.app-unfocused .tc-poi-danger .tc-poi-glyph,
html.app-unfocused .tc-route-stop--next::after,
html.app-unfocused .spine__btn--update::after,
html.app-unfocused .titlebar__update,
html.app-unfocused .titlebar__update::after,
html.app-unfocused .ui-spinner,
html.app-unfocused .titlebar__spin {
  animation-play-state: paused;
}
/* The follow camera keeps panning the map while the game has the focus: drop
   the few backdrop blurs so no frame re-blurs anything. */
html.app-unfocused .floor-switcher,
html.app-unfocused .tc-zoom-dock,
html.app-unfocused .tc-tools-dock,
html.app-unfocused .map-card,
html.app-unfocused .route-card,
html.app-unfocused .price-card,
html.app-unfocused .scav-chip,
html.app-unfocused .raid-side-ask {
  -webkit-backdrop-filter: none;
  backdrop-filter: none;
  background: var(--glass-bg-solid);
}
html.app-unfocused .ui-modal-backdrop {
  -webkit-backdrop-filter: none;
  backdrop-filter: none;
}

/* 3. Reduced motion: decorative loops rest in their final state. */
@media (prefers-reduced-motion: reduce) {
  .raid-pill__dot,
  .floor-live-dot,
  .squad-conn-connected .squad-conn-dot,
  .tc-mk__ping,
  .tc-poi-danger .tc-poi-glyph,
  .tc-route-stop--next::after,
  .spine__btn--update::after,
  .titlebar__update,
  .titlebar__update::after,
  .ob-pos-ring,
  .appearance-marker__mk .tc-mk__dir {
    animation: none !important;
  }
  .tc-shared .tc-poi-glyph::after { animation: none !important; opacity: 0.6; }
}
```

`.tc-poi-danger .tc-poi-glyph` and `.tc-shared .tc-poi-glyph::after` both end
in `.tc-poi-glyph`, which every POI carries, so a busy map restyles a few
hundred small glyphs per alt-tab (about 1 ms). If profiling shows more, give
the pulsing glyphs their own class (for example `tc-poi-glyph--pulse`) in the
marker markup.

### 11.3 Style and compositing hygiene

- **No universal or tag selector under a toggled state.** Any selector under a
  class or attribute that toggles at runtime (`html.app-unfocused`,
  `body.is-resizing-rail`, `html[data-intro]`, `[data-rail-side]`) must not end
  in `*`, in a bare pseudo-element, or in a tag. Its rightmost part must be a
  class carried by few elements.
- **No custom-property changes on `:root` for frequent toggles** (focus, hover,
  scroll, resize, unfocus). Changing an inherited custom property on `:root`
  restyles every element. Root custom properties change only from Settings.
  This is why the unfocused state sets `backdrop-filter` and `background` on
  named surfaces instead of flipping `--glass-filter`.
- **`:has()`** only with a direct and narrow subject; never over lists. Prefer an
  attribute written by JS (`data-rail-side`, `data-glass`).
- **Long grids and tables:** `content-visibility: auto` (Quest items cards,
  ammo rows beyond 200), or virtualization.
- **No `will-change` at rest.** No `filter` on large or moving layers. No
  backdrop filter on anything wider than 25% of the window.
- **Entrances:** `fill-mode: backwards` (§8.1).

### 11.4 How to verify

These are measured in the WebView2 DevTools on the game PC.

- **Alt-tab** (blur, then focus): each "Recalculate Style" is 2 ms or less and
  touches fewer than 1,000 elements. Before this change it was 7-86 ms with the
  whole document.
- **Unfocused at rest, a raid running, the map following the player:** no
  compositor frames other than map movement and information pings. Check with
  the Rendering → Frame Rendering Stats overlay.
- **Auto-opened page:** open Ammo by an in-game screenshot while the game has the
  focus, then look at the second monitor. The page is visible at once.
- **Minimap overlay:** zero frames at rest.

---

## 12. Do and don't

**Do**

- Use tokens for every colour, size, radius, z-index and duration. Multiply new
  sizes by their scale variable, with a `, 1` fallback.
- Keep text on opaque surfaces. Only map cards are glass, and only
  `--text` / `--text-dim` go on them.
- Give each view one accent fill. Show state with a fill plus an indicator,
  never with colour alone.
- Pair every status colour with a dot, an icon or a word. Cyan is LIVE only.
- Use Inter in sentence case; `tabular-nums` for numbers; mono for codes and
  eyebrows; the stencil for the wordmark.
- Hide the map behind pages, and keep it dark in both themes.
- Animate transform and opacity only. Entrances run once, last 260ms or less,
  and use fill backwards.
- Cap every loop at 3 runs, list it in `perf.css`, and give it a
  reduced-motion rest state.
- Test every new colour in the light theme and over bright map art.
- Localize every visible label (including `src/poi/facets.ts`).

**Don't**

- Don't write `html.app-unfocused *`, or any universal or tag selector under a
  toggled state.
- Don't flip custom properties on `:root` for focus, hover, scroll or unfocus.
- Don't put a backdrop filter on the title bar, spine, rail, pages, tables,
  sticky headers, menus, toasts or dialogs.
- Don't use gradient fills on buttons, switches, thumbs or titles. No heat bars.
  The only glows are the spine indicator, live dots and the map highlight.
- Don't use `--text-faint` on glass, or as the only label of something
  essential.
- Don't use the stencil below 28px, in translated text or on the map. No
  700/800 Inter in the UI.
- Don't put more than one "wow" effect in a view, or per-card pointer effects in
  grids.
- Don't use raw hex, raw px font sizes, raw z-index or `999px` in feature CSS.
  Use the tokens and `--r-pill`.
- Don't use `-webkit-text-stroke` on map labels, or SVG `filter` on map paths.
- Don't stretch rail rows (`space-between`) or segmented controls across a
  1,100px page.
- Don't copy code, text, icons or assets from the Questie app, or from any
  third-party app. Don't add dependencies for motion or effects.

---

## 13. Implementation order and coupled changes

1. **Performance first** (small, independent, highest value).
   - Add `src/ui/perf.css` and import it in `main.tsx`.
   - Replace `useStillWhenUnfocused`.
   - Delete the performance block from `thermal.css`.
2. **Tokens.**
   - Replace `tokens.css` (§4) and update `TOKEN_HEX`, which keeps
     `tokens.test.ts` green.
   - In `appearance.ts`: brass default plus `migrateToGraphite`, the max-contrast
     `inkFor`, `--accent-light` and `data-glass`. Update `appearance.test.ts:98`.
   - Add tests for the migration, for violet and red ink, and for
     `--accent-light`.
3. **Fonts.** In `main.tsx`: `inter/opsz.css`; drop the Barlow and stencil-600
   imports once nothing uses them.
4. **Primitives and shell.**
   - Restyle `ui.css`, `shell.css`, `index.css` (focus, selection, scrollbars)
     and the App.css base `button`.
   - Add `BrandMark`.
   - Update `chromeWidth` in `App.tsx` and add `data-rail-side`.
   - Wrap Settings groups in `.settings-group`.
5. **Retire `thermal.css`,** after its look is folded in and its keyframe
   duplicates are gone.
   - `--ease-spring`, `--stagger`, `--heat-1/2`, `--heat-scale` and `--glow-*`
     stay defined for compatibility.
6. **Feature CSS pass.**
   - About 150 hard-coded colours become tokens (`--success`, `--quest`,
     `--scav`, `--map-*`, `--mk-*`).
   - px font sizes become `--fs-*`, px spacing `--sp-*`, radii `--r-*`, z-index
     `--z-*`.
   - `.compact-exit` and `.hotkey-list` leave the lazy `planner.css`.
   - Dead rules go: `gs-slots`, `gs-stats`, `gs-cells`, `gs-dot`,
     `gs-pick-hint`, the duplicate `.gs-center` and `.bl-price`, `.squad-hint`,
     `.squad-leave`, `tc-grid-*`, the overridden dock fills.
   - Lazy chunks load after the base CSS and win equal-specificity ties. Keep
     feature selectors unique, or adopt `@layer` for every file at once
     (unlayered rules beat layered ones).
7. **Map.**
   - Label tiers and markers in App.css.
   - `PlayerMarker` uses `--map-live`.
   - MarkerLayer: upcoming names, the zoom class, collisions.
   - RouteLayer and minimap colours read `TOKEN_HEX`.
   - Rate-limit the squad ping.
   - Rework `minimap.css` and `phone.css`.
   - Remove the sniper path filter.
8. **Opening.**
   - Add `Intro.tsx` and `intro.css` (§10); delete `GlassIntro.tsx` and
     `glassReveal.ts`.
   - Rust: the `startup_in_tray` command and, recommended, the deferred show.
   - Add `backgroundColor` in `tauri.conf.json` and the pre-paint script in
     `index.html`.
9. **Docs.** Rewrite `DESIGN-SYSTEM.md` from this file.

**Risks to watch.**

- **Swapping tokens alone looks broken.** `--font-display` becomes Inter, so the
  old uppercase stencil rules read as generic caps until step 4 lands. Ship
  steps 2-5 together.
- **`--border` and `--border-strong` are now translucent.** Rules that use them
  as a solid *fill* render lighter over glass: `button:hover`, the slider track,
  the scrollbar thumb, `.squad-divider`, `.floor-switcher__rule` and the section
  rule. Check each one.
- **Until step 6,** the neon text colours (`#5ee07f`, `#ffd60a`, `#ff9a5c`)
  measure 1.3-1.9:1 in the light theme.
- **The opacity slider now changes only the map controls.** Users who liked a
  see-through rail will notice; the new Settings copy says so.
- **Pinned numbers in code:**
  - `Segmented.tsx` (3px padding);
  - `Tabs.tsx` and `Tooltip.tsx` (inline transforms; this is why the tooltip
    uses `translate`);
  - `BenchStage` (`.gs-pop` 380 and `W - 390`; cells 76×84, EDGE 10, GAP 6);
  - `.ob-root` (min-height 460);
  - the `tc-mk` and exit-badge markup (asserted by tests).

---

## 14. Provenance

- Values come from public shadcn/ui, coss (Origin UI) and Geist documentation;
  21st.dev component pages, blog and listings; Inter's own metrics; and WCAG
  contrast computed here from the token values (with glass composited by hand
  at the knob extremes). They were not read off screenshots.
- Nothing (code, text, icons or assets) was taken from, or modelled on, the
  Questie app.
- The brand mark is the Phosphor crosshair the app already ships (MIT). No
  dependency is added.
- The three directions and their research are summarized in §0. This file
  supersedes THERMAL and FIELD GLASS. The original problem statement (the app
  is glanced at during a raid) and the Operator Rail layout are kept from them.
