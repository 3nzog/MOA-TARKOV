# Data snapshot

A copy of the tarkov.dev data the app needs, rebuilt every day by
[`.github/workflows/data-snapshot.yml`](../../.github/workflows/data-snapshot.yml).
The app is built with it, and an installed app downloads what changed since:
new data needs no new build.

## How it reaches the app

| What | How |
|---|---|
| quests (`base.json`, `locale-<lang>.json`) | from GitHub, kept 24 h ([`src/api/tarkov-dev.ts`](../../src/api/tarkov-dev.ts)); offline, the built-in copy |
| everything else | [`src/api/snapshotFiles.ts`](../../src/api/snapshotFiles.ts): `manifest.json` says which files changed, only those are downloaded, in the background; no panel waits for them |
| `wipe.json` | asked for every hour ([`src/wipe/wipe.ts`](../../src/wipe/wipe.ts)) |

Two rules:

- **After changing anything here, run `node scripts/snapshot-manifest.mjs`.** The
  daily job does; a test fails when the list is out of date.
- **Installed apps read these files with the code they have.** New optional
  fields are fine. For a change older code cannot read, raise `FORMAT` in
  [`scripts/lib/snapshot-manifest.mjs`](../../scripts/lib/snapshot-manifest.mjs):
  older apps then keep their built-in data until they update.

Commits that only touch data are titled `chore(data): …`: the app and the
group's database do not announce them as a new version.

## The files

- `base.json`, `locale-<lang>.json` — quests, maps and traders
  ([`scripts/fetch-snapshot.mjs`](../../scripts/fetch-snapshot.mjs)), with
  `wiki-links.json` (quest → wiki page) and `extract-items.json`.
- `progression.json` — quest prerequisites, level/faction gates, objective
  items, keys and found-in-raid flags; hideout station levels; crafts
  ([`scripts/fetch-progression.mjs`](../../scripts/fetch-progression.mjs)).
- `progression-<lang>.json` — item, quest-item, station and trader names.
- `prices.json` — flea and trader prices captured at `generatedAt`: an
  estimate, shown with its date.
- `ammo.json`, `weapons.json`, `weapons-<lang>.json`, `loot.json`,
  `map-labels.json` — ballistics, weapon bench, loot positions, place names.
- `wipe.json` — the seasons and the date of the next wipe, from
  [`data/wipe.json`](../wipe.json) (written by hand), the wiki and Steam
  ([`.github/workflows/wipe-date.yml`](../../.github/workflows/wipe-date.yml)).
- `manifest.json` — the hash of every file above (not `wipe.json`).
