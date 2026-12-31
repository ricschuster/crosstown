import type { City, CityRoad, Vec2 } from './types';

/**
 * How far everywhere is from one place, by road.
 *
 * `navigate.ts` answers "which way from here to there" once, for a line on the
 * map. This answers it for every unit at once and for one destination: a
 * single sweep out from the car, after which any unit at any junction knows
 * its way by looking up two numbers.
 *
 * It exists because a unit that always takes the road ending nearest the car
 * gets caught in a dip: a street that passes a hundred metres away and never
 * comes nearer, with every road that does come nearer starting by going the
 * other way. See `CityPolice.closeIn`.
 */
export interface RoadField {
  /** The road the place is on, or nearest to. */
  road: CityRoad;
  /** Distance along `road` from its `a` end to the nearest point to the place. */
  at: number;
  /** Distance by road from each junction, by node id. Infinity: no way there. */
  from: Float64Array;
}

/** Where on `road` a point is nearest to, and how far off it that is. */
function project(city: City, road: CityRoad, to: Vec2): { at: number; off: number } {
  const a = city.nodes[road.a].pos;
  const b = city.nodes[road.b].pos;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const span = Math.max(1, dx * dx + dz * dz);
  const t = Math.max(0, Math.min(1, ((to.x - a.x) * dx + (to.z - a.z) * dz) / span));
  return { at: t * road.length, off: Math.hypot(a.x + dx * t - to.x, a.z + dz * t - to.z) };
}

/** The road a point on the ground is nearest to. The freeway is not the ground. */
export function nearestRoad(city: City, to: Vec2): CityRoad {
  let best = city.roads[0];
  let bestOff = Infinity;
  for (const road of city.roads) {
    if (city.nodes[road.a].level !== 'surface' || city.nodes[road.b].level !== 'surface') continue;
    const { off } = project(city, road, to);
    if (off < bestOff) {
      bestOff = off;
      best = road;
    }
  }
  return best;
}

/** Sweep out from `to`, which is on `on`, or over open ground if that is null. */
export function roadField(city: City, to: Vec2, on: CityRoad | null): RoadField {
  const road = on ?? nearestRoad(city, to);
  const { at } = project(city, road, to);
  const from = new Float64Array(city.nodes.length).fill(Infinity);
  from[road.a] = at;
  from[road.b] = Math.min(from[road.b], road.length - at);

  // A plain scan for the next node, as `navigate.ts` does: this runs when the
  // car stops somewhere new, not per step.
  const open = new Set<number>([road.a, road.b]);
  while (open.size > 0) {
    let next = -1;
    for (const node of open) if (next === -1 || from[node] < from[next]) next = node;
    open.delete(next);
    for (const id of city.nodes[next].roads) {
      const via = city.roads[id];
      const far = via.a === next ? via.b : via.a;
      const through = from[next] + via.length;
      if (through >= from[far]) continue;
      from[far] = through;
      open.add(far);
    }
  }
  return { road, at, from };
}

/**
 * How far it is by road from a point `along` metres from the `leaving` end of
 * `road`, going on to the other end.
 */
export function aheadOf(field: RoadField, road: CityRoad, leaving: number, along: number): number {
  const far = road.a === leaving ? road.b : road.a;
  if (road.id === field.road.id) {
    const at = road.a === leaving ? field.at : road.length - field.at;
    if (at >= along) return at - along;
  }
  return road.length - along + field.from[far];
}
