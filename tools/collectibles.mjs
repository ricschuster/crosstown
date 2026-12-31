// The billboards, speed cameras, gates and stacks, which are data (#469).
//
// They live in `src/game/city/foundplaces.ts`. A save remembers a billboard or
// a camera by its number, so a number keeps its place for good: this adds new
// ones at the end and retires old ones, and never moves one. With no option it
// changes nothing and lists what the city has changed around.
//
// Usage (metres, as the editors and `npm run city` show them):
//   npm run collectibles                                 # what is stranded, or not recorded yet
//   npm run collectibles -- --add billboard 1234,-567    # on the kerb nearest that point, on that side of the road
//   npm run collectibles -- --add camera 1234,-567 --level elevated   # beside the freeway's deck
//   npm run collectibles -- --add stack 1234,-567        # or gate: exactly there, along the nearest road
//   npm run collectibles -- --retire 26                  # take one out of the city; its number is not used again
//   npm run collectibles -- --record                     # number the boards placed in the prop editor
//   npm run collectibles -- --refit                      # after the ground or a road was regraded: heights only
//   npm run collectibles -- --reroll-breakables          # place every gate and stack afresh; no save knows them
//
// To move one, `--retire` it and `--add` another: whoever found the old one has
// not found the new one. After a change to the boards or cameras, add the line
// this prints to `SHIPPED` in `src/game/foundplaces.test.ts`, and look at the
// new one with `npm run cityshot`.
import { readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'vite';

const FILE = 'src/game/city/foundplaces.ts';
const args = process.argv.slice(2);
const has = (name) => args.includes(name);
const after = (name, n = 1) => args[args.indexOf(name) + n];
const fail = (why) => {
  console.error(why);
  process.exit(1);
};

const KINDS = ['billboard', 'camera', 'gate', 'stack'];
const LEVELS = ['surface', 'elevated', 'tunnel'];
const OPTIONS = ['--add', '--level', '--retire', '--record', '--refit', '--reroll-breakables'];
const unknown = args.find((a) => a.startsWith('--') && !OPTIONS.includes(a));
if (unknown) fail(`unknown option ${unknown}: ${OPTIONS.join(', ')}`);

const server = await createServer({ appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false }, logLevel: 'error' });
const load = (path) => server.ssrLoadModule(path);
const { kestrelBay, Rng } = await load('/src/game/city/index.ts');
const { stranded, placedBoardId, nextCollectibleId, placesDigest } = await load('/src/game/city/collectibles.ts');
const { breakablesFor } = await load('/src/game/city/breakables.ts');
const { roadHeightAt } = await load('/src/game/city/grid.ts');
const { groundAt } = await load('/src/game/city/terrain.ts');
const { COLLECTIBLE_PLACES, BREAKABLE_PLACES } = await load('/src/game/city/foundplaces.ts');
const { CITY_SEED, UNITS_PER_METRE: M, BILLBOARD_KERB_GAP, CAMERA_KERB_GAP, COLLECTIBLE_APART, BILLBOARD_SPACING, CAMERA_SPACING, BREAKER_SPACING } = await load('/src/game/constants.ts');
const city = kestrelBay();
await server.close();

const boards = COLLECTIBLE_PLACES.map((p) => ({ ...p }));
let breakables = BREAKABLE_PLACES.map((p) => ({ ...p }));
const metres = (p) => `${(p.x / M).toFixed(1)},${(p.z / M).toFixed(1)}`;

/** Further than this above or below its road, a car on the road goes by a stack. */
const STACK_REACH = 2 * M;

/** The nearest road to a point that a thing could stand beside, and where along it. */
function nearestRoad(at, level) {
  let best = null;
  for (const road of city.roads) {
    const a = city.nodes[road.a];
    const b = city.nodes[road.b];
    if (road.class === 'ramp' || road.bridge || a.level !== level || b.level !== level) continue;
    const dx = b.pos.x - a.pos.x;
    const dz = b.pos.z - a.pos.z;
    const length = Math.max(1, Math.hypot(dx, dz));
    const dir = { x: dx / length, z: dz / length };
    const along = Math.max(0, Math.min(length, (at.x - a.pos.x) * dir.x + (at.z - a.pos.z) * dir.z));
    const foot = { x: a.pos.x + dir.x * along, z: a.pos.z + dir.z * along };
    const edge = Math.hypot(at.x - foot.x, at.z - foot.z) - road.width / 2;
    if (!best || edge < best.edge) best = { road, dir, foot, edge };
  }
  return best;
}

if (has('--add')) {
  const kind = after('--add');
  const [x, z] = (after('--add', 2) ?? '').split(',').map(Number);
  if (!KINDS.includes(kind) || !Number.isFinite(x) || !Number.isFinite(z)) fail(`--add ${KINDS.join('|')} x,z in metres`);
  const level = has('--level') ? after('--level') : 'surface';
  if (!LEVELS.includes(level)) fail(`--level ${LEVELS.join('|')}`);
  const at = { x: x * M, z: z * M };
  const near = nearestRoad(at, level);
  if (!near) fail(`no ${level} road to stand it beside`);
  const { road, dir, foot } = near;
  if (kind === 'gate' || kind === 'stack') {
    const close = breakables.find((b) => Math.hypot(b.x - at.x, b.z - at.z) < BREAKER_SPACING);
    if (close) fail(`too near the ${close.kind} at ${metres(close)}: they stand ${Math.round(BREAKER_SPACING / M)} m apart`);
    if (near.edge > 25 * M) fail(`${(near.edge / M).toFixed(0)} m from any road: nobody would drive into it`);
    const y = level === 'surface' ? groundAt(city.terrain, at.x, at.z) : roadHeightAt(city, road, at.x, at.z);
    breakables.push({ kind, ...at, y, angle: Math.atan2(dir.x, dir.z) });
    console.log(`added a ${kind} at ${metres(at)}, ${(near.edge / M).toFixed(1)} m from the kerb`);
  } else {
    if (kind === 'camera' && !['arterial', 'boulevard', 'interstate'].includes(road.class)) {
      fail(`the nearest road there is a ${road.class}, and nobody passes a camera on one fast enough: pick a bigger road`);
    }
    const side = (at.x - foot.x) * -dir.z + (at.z - foot.z) * dir.x >= 0 ? 1 : -1;
    const off = (road.width / 2 + (kind === 'camera' ? CAMERA_KERB_GAP : BILLBOARD_KERB_GAP)) * side;
    const place = {
      id: nextCollectibleId(boards),
      kind,
      x: foot.x - dir.z * off,
      z: foot.z + dir.x * off,
      y: roadHeightAt(city, road, foot.x, foot.z),
      angle: Math.atan2(dir.z * side, -dir.x * side),
    };
    const wrong = stranded(city, [{ id: place.id, kind, at: place, y: place.y, angle: place.angle, road: road.id }]);
    if (wrong.length > 0) fail(`not there: it ${wrong.map((w) => w.why).join(', ')}`);
    const apart = (c) => (c.kind !== kind ? COLLECTIBLE_APART : kind === 'camera' ? CAMERA_SPACING : BILLBOARD_SPACING);
    const close = city.collectibles.find((c) => !c.placed && Math.hypot(c.at.x - place.x, c.at.z - place.z) < apart(c));
    if (close) fail(`too near ${close.kind} ${close.id} at ${metres(close.at)}: they stand ${Math.round(apart(close) / M)} m apart`);
    boards.push(place);
    console.log(`added ${kind} ${place.id} at ${metres(place)}`);
  }
}

if (has('--retire')) {
  const place = boards.find((p) => p.id === Number(after('--retire')));
  if (!place) fail(`no billboard or camera ${after('--retire')}`);
  if (place.placed) fail(`${place.id} was placed in the prop editor: delete it there, then --record`);
  place.gone = true;
  console.log(`retired ${place.kind} ${place.id} at ${metres(place)}`);
}

const handPlaced = city.collectibles.filter((c) => c.placed);
if (has('--record')) {
  const matched = new Set(handPlaced.map((c) => placedBoardId(c.at)));
  for (const place of boards) {
    if (!place.placed || place.gone || matched.has(place.id)) continue;
    place.gone = true;
    console.log(`retired billboard ${place.id}, which is no longer among the props`);
  }
  for (const board of handPlaced) {
    if (placedBoardId(board.at) !== null) continue;
    const id = nextCollectibleId(boards);
    boards.push({ id, kind: 'billboard', x: board.at.x, z: board.at.z, placed: true });
    console.log(`recorded billboard ${id} at ${metres(board.at)}`);
  }
}

if (has('--refit')) {
  // Only what cannot be reached at its own height, and only by height: where
  // it stands is what a save knows it by.
  const lost = new Set(stranded(city).filter((s) => s.why === 'no road reaches it').map((s) => s.id));
  for (const place of boards) {
    if (!lost.has(place.id)) continue;
    const [y] = city.roads
      .map((road) => ({ road, edge: nearestEdge(road, place), y: roadHeightAt(city, road, place.x, place.z) }))
      .filter((r) => r.edge < 7 * M)
      .sort((p, q) => Math.abs(p.y - place.y) - Math.abs(q.y - place.y))
      .map((r) => r.y);
    if (y === undefined) {
      console.warn(`${place.kind} ${place.id} has no road beside it at any height: retire it`);
      continue;
    }
    console.log(`${place.kind} ${place.id}: height ${(place.y / M).toFixed(1)} m -> ${(y / M).toFixed(1)} m`);
    place.y = y;
  }
  // A stack stands on the kerb of a road, so that road is its height.
  for (const thing of breakables) {
    if (thing.kind !== 'stack') continue;
    const near = nearestRoad(thing, 'surface');
    const y = roadHeightAt(city, near.road, thing.x, thing.z);
    if (Math.abs(y - thing.y) < STACK_REACH) continue;
    console.log(`stack at ${metres(thing)}: height ${(thing.y / M).toFixed(1)} m -> ${(y / M).toFixed(1)} m, ${(near.edge / M).toFixed(1)} m off the road`);
    thing.y = y;
  }
}

/** How far a point is outside one road's edge. */
function nearestEdge(road, at) {
  const a = city.nodes[road.a].pos;
  const b = city.nodes[road.b].pos;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((at.x - a.x) * dx + (at.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(at.x - a.x - dx * t, at.z - a.z - dz * t) - road.width / 2;
}

if (has('--reroll-breakables')) {
  breakables = breakablesFor(new Rng(CITY_SEED), city).map(({ kind, at, y, angle }) => ({ kind, ...at, y, angle }));
  console.log(`placed ${breakables.length} gates and stacks afresh`);
}

const rows = (list) => list.map((p) => `  { ${Object.entries(p).map(([k, v]) => `${k}: ${typeof v === 'string' ? `'${v}'` : v}`).join(', ')} },\n`).join('');
const text = readFileSync(FILE, 'utf8');
const fill = (source, name, list) => {
  const start = source.indexOf('[\n', source.indexOf(`export const ${name}`)) + 2;
  return source.slice(0, start) + rows(list) + source.slice(source.indexOf('\n];', start - 1) + 1);
};
const next = fill(fill(text, 'COLLECTIBLE_PLACES', boards), 'BREAKABLE_PLACES', breakables);
if (next !== text) {
  writeFileSync(FILE, next);
  console.log(`wrote ${FILE}`);
  if (boards.length !== COLLECTIBLE_PLACES.length) {
    console.log(`for SHIPPED in src/game/foundplaces.test.ts:\n  [${boards.length}, '${placesDigest(boards.length, boards)}'],`);
  }
} else {
  const count = (kind) => city.collectibles.filter((c) => c.kind === kind).length;
  console.log(`${count('billboard')} billboards, ${count('camera')} cameras, ${breakables.length} gates and stacks`);
  for (const { id, why } of stranded(city)) {
    const item = city.collectibles.find((c) => c.id === id);
    console.log(`  ${item.kind} ${id} at ${metres(item.at)}: ${why}`);
  }
  for (const board of handPlaced) {
    if (placedBoardId(board.at) === null) console.log(`  a hand-placed board at ${metres(board.at)} is not recorded: --record`);
  }
}
process.exit(0);
