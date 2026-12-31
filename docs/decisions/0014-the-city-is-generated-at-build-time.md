# 14. The city is generated at build time and shipped as data

- Status: accepted
- Date: 2026-12-30
- Amends: [0005](0005-the-shape-of-kestrel-bay.md) and
  [0009](0009-kestrel-bay-is-an-authored-map.md) on where the generator runs, not on what it makes

## Context

The game took 7.3 s to appear on a fast desktop and 29 s at 20 Mbit/s with the
processor slowed four times. About 6.4 s of the first was `generateCity`, run
by every visitor to reach the same answer, because `CITY_SEED` is pinned.

A faster generator was looked for first. The profile is flat: the largest
single function is 0.7 s (reading which body of land a point is on), the
largest pass is the terrain at 1.8 s, and after the first ten functions it is
many at under 0.15 s. Halving all ten would leave over four seconds here and
four times that on a slow laptop.

## Decision

1. **`npm run build` generates the city once and emits it** as
   `assets/kestrel-bay-<hash>.bin`. The name is a hash of the contents, so the
   service worker precaches it and a changed city is a new file.
2. **`city/generate.ts` stays the one source of truth.** The packed city is
   never checked in, so it cannot be stale. Dev, the tests and every tool
   generate as before.
3. **`city/pack.ts` is the format**: plain values by column as JSON, the height
   field as differences from a slope, all gzipped. It knows nothing about cities, returns
   the tree to the last bit, and throws at what it could not return (NaN, minus
   zero, a class instance). No version number: the build writes and reads it
   with the same code.
4. **The provider seam is where it plugs in.** `loadKestrelBay` fetches it and
   `kestrelBay()` hands it out. A production build has no generator in it, so
   `kestrelBay()` there throws if nothing was loaded.

## Consequences

- 7.3 s became 1.7 s, and 29 s became 5.9 s (`node tools/loadtime.mjs`).
- The download grows by about 1.25 MB: 1.38 MB of city, less 0.13 MB of script
  that no longer ships. At 20 Mbit/s that is half a second, for 23 saved.
- Every browser now drives the same city. `Math.sin` may differ in its last bit
  between engines, and generating locally let that through.
- A build takes about 9 s longer.
- `City` must stay plain data. Two references to one object come back as two
  equal objects, so nothing may compare parts of the city by identity across
  lists. Nothing did.
- A production build cannot generate a city from another seed. Nothing asked it
  to; the tools that do run against the source.
- `City` data that is only needed by the generator is still shipped. Trimming it
  is possible and was not needed.
- To undo this, drop the build plugin and the condition in `kestrelBay()`.

## Checked by

`city/pack.test.ts` packs and unpacks the real city and compares every value and
key; `npm run pwa` unpacks the file in `dist/` and compares it with a fresh
generation, then plays it offline.
