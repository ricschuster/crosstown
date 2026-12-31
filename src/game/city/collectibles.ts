import {
  BILLBOARD_COUNT,
  CAMERA_COUNT,
  BILLBOARD_SPACING,
  CAMERA_SPACING,
  COLLECTIBLE_APART,
  BILLBOARD_KERB_GAP,
  BILLBOARD_WIDTH,
  CAMERA_KERB_GAP,
  CAMERA_RANGE,
  BILLBOARD_HIT,
  CAR_RADIUS,
  UNITS_PER_METRE,
} from '../constants';
import { COLLECTIBLE_PLACES } from './foundplaces';
import type { FrozenCollectible } from './foundplaces';
import { distanceToRoad, inWater, roadHeightAt } from './grid';
import type { Rng } from './rng';
import type { City, CityRoad, Collectible, CollectibleKind, Vec2 } from './types';

const M = UNITS_PER_METRE;

/**
 * Kestrel Bay's billboards and speed cameras, read from `foundplaces.ts` (#469).
 *
 * They were rolled with the city until 2026-12-30, off the shared seed and the
 * road list, so drawing a road anywhere moved all of them, and a save that
 * remembers them by id then said "found" about boards the player had never
 * seen. Where they stand is content now, like the roads. Only the road each
 * one belongs to is worked out here, because a road's id is its place in a
 * list that a new road changes.
 *
 * Hand-placed boards are not in this list: their place comes from the prop
 * editor, and `placedBoardId` gives them their number.
 */
export function frozenCollectibles(city: City): Collectible[] {
  return COLLECTIBLE_PLACES.filter((place) => !place.placed && !place.gone).map((place) => {
    const at = { x: place.x, z: place.z };
    const y = place.y ?? 0;
    return { id: place.id, kind: place.kind, at, y, angle: place.angle ?? 0, road: roadBeside(city, place.kind, at, y) };
  });
}

/** How far a board can be nudged in the prop editor and still be the same board. */
const SAME_BOARD = 5 * M;

/**
 * The number a hand-placed board has in a save: the recorded one nearest to
 * it, or null for a board nobody has recorded yet (`npm run collectibles --
 * --record`). By place rather than by order, because the boards of an area
 * dressed earlier come first in the list, and one added there would have
 * renumbered every board after it.
 */
export function placedBoardId(at: Vec2, places: readonly FrozenCollectible[] = COLLECTIBLE_PLACES): number | null {
  let best: number | null = null;
  let gap = SAME_BOARD;
  for (const place of places) {
    if (!place.placed || place.gone) continue;
    const d = Math.hypot(place.x - at.x, place.z - at.z);
    if (d < gap) {
      gap = d;
      best = place.id;
    }
  }
  return best;
}

/** The first number no board or camera has ever had, retired ones included. */
export function nextCollectibleId(places: readonly FrozenCollectible[] = COLLECTIBLE_PLACES): number {
  return places.reduce((next, place) => Math.max(next, place.id + 1), 0);
}

const kerbGap = (kind: CollectibleKind) => (kind === 'camera' ? CAMERA_KERB_GAP : BILLBOARD_KERB_GAP);

/**
 * The road something stands beside: the one whose kerb it is its own gap from.
 * Not the nearest, which at a junction can be the road crossing it. Two roads
 * can tie, end to end or one over the other, and then height decides.
 */
function roadBeside(city: City, kind: CollectibleKind, at: Vec2, y: number): number {
  let best = -1;
  let off = Infinity;
  let rise = Infinity;
  for (const road of city.roads) {
    if (road.class === 'ramp' || road.bridge) continue;
    const miss = Math.abs(distanceToRoad(city, road, at.x, at.z) - road.width / 2 - kerbGap(kind));
    if (miss > off + 1) continue;
    const climb = Math.abs(city.nodes[road.a].y - y);
    if (miss < off - 1 || climb < rise) {
      best = road.id;
      off = miss;
      rise = climb;
    }
  }
  return best;
}

/**
 * Boards and cameras the city has changed around, and what is wrong with each.
 *
 * Nothing moves them now, so it is the city that can go wrong: a road drawn
 * through one, a building or a pond put on it, or the ground regraded until no
 * car can reach it. Hand-placed ones are left out, as judgements.
 */
export function stranded(city: City, items: readonly Collectible[] = city.collectibles): { id: number; why: string }[] {
  const blocked = buildingIndex(city);
  const out: { id: number; why: string }[] = [];
  for (const item of items) {
    if (item.placed) continue;
    const { x, z } = item.at;
    const reach = item.kind === 'camera' ? CAMERA_RANGE : BILLBOARD_HIT;
    let reached = false;
    let inRoad = false;
    for (const road of city.roads) {
      const edge = distanceToRoad(city, road, x, z) - road.width / 2;
      if (edge > reach) continue;
      const rise = Math.abs(roadHeightAt(city, road, x, z) - item.y);
      // The height rule `Collectibles.update` uses.
      if (rise <= CAR_RADIUS * 4) reached = true;
      if (edge < 0 && rise < 4 * M) inRoad = true;
    }
    if (!reached) out.push({ id: item.id, why: 'no road reaches it' });
    if (inRoad) out.push({ id: item.id, why: 'stands in a road' });
    if (inWater(city, x, z)) out.push({ id: item.id, why: 'in the water' });
    if (insideSomething(blocked, item.at)) out.push({ id: item.id, why: 'in a building' });
  }
  return out;
}

/**
 * What a save believes about the first `count` numbers: which is what and
 * where, to the decimetre. `foundplaces.test.ts` pins it.
 */
export function placesDigest(count: number, places: readonly FrozenCollectible[] = COLLECTIBLE_PLACES): string {
  let hash = 0x811c9dc5;
  for (const place of places.slice(0, count)) {
    const line = `${place.id} ${place.kind} ${Math.round((place.x / M) * 10)} ${Math.round((place.z / M) * 10)};`;
    for (let i = 0; i < line.length; i++) hash = Math.imul(hash ^ line.charCodeAt(i), 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

/**
 * The roll that first placed them (#93), kept for its draws.
 *
 * The parked cars are placed next off the same stream, so the generator still
 * runs this and throws the answer away: without it every car in the city would
 * be parked somewhere else.
 *
 *
 * Billboards to smash and speed cameras to be clocked by, placed against the
 * generated street network the same way the street furniture is: on the kerb,
 * facing the road, derived from the graph rather than scattered. Like
 * everything else in `city/` this emits a *description* and never geometry -
 * the sim collides with a billboard without a renderer in the room, and the
 * playtests build a city headlessly.
 *
 * Spread is the whole design problem. Ninety billboards dropped at random land
 * in clumps, and a clump is one discovery rather than six: they are placed
 * with a minimum spacing instead, and a city that cannot fit the target count
 * gets fewer rather than a pile in the downtown.
 */
export function collectiblesFor(rng: Rng, city: City): Collectible[] {
  const found: Collectible[] = [];
  let id = 0;

  const blocked = buildingIndex(city);

  // Billboards go anywhere with a kerb worth standing on. Speed cameras go on
  // the fast roads only: a camera on a residential street is a camera nobody
  // is ever going past quickly enough for it to be worth anything.
  const anyRoad = city.roads.filter(
    (road) => road.class !== 'ramp' && road.length > BILLBOARD_WIDTH * 2 && !road.bridge,
  );
  const fastRoads = anyRoad.filter(
    (road) => road.class === 'arterial' || road.class === 'boulevard' || road.class === 'interstate',
  );

  place('billboard', shuffled(rng, anyRoad), BILLBOARD_COUNT, BILLBOARD_SPACING, BILLBOARD_KERB_GAP);
  place('camera', shuffled(rng, fastRoads), CAMERA_COUNT, CAMERA_SPACING, CAMERA_KERB_GAP);

  // A camera on top of a billboard is one find scored twice, so it goes. Done
  // after placing rather than by rejecting it while placing, because every
  // candidate tried draws from the city's rng: one more rejection there shifts
  // everything generated after the collectibles, breakables included.
  // Renumbered after, since a save file keys on ids counted from zero.
  const boards = found.filter((c) => c.kind === 'billboard');
  return found
    .filter(
      (c) =>
        c.kind !== 'camera' ||
        boards.every((b) => Math.hypot(b.at.x - c.at.x, b.at.z - c.at.z) >= COLLECTIBLE_APART),
    )
    .map((c, i) => ({ ...c, id: i }));

  function place(
    kind: CollectibleKind,
    roads: CityRoad[],
    want: number,
    spacing: number,
    gap: number,
  ): void {
    let placed = 0;
    for (const road of roads) {
      if (placed >= want) return;

      const a = city.nodes[road.a].pos;
      const b = city.nodes[road.b].pos;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const length = Math.max(1, Math.hypot(dx, dz));
      const dir = { x: dx / length, z: dz / length };
      // Which side of the road, and how far along it. Both from the seeded
      // rng, so the same city always has the same billboards in it.
      const side = rng.chance(0.5) ? 1 : -1;
      const along = rng.range(0.3, 0.7);
      const offset = road.width / 2 + gap;

      const at: Vec2 = {
        x: a.x + dx * along - dir.z * offset * side,
        z: a.z + dz * along + dir.x * offset * side,
      };

      if (outsideMap(city, at)) continue;
      if (insideSomething(blocked, at)) continue;
      if (crowded(found, kind, at, spacing)) continue;

      found.push({
        id: id++,
        kind,
        at,
        y: city.nodes[road.a].y,
        // Turned to face across the road, so a board faces the traffic and a
        // camera looks at it rather than along the pavement.
        angle: Math.atan2(dir.z * side, -dir.x * side),
        road: road.id,
      });
      placed++;
    }
  }
}

/** A copy of `roads`, in a seeded random order. */
function shuffled<T>(rng: Rng, items: T[]): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function outsideMap(city: City, at: Vec2): boolean {
  const b = city.bounds;
  return at.x < b.minX || at.x > b.maxX || at.z < b.minZ || at.z > b.maxZ;
}

/** Too close to another of the same kind to be a separate discovery. */
function crowded(found: Collectible[], kind: CollectibleKind, at: Vec2, spacing: number): boolean {
  for (const other of found) {
    if (other.kind !== kind) continue;
    if (Math.hypot(other.at.x - at.x, other.at.z - at.z) < spacing) return true;
  }
  return false;
}

/**
 * A coarse cell index of building footprints.
 *
 * The generator has no spatial index of its own - `CityGrid` is the sim's -
 * and a linear scan of four thousand buildings for every candidate is a
 * noticeable chunk of generation time. This is the same trick `furniture.ts`
 * uses for roads.
 */
const CELL = 4000;

function buildingIndex(city: City): Map<string, { minX: number; minZ: number; maxX: number; maxZ: number }[]> {
  const index = new Map<string, { minX: number; minZ: number; maxX: number; maxZ: number }[]>();
  for (const building of city.buildings) {
    const f = building.footprint;
    for (let x = Math.floor(f.minX / CELL); x <= Math.floor(f.maxX / CELL); x++) {
      for (let z = Math.floor(f.minZ / CELL); z <= Math.floor(f.maxZ / CELL); z++) {
        const key = `${x}|${z}`;
        const cell = index.get(key);
        if (cell) cell.push(f);
        else index.set(key, [f]);
      }
    }
  }
  return index;
}

function insideSomething(
  index: Map<string, { minX: number; minZ: number; maxX: number; maxZ: number }[]>,
  at: Vec2,
): boolean {
  const key = `${Math.floor(at.x / CELL)}|${Math.floor(at.z / CELL)}`;
  for (const f of index.get(key) ?? []) {
    if (at.x >= f.minX && at.x <= f.maxX && at.z >= f.minZ && at.z <= f.maxZ) return true;
  }
  return false;
}
