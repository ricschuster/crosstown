import {
  TRAFFIC_IN_CITY,
  TRAFFIC_ROAD_FULL,
  TRAFFIC_RADIUS,
  TRAFFIC_DENSITY,
  TRAFFIC_LANE_BIAS,
  TRAFFIC_BY_HOUR,
  TRAFFIC_SPAWN_MIN,
  TRAFFIC_SPEED_MIN,
  TRAFFIC_SPEED_MAX,
  TRAFFIC_LANE,
  TRAFFIC_GAP,
  CAR_RADIUS,
  CAR_COLORS,
} from './constants';
import type { CityGrid } from './city/grid';
import type { Rng } from './city/rng';
import type { City, CityRoad, DistrictKind, RoadSurface } from './city/types';
import {
  advanceAlong,
  directionOf,
  exitsFrom,
  placeOnRoad,
  type GraphCar,
} from './graphcar';

/**
 * How busy this hour is, interpolated between the points in the table (#180).
 *
 * A table rather than a formula because it is content: two peaks and a long
 * trough is a decision about what a day in this city is like, and it should be
 * editable without reading any code.
 */
export function hourly(hour: number): number {
  const at = ((hour % 24) + 24) % 24;
  for (let i = 1; i < TRAFFIC_BY_HOUR.length; i++) {
    const [h0, v0] = TRAFFIC_BY_HOUR[i - 1];
    const [h1, v1] = TRAFFIC_BY_HOUR[i];
    if (at > h1) continue;
    return v0 + ((v1 - v0) * (at - h0)) / Math.max(1e-6, h1 - h0);
  }
  return TRAFFIC_BY_HOUR[TRAFFIC_BY_HOUR.length - 1][1];
}

/**
 * Roads that belong to a place rather than to the city, which civilian traffic
 * is kept off: the quarry's gravel (#327), Marrow Field's dirt (#377), and
 * Sablet Wharf's yard (#451), and the railway (#489), which is a way out of
 * a pursuit and not a way across town.
 *
 * The airfield joined the quarry for the same reason and a sharper one. Its
 * longest road has the cargo plane's belly across it - solid, so a car either
 * jumps it off the mound in front or stops against it - and traffic, which does
 * not collide with set pieces, drove straight through the fuselage. It also
 * slowed the reference driver to its own pace on the run-up, so the driver
 * came off the mound too slow and wedged under the plane for the rest of the
 * lap: the Marrow Field Run could not be lapped with traffic at all.
 */
const PRIVATE_SURFACES: ReadonlySet<RoadSurface> = new Set<RoadSurface>(['gravel', 'dirt', 'rail']);
// And a yard's roads (#451): Sablet Wharf is a working port, closed to the public.
const isPublic = (road: CityRoad) => !PRIVATE_SURFACES.has(road.surface) && !road.yard;

/** One car going about its business on the street network. */
export interface TrafficCar extends GraphCar {
  colour: string;
}

/**
 * Ambient traffic in Kestrel Bay (#87).
 *
 * A city has two thousand roads and the player can be anywhere on any of
 * them, so there is no fixed set of cars to keep: traffic is kept *around the
 * player* instead. Cars are spawned outside what can be seen, driven along the
 * network, and dropped once they are far enough behind that nobody will notice
 * them go.
 *
 * Headless and seeded, like everything else in the sim, so a playtest that
 * drives into traffic hits the same car twice.
 */
export class CityTraffic {
  readonly cars: TrafficCar[] = [];

  constructor(
    private readonly city: City,
    private readonly grid: CityGrid,
    private readonly rng: Rng,
  ) {}

  /** Nobody within `radius` of a place: a start line being lined up on. */
  clear(at: { x: number; z: number }, radius: number): void {
    for (const car of [...this.cars]) {
      if (Math.hypot(car.x - at.x, car.z - at.z) < radius) this.remove(car);
    }
  }

  /** Take a car out of the traffic: wrecked, and no longer going anywhere (#94). */
  remove(car: TrafficCar): void {
    const i = this.cars.indexOf(car);
    if (i >= 0) this.cars.splice(i, 1);
  }

  /**
   * Which district the traffic is behaving like (#180).
   *
   * Taken from the road under the car and *remembered*, because a car cutting
   * across a car park has no road under it and traffic that thinned out every
   * time you left the tarmac would read as a bug rather than as a district.
   */
  private district: DistrictKind = 'midtown';

  /** Recomputed each update from the road actually around the player. */
  private wanted = 0;

  /** What time the city thinks it is, for the two peaks and the trough (#180). */
  private hour = TRAFFIC_BY_HOUR[0][0];

  /**
   * How much road there is around the player right now, in world units.
   *
   * Remeasured as the car moves, and cheaply: the spatial index hands back the
   * roads in range and their lengths are already on them.
   */
  private nearbyRoad(at: { x: number; z: number }): number {
    let total = 0;
    // `roadsIn`, not `roadsNear`: the latter answers about a *point* and hands
    // back one 120 m cell, so measuring a 360 m circle with it undercounts the
    // road ninefold - and the traffic then thins to nothing (#216 is the same
    // mistake, made by the minimap).
    for (const road of this.grid.roadsIn({
      minX: at.x - TRAFFIC_RADIUS,
      maxX: at.x + TRAFFIC_RADIUS,
      minZ: at.z - TRAFFIC_RADIUS,
      maxZ: at.z + TRAFFIC_RADIUS,
    })) {
      const a = this.city.nodes[road.a].pos;
      const b = this.city.nodes[road.b].pos;
      const mx = (a.x + b.x) / 2;
      const mz = (a.z + b.z) / 2;
      if (Math.hypot(mx - at.x, mz - at.z) > TRAFFIC_RADIUS) continue;
      total += road.length;
    }
    return total;
  }

  /**
   * How many cars this stretch of city should have around the player.
   *
   * **Per kilometre of road, not per player.** It was a flat count within
   * `TRAFFIC_RADIUS`, which is the same thing only while every part of the city
   * has about the same amount of road in it. That stopped being true when the
   * map was rebuilt around drawn roads: the same fifty-two cars that filled a
   * dense grid were poured onto the four or five roads that now pass within
   * 360 m, and the result was bumper to bumper everywhere.
   *
   * `TRAFFIC_IN_CITY` keeps its meaning - the cars a *full* neighbourhood gets -
   * and `TRAFFIC_ROAD_FULL` says how much road that is. A quarter with half the
   * road gets half the cars, and the number stops needing to be retuned every
   * time the network changes.
   */
  private wantedNear(at: { x: number; z: number }): number {
    const road = Math.min(1, this.nearbyRoad(at) / TRAFFIC_ROAD_FULL);
    return Math.round(TRAFFIC_IN_CITY * road * TRAFFIC_DENSITY[this.district] * hourly(this.hour));
  }

  update(
    dt: number,
    at: { x: number; z: number; y?: number; onRoad?: CityRoad | null; hour?: number },
  ): void {
    if (at.onRoad) this.district = at.onRoad.district;
    this.wanted = this.wantedNear(at);
    if (at.hour !== undefined) this.hour = at.hour;

    for (const car of this.cars) this.follow(car, at);
    for (const car of this.cars) this.advance(car, dt);

    // Drop what has fallen behind, with hysteresis: cars are kept a little
    // past the radius they spawn within, so one hovering at the boundary is
    // not spawned and despawned on alternate frames.
    for (let i = this.cars.length - 1; i >= 0; i--) {
      const car = this.cars[i];
      if (Math.hypot(car.x - at.x, car.z - at.z) > TRAFFIC_RADIUS * 1.35) {
        this.cars.splice(i, 1);
      }
    }

    // Trimmed as well as topped up: driving from downtown into the industrial
    // quarter has to be able to *lose* cars, or the density is whatever the
    // busiest place you have been through was. Furthest first: `wanted` swings
    // with how much road is nearby, which on a sparse network can drop hard in
    // a single step, and popping by array order rather than distance could cut
    // a car sitting right beside the player instead of one already trailing off.
    const wanted = this.wanted;
    if (this.cars.length > wanted) {
      this.cars.sort(
        (a, b) => Math.hypot(a.x - at.x, a.z - at.z) - Math.hypot(b.x - at.x, b.z - at.z),
      );
      this.cars.length = wanted;
    }

    let attempts = 0;
    while (this.cars.length < wanted && attempts < 30) {
      attempts++;
      const car = this.spawn(at);
      if (car) this.cars.push(car);
    }
  }

  /**
   * Slow for whatever is in front.
   *
   * Measured in world space rather than along the road, which matters more
   * than it sounds: roads are split at every junction, so a street is a chain
   * of short pieces and the car in front is almost always on a *different*
   * road object. Comparing along one road only sees cars between the same two
   * junctions, which is nearly none of them, and the rest drive through each
   * other.
   */
  private follow(car: TrafficCar, player: { x: number; z: number; y?: number }): void {
    const pace = this.paceLimit(car);
    const heading = this.direction(car);

    let gap = Infinity;
    // The player's car too, which traffic used to drive straight into: a car
    // waiting on the start line, or stopped anywhere, was rear-ended by every
    // civilian behind it in turn - half the damage of the owner's first drive
    // before the first race had started. Whichever way it points, because a
    // stopped car is in the way either way round; but only in this lane, and
    // only at this height, or a car on the viaduct overhead or in the
    // oncoming lane would stop the street.
    if (player.y === undefined || Math.abs(player.y - car.y) < CAR_RADIUS * 2) {
      const dx = player.x - car.x;
      const dz = player.z - car.z;
      const ahead = dx * heading.x + dz * heading.z;
      const across = Math.abs(dx * heading.z - dz * heading.x);
      // Measured to the bumper, with a car's length to spare, not to the
      // middle: the easing below only reaches a stop at no gap at all, and
      // two cars touch at two radii - where the contact pushed the civilian
      // straight through to the far side of the car it had slowed for.
      if (ahead > 0 && ahead < TRAFFIC_GAP * 2 && across < CAR_RADIUS * 2) gap = Math.max(0, ahead - CAR_RADIUS * 3);
    }
    for (const other of this.cars) {
      if (other === car) continue;
      const dx = other.x - car.x;
      const dz = other.z - car.z;
      const distance = Math.hypot(dx, dz);
      if (distance > TRAFFIC_GAP * 2 || distance < 1) continue;

      // In front of me, and going roughly my way rather than passing the
      // other side of the road.
      if ((dx / distance) * heading.x + (dz / distance) * heading.z < 0.7) continue;
      const theirs = this.direction(other);
      if (theirs.x * heading.x + theirs.z * heading.z < 0.5) continue;

      if (distance < gap) gap = distance;
    }
    if (gap >= TRAFFIC_GAP) {
      // Ease back up to pace rather than snapping, so a car that has just been
      // let out does not leap forward.
      car.speed = Math.min(pace, car.speed + pace * 0.05);
      return;
    }
    car.speed = Math.max(0, pace * (gap / TRAFFIC_GAP) * 0.8);
  }

  /** The speed this car would hold on an empty road. */
  private paceLimit(car: TrafficCar): number {
    return car.road.speed * TRAFFIC_SPEED_MAX;
  }

  /** Move a car along its road, and pick a new one when it runs out. */
  private advance(car: TrafficCar, dt: number): void {
    advanceAlong(this.city, car, dt, (c, node) => this.nextRoad(c as TrafficCar, node), TRAFFIC_LANE);
  }

  /**
   * Which way to go at a junction: straight on where possible.
   *
   * Traffic that picks at random turns constantly and reads as lost. Weighting
   * toward the road that continues the current direction gives cars that look
   * like they are going somewhere, and it costs one dot product.
   */
  private nextRoad(car: TrafficCar, node: number): CityRoad | null {
    const heading = this.direction(car);
    // A car that reaches a place's own road turns round instead of driving in.
    const options = exitsFrom(this.city, car, node).filter(isPublic);
    if (options.length === 0) return null;

    let best: CityRoad | null = null;
    let bestScore = -Infinity;
    for (const road of options) {
      const a = this.city.nodes[road.a].pos;
      const b = this.city.nodes[road.b].pos;
      const away = road.a === node ? { x: b.x - a.x, z: b.z - a.z } : { x: a.x - b.x, z: a.z - b.z };
      const length = Math.max(1, Math.hypot(away.x, away.z));
      const straightness = (away.x / length) * heading.x + (away.z / length) * heading.z;
      // A little noise, so a junction is not always taken the same way.
      const score = straightness + this.rng.range(-0.35, 0.35);
      if (score > bestScore) {
        bestScore = score;
        best = road;
      }
    }
    if (best) car.speed = this.paceFor(best);
    return best;
  }

  private direction(car: TrafficCar) {
    return directionOf(this.city, car);
  }

  private place(car: TrafficCar): void {
    placeOnRoad(this.city, car, TRAFFIC_LANE);
  }

  private paceFor(road: CityRoad): number {
    return road.speed * this.rng.range(TRAFFIC_SPEED_MIN, TRAFFIC_SPEED_MAX);
  }

  /** Find a road near the player but out of sight, and put a car on it. */
  private spawn(at: { x: number; z: number }): TrafficCar | null {
    const angle = this.rng.range(0, Math.PI * 2);
    const distance = this.rng.range(TRAFFIC_SPAWN_MIN, TRAFFIC_RADIUS);
    const x = at.x + Math.sin(angle) * distance;
    const z = at.z + Math.cos(angle) * distance;

    // Never a place's own road (#327, #377): the quarry's are private and the
    // trucks that belong on them are their own thing (#330), and the
    // airfield's have a plane parked across one.
    const nearby = this.grid
      .roadsNear(x, z)
      .filter((road) => road.length > road.width * 2 && isPublic(road));
    if (nearby.length === 0) return null;

    const road = nearby[this.rng.int(nearby.length)];
    // Turned down if it is a small road (#180), and the caller tries again
    // somewhere else. A four-lane arterial and the side street crossing it used
    // to be equally likely to get the car, which is most of why the city read
    // as uniformly busy.
    //
    // Rejection rather than a weighted pick, and that is the whole trick:
    // `roadsNear` answers with the roads in *one grid cell*, which are few and
    // much of a muchness, so weighting inside that set moves nothing. Turning
    // a spawn down sends the retry to a different part of the map, which is
    // where the difference actually is.
    if (!this.rng.chance(Math.min(1, road.lanes / TRAFFIC_LANE_BIAS))) return null;

    // Put the car at the point on that road nearest where we were looking, not
    // at a random point along it. An arterial can be kilometres long, so a
    // random t drops the car anywhere on the map - it only has to *pass* near
    // the player to be picked.
    const a = this.city.nodes[road.a].pos;
    const b = this.city.nodes[road.b].pos;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const lengthSquared = Math.max(1, dx * dx + dz * dz);
    const nearest = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / lengthSquared));
    const forward = this.rng.chance(0.5);

    const car: TrafficCar = {
      road,
      // `t` runs in the direction of travel, so it flips with `forward`.
      t: forward ? nearest : 1 - nearest,
      forward,
      speed: this.paceFor(road),
      colour: CAR_COLORS[this.rng.int(CAR_COLORS.length)],
      damage: 0,
      x: 0,
      z: 0,
      y: 0,
      heading: 0,
    };
    this.place(car);

    // Never spawn one on top of the player, whatever the geometry said.
    if (Math.hypot(car.x - at.x, car.z - at.z) < TRAFFIC_SPAWN_MIN * 0.6) return null;
    // Nor inside another car: two cars in one spot never separate, because
    // each is following the other.
    for (const other of this.cars) {
      if (Math.hypot(car.x - other.x, car.z - other.z) < TRAFFIC_GAP) return null;
    }
    return car;
  }
}
