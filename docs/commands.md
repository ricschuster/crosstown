# Commands

The full list, moved out of `CLAUDE.md` to keep session start small. `CLAUDE.md`
keeps the everyday ones and points here.

Every tool in `tools/` opens with a comment saying what it measures, why it
exists and how to call it; read that before running one. A **guard** exits
non-zero and is a gate; a **report** asserts nothing.

Everyday:

- `npm run dev` - dev server with HMR (http://localhost:5173)
- `npm run typecheck` - `tsc --noEmit`; run before considering a change done
- `npm run test` - unit tests + playtests; `npm run playtest` is just the
  headless playtests (drive `CityWorld`, assert outcomes)
- `npm run build` - typecheck + production build to `dist/`
- `node tools/loadtime.mjs` - report: how long `dist/` takes to appear, as is and
  throttled; run it after `npm run build`
- `npm run pwa` - check the city in `dist/` is the one the generator makes, then
  serve it, cut the network, check the game still loads

Looking (every real bug in the city so far was found by looking, not by a test):

- `node tools/carview.mjs <body> <colour> <dir>` - one procedural car on a
  plain background from five angles, the input to the image-to-3D pilot
  (`tools/trellis/`, docs/research/car-pilot-trellis.md); our own model only
- `npm run city` - the city from above to `screenshots/citymap.png`;
  `-- --terrain` is the land alone, `-- --seed N` another seed
- `npm run cityshot` - the 3D city from fixed viewpoints, own server;
  `-- --view at --at x,z,heading` stands the car anywhere
- `node tools/carsheet.mjs OUT.png` - every car body on one contact sheet, drawn by
  the game itself, with each one's draw calls and triangles; `HOUR`, `NAMES` and
  `ANGLES` narrow it. Run it after touching `scene/carbodies.ts` or `carshape.ts`
- `npm run soundcheck` - guard: the game's sound rendered offline and measured
  (clipping, NaN, loudness, pitch against revs, silence when paused or muted,
  voices let go, the music's loop points and changes); `-- --out <dir>` also
  writes the effects demo and the music to listen to. It cannot
  say whether anything sounds good
- `npm run sketch` - a *drawing* of a candidate map, touching nothing in
  `src/`; the cheapest place to answer a question about the city's shape

Driving and pursuit:

- `npm run citylap` - guard: a reference driver round every route, empty and
  with traffic, and against the ladder. The only driving baseline; compare to
  `docs/city-baseline.json` after touching `constants.ts`, re-record with
  `-- --out docs/city-baseline.json`. A route that comes back faster with
  traffic, or does not finish, fails it (#210)
- `npm run drivers` - report: the same routes for four driver tiers. Its route
  flag moves with the driver as much as the route; never read it as "this
  route is bad"
- `npm run playthrough` - report: the whole game at every level, through the
  only driver with the skill model (`patrol` and `endings` drive perfectly)
- `npm run chase` - report: the second half of a ladder fight on its own, ten
  rivals many times over: attempts each car took, and why the rest got away.
  A minute, where `ladder` takes ten; `--trace --rank 4` prints one by the second
- `npm run racebench` - report: the first half of a ladder fight on its own, ten
  rivals many times over, with the police and a solid field: how often a driver
  wins at each rung. `--skill 0.6`, `--rank 4`, `--nopolice`, `--trace`
- `npm run ladder` - report: one new save played from nothing up the ladder,
  driving to every start line, race, chase and repair; says where it stops and
  exits non-zero if that is short of the tenth rival. Several minutes; the
  driver is slower than a person, so its failures are a ceiling on difficulty.
  `--skill 0.6`, `--seed 3`, `--tries 20`, `--difficulty relaxed`
- `npm run pace` - guard: an undamaged car outruns every heat level
- `npm run endings` - report: busted / escaped / neither per heat level; watch
  "neither"
- `npm run patrol` - report: twenty minutes of free roam with the police live
- `npm run trafficview` - report: traffic on screen against the reference's
  0.60 a second
- `npm run mapfit` - report: the network's pace profile (ADR-0011 wants about
  60% of top speed); used for an area's pace check

Map guards and reports:

- `npm run ramps` - guard: every ramp can be climbed
- `npm run grades` - guard: no arterial or boulevard is steeper than
  `cutAndFill`'s cap
- `npm run plan` - guard: the authored plan (#272) still fits the generated
  ground; `-- --draw` over the relief
- `npm run groundfit` - report: how every set piece sits on the ground

Authoring (an editor loop: export, edit in the browser, sync back):

- `npm run roadexport` / `roadsync` - the road editor and
  `docs/roads-edited.json`
- `npm run freewayexport` / `freewaysync` - the freeway loop editor and
  `city/freeway.ts`
- `npm run propexport -- --place P` / `propsync -- --place P` - an area's
  editor (props, houses, roads, yards); places are the table in
  `tools/suburbs.mjs`
- `npm run collectibles` - the billboards, speed cameras, gates and stacks,
  which are data (`city/foundplaces.ts`, #469). With no option it lists the ones
  the city has changed around: run it after drawing a road. `-- --add billboard
  x,z` (or `camera`, `gate`, `stack`; metres) stands one on the nearest kerb,
  `-- --retire id` takes one out, `-- --record` numbers boards placed in the
  prop editor, `-- --refit` corrects heights after ground was regraded. A save
  knows a board by its number, so to move one, retire it and add another
- Drafters, run once and then edited by hand: `suburbdraft` (streets),
  `housedraft` (houses, hedges, trees, downtown's buildings), `worksdraft`
  (Industrial and the railway), `quarrydraft`, `marrowdraft`, `marrowtracks`,
  `islanddraft`, `downtowndraft` (downtown's trees, furniture, plazas and lawns),
  `tidewaterdraft` (Tidewater Park's once-over), `highmoordraft` (Highmoor Park's), `industrialdraft` (Industrial's once-over: culls rail yards). Each replaces only its own ids on a re-run

## Which one to reach for

Playing the game finds the most, and is the step that gets skipped. Defects in
the *city* have been found by looking at a picture (`city`, `cityshot`); defects
in the *balance* by a number (`citylap`, `pace`, `endings`). When a probe says
something surprising, suspect the probe first and confirm it a second way.
