import {
  CLAIM_TIME,
  CLAIM_LOSE_RANGE,
  CLAIM_LOSE_RATE,
  CLAIM_EASE,
  CLAIM_EASE_RANGE,
  CLAIM_HIT_GAP,
  CLAIM_HIT_MIN,
  CLAIM_HIT_TIME,
  CLAIM_HARDER,
  CLAIM_LIMP,
  CLAIM_SPEED_PER_DIFFICULTY,
  CLAIM_TOUGHNESS,
  CLAIM_SPEED,
  CLAIM_CORNER,
  CLAIM_START_GAP,
  ACCEL_TIME,
  REFERENCE_TOP_SPEED,
  LATERAL_GRIP,
  CLAIM_RESULT_HOLD,
  TRAFFIC_LANE,
  CAR_RADIUS,
  SHRED_SPEED_FRAC,
} from './constants';
import { advanceAlong, directionOf, exitsFrom, placeOnRoad, type GraphCar } from './graphcar';
import { impactDamage, touching, WRECKED } from './impact';
import type { CityGrid } from './city/grid';
import type { City, CityRoad } from './city/types';
import type { Rival } from './rivals';
import { NORMAL_TERMS, type Terms } from './difficulty';
import type { Rammer } from './impact';

/**
 * The second half of a ladder fight (#66).
 *
 * Beating a rival in the race gets you nothing. They run, and you have to
 * catch the car and wreck it to take it. That is what makes the ladder a fight
 * rather than a series of results, and it is what makes the takedown machinery
 * from #94 the point of the game rather than something you can do to traffic.
 *
 * The runner is a `GraphCar` like the police and the traffic, not a position
 * along a route like a race rival. That is the difference between the two
 * halves: in the race the rival has a line to run and its difficulty is a
 * number; out here it is a car in the city choosing junctions, and the chase
 * is a chase because it can get away from you down a street you did not take.
 */
export type ClaimState = 'idle' | 'running' | 'won' | 'lost';

export interface Runner extends GraphCar {
  rival: Rival;
  /** Seconds left on flat tyres from a spike strip it ran over (#341). */
  shredded: number;
}

export class CityClaim {
  state: ClaimState = 'idle';
  runner: Runner | null = null;
  /** Whose car is at stake. Survives the runner, so the result can name it. */
  rival: Rival | null = null;
  /** Seconds left before they are gone for good. */
  left = 0;
  /** Seconds the result banner has left. */
  hold = 0;
  /** True on the step it ends, so the world settles it once. */
  justEnded = false;
  /** True on the step you hit them, so the world can make you feel it. */
  justHit = false;
  /**
   * What the rival on the run has already taken, by rank. It outlives the
   * chase, and is saved: a car you dented is still dented the next time you
   * beat it, so a chase that ends in nothing has still got you somewhere.
   */
  hurt: { rank: number; damage: number } | null = null;
  private sinceHit = Infinity;
  /** The race's own (`difficulty.ts`): the two halves are one event. */
  private terms: Readonly<Terms> = NORMAL_TERMS;

  constructor(
    private readonly city: City,
    private readonly grid: CityGrid,
  ) {}

  /** How beaten up their car is, 0..1. What the HUD bar is showing. */
  get damage(): number {
    return this.runner?.damage ?? 0;
  }

  /**
   * They run. Put them on the road nearest the player and let them go.
   *
   * Deliberately started *close*: they have just lost a race to you and the
   * chase begins where the race ended, not with a two-hundred-metre head start
   * that has to be closed before anything can happen.
   */
  begin(
    rival: Rival,
    at: Rammer,
    onRoad: CityRoad | null = null,
    terms: Readonly<Terms> = NORMAL_TERMS,
  ): boolean {
    // Not a stub, where there is a choice. Where there is not, any road: the
    // quay loop at Sablet Wharf (#451) is laid in thirty-metre pieces, shorter
    // than twice its own width, and with none to choose from the rival who had
    // just lost to you never ran at all.
    const long = (road: CityRoad) => road.length > road.width * 2;
    const near = this.grid.roadsNear(at.x, at.z);
    const roads = near.some(long) ? near.filter(long) : near;

    // The road the race ended on, when there is one (#419). Nearest in plan is
    // not nearest in height: at the quarry that was the haul road down in the
    // pit, and the runner started somewhere the owner could not find on a
    // road at all.
    const own = onRoad && (long(onRoad) || !near.some(long)) ? onRoad : null;
    if (!own && roads.length === 0) return false;
    const road = own ?? nearestRoad(this.city, roads, at.x, at.z);
    const runner: Runner = {
      rival,
      road,
      t: alongRoad(this.city, road, at),
      forward: true,
      speed: Math.abs(at.speed),
      damage: this.hurt?.rank === rival.rank ? this.hurt.damage : 0,
      shredded: 0,
      x: 0,
      z: 0,
      y: 0,
      heading: 0,
    };
    // Pointed away from the player from the first step, or they spend the
    // opening of the chase driving into the car that is chasing them.
    //
    // Away means onward for somebody arriving at speed. They are level with
    // you then, so which side of them you are on is a coin toss, and half the
    // time they left back the way the race had come.
    placeOnRoad(this.city, runner, TRAFFIC_LANE);
    const way = directionOf(this.city, runner);
    const along = Math.sin(at.heading) * way.x + Math.cos(at.heading) * way.z;
    const moving = Math.abs(at.speed) > REFERENCE_TOP_SPEED * 0.1 && Math.abs(along) > 0.3;
    if (moving ? along < 0 : facing(this.city, runner, at) > 0) {
      runner.forward = false;
      runner.t = 1 - runner.t;
    }
    // Beside you is where the race ended; a few lengths up the road is where
    // the chase starts. It used to be the middle of the road, which on the
    // quarry's long ones was two hundred metres away and out of sight.
    // Driven rather than added, so a road that ends first is not a shorter gap.
    const pace = runner.speed;
    runner.speed = CLAIM_START_GAP;
    advanceAlong(this.city, runner, 1, (car, node) => this.away(car, node, at), TRAFFIC_LANE);
    runner.speed = pace;

    this.runner = runner;
    this.terms = terms;
    this.rival = rival;
    this.state = 'running';
    this.left = CLAIM_TIME;
    this.sinceHit = Infinity;
    this.justEnded = false;
    this.justHit = false;
    return true;
  }

  abandon(): void {
    this.state = 'idle';
    this.runner = null;
    this.justEnded = false;
    this.justHit = false;
  }

  /**
   * Run, get hit, and be caught or get away.
   *
   * `maxSpeed` is the player's, because their pace is a fraction of it: a
   * runner priced in absolute units would be uncatchable in the starter car
   * and a sitting duck in the one you just took off Ghost.
   */
  update(dt: number, player: Rammer, maxSpeed: number): void {
    this.justEnded = false;
    this.justHit = false;

    if (this.state === 'won' || this.state === 'lost') {
      this.hold -= dt;
      if (this.hold <= 0) this.state = 'idle';
      return;
    }
    if (this.state !== 'running' || !this.runner) return;

    const runner = this.runner;
    // On flat tyres from a spike strip, as slow as you would be on them (#341).
    runner.shredded = Math.max(0, runner.shredded - dt);
    const before = Math.hypot(runner.x - player.x, runner.z - player.z);
    const shaken = Math.max(0, Math.min(1, (before - CLAIM_EASE_RANGE) / (CLAIM_LOSE_RANGE - CLAIM_EASE_RANGE)));
    const pace =
      maxSpeed *
      (CLAIM_SPEED + CLAIM_SPEED_PER_DIFFICULTY * runner.rival.difficulty) *
      this.terms.runner *
      (1 - CLAIM_EASE * shaken) *
      (1 - CLAIM_LIMP * runner.damage) *
      (runner.shredded > 0 ? SHRED_SPEED_FRAC : 1);
    // Picking up speed the way the player's car does, so what a bend costs
    // them is not handed back on the far side of it.
    const pull = (REFERENCE_TOP_SPEED / ACCEL_TIME) * Math.max(0.05, 1 - (runner.speed / maxSpeed) ** 2);
    // Shoved past their own pace by a hit, they come back down to it rather
    // than stopping dead in front of the car that did it. Flat tyres do stop it.
    runner.speed =
      runner.speed > pace && runner.shredded <= 0 ? Math.max(pace, runner.speed - pull * dt) : Math.min(pace, runner.speed + pull * dt);
    const from = { road: runner.road, way: directionOf(this.city, runner) };
    advanceAlong(this.city, runner, dt, (car, node) => this.away(car, node, player), TRAFFIC_LANE);
    if (runner.road !== from.road) {
      runner.speed = Math.min(runner.speed, Math.max(maxSpeed * CLAIM_CORNER, this.bend(from, runner)));
    }

    const gap = Math.hypot(runner.x - player.x, runner.z - player.z);
    // The clock runs faster while they are out of reach, so losing them is
    // losing them rather than a slow walk back to the same distance.
    this.left -= dt * (gap > CLAIM_LOSE_RANGE ? CLAIM_LOSE_RATE : 1);

    this.sinceHit += dt;
    if (this.sinceHit >= CLAIM_HIT_GAP && touching(player, runner)) {
      const force = impactDamage(player, runner, maxSpeed, this.grid, CLAIM_TOUGHNESS);
      if (force > 0) {
        const hurt = (this.terms.hits * Math.max(CLAIM_HIT_MIN, force)) / (1 + CLAIM_HARDER * runner.rival.difficulty);
        runner.damage = Math.min(1, runner.damage + hurt);
        // Knocked on ahead, so a hit parts the two cars instead of driving
        // one through the other, and there is something to line up again.
        runner.speed = Math.max(runner.speed, Math.abs(player.speed) * 0.95);
        this.left = Math.min(CLAIM_TIME, this.left + CLAIM_HIT_TIME);
        this.sinceHit = 0;
        this.justHit = true;
      }
    }
    // Whoever did it: a roadblock's share is carried over like yours.
    this.hurt = { rank: runner.rival.rank, damage: runner.damage };

    if (runner.damage >= WRECKED) this.end('won');
    else if (this.left <= 0) this.end('lost');
  }

  /**
   * How fast the bend from the last road onto this one can be taken.
   *
   * The player's own cornering limit, `sqrt(grip * radius)`, with the radius
   * read off the graph: a turn of so many radians spread over half of each
   * road either side of it.
   */
  private bend(from: { road: CityRoad; way: { x: number; z: number } }, runner: Runner): number {
    const way = directionOf(this.city, runner);
    const turn = Math.acos(Math.max(-1, Math.min(1, from.way.x * way.x + from.way.z * way.z)));
    // No road is long enough to make a street corner a sweeper.
    const reach = Math.min(from.road.width * 2, (from.road.length + runner.road.length) / 2);
    return turn < 0.02 ? Infinity : Math.sqrt((LATERAL_GRIP * reach) / turn);
  }

  /** At a junction, take whatever road gets furthest from the player. */
  private away(car: GraphCar, node: number, player: Rammer): CityRoad | null {
    const options = exitsFrom(this.city, car, node);
    if (options.length === 0) return null;

    let best: CityRoad | null = null;
    let bestGap = -Infinity;
    for (const road of options) {
      const far = road.a === node ? this.city.nodes[road.b] : this.city.nodes[road.a];
      const gap = Math.hypot(far.pos.x - player.x, far.pos.z - player.z);
      if (gap > bestGap) {
        bestGap = gap;
        best = road;
      }
    }
    return best;
  }

  private end(how: 'won' | 'lost'): void {
    this.state = how;
    this.hold = CLAIM_RESULT_HOLD;
    if (how === 'won') this.hurt = null;
    this.justEnded = true;
    this.runner = null;
  }
}

/** Whichever of these roads passes nearest the point. */
function nearestRoad(city: City, roads: CityRoad[], x: number, z: number): CityRoad {
  let best = roads[0];
  let bestGap = Infinity;
  for (const road of roads) {
    const a = city.nodes[road.a].pos;
    const b = city.nodes[road.b].pos;
    const gap = Math.hypot((a.x + b.x) / 2 - x, (a.z + b.z) / 2 - z);
    if (gap < bestGap) {
      bestGap = gap;
      best = road;
    }
  }
  return best;
}

/** How far along a road a point is, 0..1 from its `a` end. */
function alongRoad(city: City, road: CityRoad, at: { x: number; z: number }): number {
  const a = city.nodes[road.a].pos;
  const b = city.nodes[road.b].pos;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const t = ((at.x - a.x) * dx + (at.z - a.z) * dz) / Math.max(1, dx * dx + dz * dz);
  return Math.max(0.05, Math.min(0.95, t));
}

/** Positive when the car is pointed at the player rather than away from them. */
function facing(city: City, car: GraphCar, at: Rammer): number {
  const a = city.nodes[car.road.a].pos;
  const b = city.nodes[car.road.b].pos;
  const dx = (b.x - a.x) * (car.forward ? 1 : -1);
  const dz = (b.z - a.z) * (car.forward ? 1 : -1);
  const length = Math.max(1, Math.hypot(dx, dz));
  return ((at.x - car.x) * dx + (at.z - car.z) * dz) / length / Math.max(CAR_RADIUS, 1);
}
