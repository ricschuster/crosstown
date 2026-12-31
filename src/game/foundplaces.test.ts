import { describe, it, expect } from 'vitest';
import { generateCity, kestrelBay } from './city/index';
import type { City } from './city/index';
import { collectiblesFor, placedBoardId, placesDigest, stranded } from './city/collectibles';
import { BREAKABLE_PLACES, COLLECTIBLE_PLACES } from './city/foundplaces';
import { AUTHORED_ROADS } from './city/roads';
import { Rng } from './city/rng';
import { Collectibles } from './collectibles';
import { roadHeightAt } from './city/grid';
import { CITY_SEED, UNITS_PER_METRE as M } from './constants';

const city = kestrelBay();

/**
 * Every list of billboards and cameras a save can have been made against, as
 * how many there were and a digest of which was where.
 *
 * Only ever add a line, which `npm run collectibles` prints when it adds a
 * place. If an older line fails, a number has changed its place, and somebody's
 * save now says they found a board they have never seen: put it back, and
 * retire the old one and add a new one instead (docs/commands.md).
 */
const SHIPPED: [count: number, digest: string][] = [
  // The live site from 2026-10-04 on, and everything up to the freeze (#469).
  [116, 'c1094dea'],
];

describe('what a save remembers', () => {
  it.each(SHIPPED)('still finds the first %i where they were', (count, digest) => {
    expect(placesDigest(count)).toBe(digest);
  });

  it('has every place pinned, so the next change to one is caught too', () => {
    expect(SHIPPED[SHIPPED.length - 1][0]).toBe(COLLECTIBLE_PLACES.length);
  });

  it('never uses a number twice', () => {
    const ids = COLLECTIBLE_PLACES.map((place) => place.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('is the city that is built: every place in it, where the list says', () => {
    const places = COLLECTIBLE_PLACES.filter((place) => !place.gone);
    expect(city.collectibles.map((c) => c.id).sort((p, q) => p - q)).toEqual(places.map((p) => p.id));
    for (const place of places) {
      const item = city.collectibles.find((c) => c.id === place.id)!;
      expect(item.kind).toBe(place.kind);
      if (!place.placed) expect(item.at).toEqual({ x: place.x, z: place.z });
    }
  });

  // One placed or moved in the prop editor and not recorded has a number that
  // is not its own yet: `npm run collectibles -- --record`.
  it('has recorded every board placed by hand', () => {
    const boards = city.collectibles.filter((c) => c.placed);
    expect(boards.length).toBeGreaterThan(0);
    for (const board of boards) expect(placedBoardId(board.at)).toBe(board.id);
  });

  it('forgets a board that was retired, and keeps the rest', () => {
    const [gone, kept] = city.collectibles.filter((c) => c.kind === 'billboard');
    const without = { ...city, collectibles: city.collectibles.filter((c) => c !== gone) };
    const found = new Collectibles(without);
    found.load([gone.id, kept.id], [], [gone.id]);
    expect([...found.smashed]).toEqual([kept.id]);
    expect([...found.known]).toEqual([kept.id]);
    expect(found.remaining).toBe(found.billboards.length - 1);
  });
});

describe('a city that changes around them', () => {
  // What stands badly already, from before anything was frozen. Not a list to
  // add to: a new entry means the change being tested has put a road, a
  // building or water where somebody was meant to find something. Retire it
  // and add another, or `--refit` it if only the ground's height changed.
  it('strands no more of them than it had', () => {
    expect(stranded(city)).toEqual([
      { id: 26, why: 'stands in a road' },
      { id: 72, why: 'stands in a road' },
      { id: 111, why: 'stands in a road' },
    ]);
  });

  it('stands every stack at the height of its road', () => {
    // Placed by the terrain, 44 of the 60 were metres under the street.
    for (const thing of BREAKABLE_PLACES.filter((b) => b.kind === 'stack')) {
      const off = city.roads
        .filter((road) => {
          const [a, b] = [city.nodes[road.a].pos, city.nodes[road.b].pos];
          const [dx, dz] = [b.x - a.x, b.z - a.z];
          const along = Math.max(0, Math.min(1, ((thing.x - a.x) * dx + (thing.z - a.z) * dz) / (dx * dx + dz * dz)));
          return Math.hypot(thing.x - a.x - dx * along, thing.z - a.z - dz * along) < road.width / 2 + 4 * M;
        })
        .map((road) => Math.abs(roadHeightAt(city, road, thing.x, thing.z) - thing.y));
      expect(Math.min(...off), `stack at ${thing.x}, ${thing.z}`).toBeLessThan(2 * M);
    }
  });

  it('moves nothing when a road is added', { timeout: 90_000 }, () => {
    const places = (c: City) => ({
      collectibles: c.collectibles.map(({ road: _, ...rest }) => rest),
      breakables: c.breakables,
    });
    const changed = withRoad();
    // It is a real change: it cuts the roads it meets, and the roll that used
    // to place all this gives a different answer for it.
    expect(changed.roads.length).toBeGreaterThan(city.roads.length);
    expect(collectiblesFor(new Rng(1), changed).map((c) => c.at)).not.toEqual(
      collectiblesFor(new Rng(1), city).map((c) => c.at),
    );

    expect(places(changed)).toEqual(places(city));
    expect(changed.breakables.filter((b) => !b.placed).length).toBe(BREAKABLE_PLACES.length);

    // And so a save's finds are the same finds.
    const smashed = city.collectibles.filter((c) => c.kind === 'billboard').map((c) => c.id);
    const found = new Collectibles(changed);
    found.load(smashed, []);
    expect(found.remaining).toBe(0);
  });
});

/** Kestrel Bay with one more street, from the middle of one drawn road to the middle of another. */
function withRoad(): City {
  const streets = AUTHORED_ROADS.filter((road) => road.district === 'midtown' && road.points.length > 2);
  const from = streets[0].points[1];
  const to = streets
    .slice(1)
    .map((road) => road.points[1])
    .find((p) => Math.hypot(p.x - from.x, p.z - from.z) > 300)!;
  AUTHORED_ROADS.push({ ...streets[0], id: 'one-more', points: [from, to] });
  try {
    return generateCity(CITY_SEED);
  } finally {
    AUTHORED_ROADS.pop();
  }
}
