import {
  ACCEL_TIME,
  CHECKPOINT_RANGE,
  CITY_COUNTDOWN,
  CITY_RESULT_HOLD,
  RIVAL_BASE_SPEED_FRAC,
  RIVAL_DIFF_SPEED_FRAC,
  FIELD_SHAKEN_PACE,
  FIELD_SIZE,
  FIELD_SPREAD,
  FIELD_GRID,
  FIELD_WOBBLE,
  FIELD_LANE,
  FIELD_LANE_EASE,
  FIELD_LANE_OPEN,
  FIELD_LANE_WIDEST,
  FIELD_CLEAR,
  FIELD_YIELD_RANGE,
  LAST_CALL_MAX,
  LAST_CALL_MIN,
  LAST_CALL_SLACK,
  SPEEDRUN_TARGET,
  SPEEDRUN_TARGET_PER_DIFFICULTY,
  SPEEDRUN_SETTLE,
  REFERENCE_TOP_SPEED,
} from './constants';
import { routeAt, routeGradeAt } from './city/routes';
import { slopeSpeed } from './slope';
import type { CityRoute } from './city/types';
import { RIVALS, type Rival } from './rivals';
import { CARS } from './cars';
import { NORMAL_TERMS, type Terms } from './difficulty';

/**
 * A race in Kestrel Bay (#70).
 *
 * The event type the genre runs most: a circuit, three laps of a loop of real
 * streets, against a rival off the ladder. It is what the city was missing -
 * somewhere for the Rep to go and something to do between pursuits.
 *
 * Two things are worth knowing about how it works.
 *
 * There are two kinds of event and they differ only in how they are scored. A
 * circuit is three laps against a field, won on position. A speed run is one
 * lap alone, won on the average speed you held over it - which makes every
 * moment spent slow cost something, where a circuit lets you claw a bad corner
 * back on the next straight.
 *
 * The player is tracked by **checkpoints**, not by distance. A city has more
 * than one way round a corner, and a race scored on distance travelled is a
 * race won by driving in circles; a race scored on gates passed in order is a
 * race that has to be driven round the route.
 *
 * The field is tracked by **distance along the line**. They are not cars
 * navigating the graph, and that is deliberate: a rival that could get lost
 * would be a rival whose difficulty is whatever the junction picker happened
 * to do, and the ladder is tuned against a number.
 */
export type CityRaceState = 'idle' | 'countdown' | 'racing' | 'finished';

/** One car in the field, as a position along the route. */
export interface RaceRival {
  rival: Rival;
  /** How far round the lap, cumulative over laps. */
  dist: number;
  x: number;
  z: number;
  heading: number;
  /** Where in its own pace wobble it is, so the field is not in lockstep. */
  phase: number;
  /** How quickly that wobble cycles. */
  rate: number;
  /** How far off the route line it runs, so a pack reads as a pack. */
  lane: number;
  /** The lane it keeps when nobody is coming through: its side of the grid. */
  home: number;
  /** How far back its row of the grid sits. Drawing only (#217). */
  back: number;
  /**
   * A body as well as a position (#350): the height the world puts it at, the
   * pace it is doing, how beaten up it is, and whether it has been taken out
   * of the race. It still runs the route at its tuned pace - its difficulty
   * stays a number - but you can hit it.
   */
  y: number;
  speed: number;
  damage: number;
  out: boolean;
  /** Seconds of lost pace left from being hit. */
  shaken: number;
  /** How hard it pulls, from the car it is in: a grid of supercars leaves like one. */
  accel: number;
}

/**
 * The field for a challenge (#71).
 *
 * The rival being challenged is always the quickest car in it, and the rest
 * are that rival's difficulty stepped down. The *identities* are borrowed from
 * further along the roster only so the field has names and colours in it;
 * their pace comes from the challenge. Using those rivals' own difficulties
 * would make the first event on the ladder a race against five people you have
 * not earned yet.
 */
/**
 * The pace of an ordinary race (#419): no ladder rival, just a car to set the
 * field's speed at the route's difficulty. It borrows the looks of whichever
 * rival drives nearest that pace, so the field is not a row of blanks.
 */
export function ordinaryPace(difficulty: number): Rival {
  const donor = RIVALS.reduce((best, rival) =>
    Math.abs(rival.difficulty - difficulty) < Math.abs(best.difficulty - difficulty) ? rival : best,
  );
  return { ...donor, difficulty };
}

export function fieldFor(challenge: Rival, ordinary = false): Rival[] {
  if (ordinary) return ordinaryField(challenge);
  const from = Math.max(0, RIVALS.indexOf(challenge));
  const field: Rival[] = [challenge];
  for (let i = 1; i < FIELD_SIZE; i++) {
    const donor = RIVALS[(from + i) % RIVALS.length];
    field.push({ ...donor, difficulty: Math.max(0.05, challenge.difficulty - i * FIELD_SPREAD) });
  }
  return field;
}

/**
 * An ordinary race's field (#419): cars off the street, not the ladder's.
 * Borrowing the rivals' identities drew an easy race as a grid of hypercars
 * once cars had bodies of their own (#434). The pace is the same as ever -
 * the challenge's difficulty stepped down - but who is driving what comes
 * from the parked cars, at the point in their order the difficulty points to:
 * an easy event is hatches and saloons, a hard one the quick end of the street.
 */
function ordinaryField(challenge: Rival): Rival[] {
  const street = CARS.filter((car) => car.source === 'street').sort((a, b) => a.topSpeed - b.topSpeed);
  const at = Math.round(Math.max(0, Math.min(1, challenge.difficulty / 0.6)) * (street.length - 1));
  // Six neighbours around that point, quickest first: the first car is the
  // pace, and the pace should be the quickest thing on the grid.
  const start = Math.max(0, Math.min(street.length - FIELD_SIZE, at - Math.floor(FIELD_SIZE / 2)));
  const cars = street.slice(start, start + FIELD_SIZE).reverse();
  const field: Rival[] = [];
  for (let i = 0; i < cars.length; i++) {
    const car = cars[i];
    field.push({
      ...challenge,
      name: car.name,
      car: car.name,
      color: car.colour,
      carId: car.id,
      difficulty: Math.max(0.05, challenge.difficulty - i * FIELD_SPREAD),
    });
  }
  return field;
}

export interface Racer {
  x: number;
  z: number;
}

/** Which way the route runs, `along` it. */
export function routeHeading(route: CityRoute, along: number): number {
  const at = routeAt(route, along);
  const ahead = routeAt(route, along + 200);
  return Math.atan2(ahead.x - at.x, ahead.z - at.z);
}

export class CityRace {
  state: CityRaceState = 'idle';
  route: CityRoute | null = null;
  /**
   * Everyone else on the road. Empty in a speed run, which is driven alone.
   */
  readonly field: RaceRival[] = [];
  /**
   * Who sets the pace: the quickest car in the field, or in a speed run the
   * target. Held separately, because a speed run has no field. In an ordinary
   * race this is a stand-in with the route's difficulty (#419).
   */
  challenge: Rival | null = null;
  /**
   * Whether this is a rival's race (#419): the ladder moves on it, the police
   * come out for it, and winning it is followed by running them down. An
   * ordinary race ends at the finish line.
   */
  ladder = false;

  /** What this event is run at (`difficulty.ts`), from the moment it begins. */
  terms: Readonly<Terms> = NORMAL_TERMS;

  countdown = 0;
  /** Laps completed. */
  lap = 0;
  /** The checkpoint being driven at, within the current lap. */
  checkpoint = 0;
  /** How far round, cumulative over laps: what the position is judged on. */
  playerDist = 0;
  /** Set once the race is over, and true when it was won. */
  won = false;
  /** Seconds the result banner has left. */
  resultHold = 0;
  /** True once the challenged rival has been taken down in the race (#350). */
  tookOut = false;
  /** True on the step a race finishes, so the world can pay for it once. */
  justFinished = false;

  /** Seconds left to finish, once the whole field is home. Null until then. */
  lastCall: number | null = null;
  /** True when that ran out: lost without reaching the line. */
  outOfTime = false;
  /** Is this another go at a race just lost? The course has been shown already. */
  again = false;

  /** Seconds since the lights went. The clock a speed run is scored against. */
  elapsed = 0;

  /** Where the next gate is, for the HUD to point at. Null outside a race. */
  get target(): { x: number; z: number } | null {
    if (this.state !== 'racing' || !this.route) return null;
    return this.route.checkpoints[this.checkpoint] ?? null;
  }

  /** The rival whose defeat moves the ladder. Null in an ordinary race (#419). */
  get challenger(): Rival | null {
    return this.ladder ? this.challenge : null;
  }

  /** Where you are running, 1 for the lead. */
  get position(): number {
    // A car taken out is out of the finishing order (#350).
    return 1 + this.field.reduce((n, car) => n + (!car.out && car.dist > this.playerDist ? 1 : 0), 0);
  }

  /**
   * Where you finished, once you have (#357): your position in a circuit, and
   * in a speed run - which has no field, so its position is always 1 - first
   * for a win and nowhere for anything else. Null before the finish.
   */
  get place(): number | null {
    if (this.state !== 'finished') return null;
    if (this.isSpeedRun) return this.won ? 1 : null;
    return this.position;
  }

  /** How many cars are in the race, you included. */
  get runners(): number {
    return this.field.length + 1;
  }

  /** Is this a speed run rather than a circuit? */
  /**
   * Is the gate you are driving at the last one (#219)?
   *
   * Every gate looks the same, so the finish arrived without warning and the
   * race ended with a banner over a car still doing 200 - "wasn't clear that
   * it's over", as the playtest put it. Knowing which gate is the last one is
   * what lets the renderer say so before you reach it.
   */
  get onFinalGate(): boolean {
    const route = this.route;
    if (!route || this.state !== 'racing') return false;
    return this.lap === route.laps - 1 && this.checkpoint === route.checkpoints.length - 1;
  }

  get isSpeedRun(): boolean {
    return this.route?.kind === 'speedrun';
  }

  /**
   * The average speed held so far, as a fraction of the reference car's top
   * speed. Held back for the first moment, where dividing by the clock gives
   * a number that swings from nothing to everything and back.
   */
  get average(): number {
    if (this.elapsed < SPEEDRUN_SETTLE) return 0;
    return this.playerDist / this.elapsed / REFERENCE_TOP_SPEED;
  }

  /** The average a speed run has to beat. Zero outside one. */
  get targetAverage(): number {
    const challenge = this.challenge;
    if (!this.isSpeedRun || !challenge) return 0;
    return (SPEEDRUN_TARGET + SPEEDRUN_TARGET_PER_DIFFICULTY * challenge.difficulty) * this.terms.target;
  }

  /** How far round one lap each gate is. */
  private get spacing(): number {
    const route = this.route;
    return route ? route.length / route.checkpoints.length : 1;
  }

  /**
   * Line up for a lap of `route` against `rival`: a rival's race when
   * `ladder`, and otherwise an ordinary one with `rival` as the pace (#419).
   */
  begin(route: CityRoute, rival: Rival, ladder = true, terms: Readonly<Terms> = NORMAL_TERMS, again = false): void {
    this.terms = terms;
    this.route = route;
    this.ladder = ladder;
    this.state = 'countdown';
    this.countdown = CITY_COUNTDOWN;
    this.lap = 0;
    this.checkpoint = 0;
    this.playerDist = 0;
    this.won = false;
    this.justFinished = false;
    this.tookOut = false;
    this.lastCall = null;
    this.outOfTime = false;
    this.again = again;
    this.elapsed = 0;

    this.field.length = 0;
    this.challenge = rival;
    // A speed run is driven alone: it is a question about your own lap, and a
    // field on the road would be answering a different one.
    const grid = route.kind === 'speedrun' ? [] : fieldFor(rival, !ladder);
    for (let i = 0; i < grid.length; i++) {
      this.field.push({
        rival: grid[i],
        dist: 0,
        x: route.start.x,
        z: route.start.z,
        heading: 0,
        // Spread round the circle and given different rates, so the field
        // drifts against itself instead of surging as one car.
        phase: (i / grid.length) * Math.PI * 2,
        rate: 0.35 + i * 0.07,
        // Two abreast, in rows: a grid rather than a wall. Six across is wider
        // than the road (#217).
        lane: (i % 2 === 0 ? -1 : 1) * FIELD_LANE,
        home: (i % 2 === 0 ? -1 : 1) * FIELD_LANE,
        back: Math.floor(i / 2) * FIELD_GRID,
        y: 0,
        speed: 0,
        damage: 0,
        out: false,
        shaken: 0,
        accel: CARS.find((car) => car.id === grid[i].carId)?.accel ?? 1,
      });
    }
    // On the grid from the first frame of it: they used to be a heap on the
    // line, all six in one spot and in the player's car, until the lights went.
    for (const car of this.field) this.stand(route, car);
  }

  /** Put a car where its distance, lane and row say it is, facing along the route. */
  private stand(route: CityRoute, car: RaceRival): void {
    const at = routeAt(route, car.dist);
    const way = routeHeading(route, car.dist);
    car.heading = way;
    car.x = at.x - Math.cos(way) * car.lane - Math.sin(way) * car.back;
    car.z = at.z + Math.sin(way) * car.lane - Math.cos(way) * car.back;
  }

  /** Give up on it: a bust, or a new event started somewhere else. */
  abandon(): void {
    this.state = 'idle';
    this.route = null;
    this.field.length = 0;
    this.challenge = null;
    this.ladder = false;
    this.justFinished = false;
  }

  update(dt: number, player: Racer, maxSpeed: number): void {
    this.justFinished = false;
    const route = this.route;
    if (!route) return;

    if (this.state === 'countdown') {
      this.countdown -= dt;
      if (this.countdown <= 0) this.state = 'racing';
      return;
    }

    if (this.state === 'finished') {
      this.resultHold -= dt;
      if (this.resultHold <= 0) this.abandon();
      return;
    }

    if (this.state !== 'racing' || !this.challenge) return;

    this.elapsed += dt;
    this.advancePlayer(route, player);
    for (const car of this.field) this.advanceRival(route, car, dt, maxSpeed, player);

    const finishLine = route.length * route.laps;
    if (this.playerDist >= finishLine) {
      // A circuit is won on where you finished; a speed run on what you held.
      this.finish(this.isSpeedRun ? this.average >= this.targetAverage : this.position === 1);
      return;
    }
    // Once the whole field is home the clock starts on you, and the race is
    // over when it runs out. A speed run has nobody to lose to, so it runs
    // until you finish it.
    if (this.isSpeedRun) return;
    if (this.lastCall !== null) {
      this.lastCall -= dt;
      if (this.lastCall > 0) return;
      this.outOfTime = true;
      this.finish(false);
    } else if (this.field.every((car) => car.out || car.dist >= finishLine)) {
      const needed = ((finishLine - this.playerDist) * this.elapsed) / Math.max(1, this.playerDist);
      this.lastCall = Math.max(LAST_CALL_MIN, Math.min(LAST_CALL_MAX, needed * LAST_CALL_SLACK));
    }
  }

  /**
   * A car in the field taken down (#350). It stops where it is and drops out
   * of the finishing order. The rival being challenged is the one that
   * matters: take them out and the race is won, which is a legitimate way to
   * win it, as it is in the reference game.
   */
  takeDown(car: RaceRival): void {
    if (car.out || this.state !== 'racing') return;
    car.out = true;
    car.speed = 0;
    // Only in a rival's race. In an ordinary one the quickest car is a pace,
    // not a person, and taking it out is a takedown rather than a win.
    this.tookOut = this.ladder && car.rival.name === this.challenge?.name;
    if (this.tookOut) this.finish(true);
  }

  /**
   * A spot on the route between `minLead` and `maxLead` ahead of the player,
   * `lead` ahead unless a gate falls in that window, when it is just short of
   * the gate (#340). With the way the route runs there, for lining a barrier
   * up across it. Null outside a race.
   */
  roadAhead(
    minLead: number,
    maxLead: number,
    lead: number,
    beforeGate: number,
  ): { x: number; z: number; dx: number; dz: number } | null {
    const route = this.route;
    if (!route || this.state !== 'racing') return null;
    const here = this.playerDist;
    let along = here + Math.min(maxLead, Math.max(minLead, lead));
    // The next gate that is far enough ahead to be a warning, and near enough
    // to be in reach.
    for (let i = 1; i <= route.checkpoints.length; i++) {
      const gate = Math.floor(here / this.spacing + i) * this.spacing - beforeGate;
      if (gate - here < minLead) continue;
      if (gate - here <= maxLead) along = gate;
      break;
    }
    const at = routeAt(route, along);
    const next = routeAt(route, along + 200);
    const length = Math.max(1, Math.hypot(next.x - at.x, next.z - at.z));
    return { x: at.x, z: at.z, dx: (next.x - at.x) / length, dz: (next.z - at.z) / length };
  }

  /** Gates passed, plus how far it is to the next one. */
  private advancePlayer(route: CityRoute, player: Racer): void {
    const gate = route.checkpoints[this.checkpoint];
    const gap = Math.hypot(gate.x - player.x, gate.z - player.z);
    if (gap < CHECKPOINT_RANGE) {
      this.checkpoint++;
      if (this.checkpoint >= route.checkpoints.length) {
        this.checkpoint = 0;
        this.lap++;
      }
    }

    // The partial is only for the position readout, so a straight-line guess
    // at how far past the last gate you are is exactly good enough.
    const toNext = Math.hypot(
      route.checkpoints[this.checkpoint].x - player.x,
      route.checkpoints[this.checkpoint].z - player.z,
    );
    const partial = Math.max(0, Math.min(1, 1 - toNext / this.spacing));
    this.playerDist =
      this.lap * route.length + this.checkpoint * this.spacing + partial * this.spacing;
  }

  private advanceRival(route: CityRoute, car: RaceRival, dt: number, maxSpeed: number, player: Racer): void {
    if (car.out) return;
    // Their pace is of your top speed only as far as the reference car's. It
    // used to follow you all the way up, and a quicker car is only quicker
    // between the bends: the boss held 0.64 of whatever you brought, so the
    // faster the car you had won the more surely you lost to them in it.
    // Below it they still slow down with you, or a heavy car's own events
    // could not be won in it.
    const base = Math.min(maxSpeed, REFERENCE_TOP_SPEED) * (RIVAL_BASE_SPEED_FRAC + car.rival.difficulty * RIVAL_DIFF_SPEED_FRAC);
    // Wandering pace, so positions actually change: without it every place is
    // settled in the first corner and the rest of the race is a procession.
    // And less of it for a moment after being hit (#350).
    car.shaken = Math.max(0, car.shaken - dt);
    // And the hill, the way every car on the graph feels it (#255): the field is
    // positions along the line, and without this it ran up the Kestrel Climb
    // (#454) at its flat pace while the car it was racing lost a fifth of its
    // top speed to the slope - measured, it finished before a perfect driver
    // could, and the race could not be won.
    const hill = slopeSpeed(routeGradeAt(route, car.dist));
    const pace =
      base *
      this.terms.field *
      hill *
      (1 + FIELD_WOBBLE * Math.sin(this.elapsed * car.rate + car.phase)) *
      (car.shaken > 0 ? FIELD_SHAKEN_PACE : 1);
    // Up to that pace the way a car gets there, and not from the first step.
    // They used to leave the line already at full speed while you left it from
    // rest, which was 220 m gone before you had caught their pace: more than
    // the whole difference between one rank and the next.
    const top = Math.min(maxSpeed, REFERENCE_TOP_SPEED);
    const pull = car.accel * (REFERENCE_TOP_SPEED / ACCEL_TIME) * Math.max(0, 1 - (car.speed / top) ** 2);
    car.speed = Math.min(pace, car.speed + pull * dt);
    const was = { x: car.x, z: car.z };
    car.dist += car.speed * dt;

    const at = routeAt(route, car.dist);
    // A little way ahead on the line, so the offset is taken across the road
    // rather than across whatever direction the last step happened to be.
    const ahead = routeAt(route, car.dist + 200);
    const dirX = ahead.x - at.x;
    const dirZ = ahead.z - at.z;
    const length = Math.max(1, Math.hypot(dirX, dirZ));

    // Out to its own side while you are coming up behind it, so a pair leaves
    // you the middle (FIELD_LANE_OPEN). Measured from where it is now, in
    // world space: `dist` is scored on the line and says nothing about where
    // the player's car actually is.
    const behind = ((car.x - player.x) * dirX + (car.z - player.z) * dirZ) / length;
    const side = Math.sign(car.home);
    const theirs = (-(player.x - at.x) * dirZ + (player.z - at.z) * dirX) / length;
    const open = Math.min(FIELD_LANE_WIDEST, Math.max(FIELD_LANE_OPEN, side * theirs + FIELD_CLEAR));
    const target = behind > 0 && behind < FIELD_YIELD_RANGE ? side * open : car.home;
    const step = FIELD_LANE_EASE * dt;
    car.lane += Math.max(-step, Math.min(step, target - car.lane));
    // Across for the lane, and back along the road for the row it is in. The
    // row is drawing only: `dist` is what the race is scored on and it is not
    // touched here, so a car three rows back is not three rows behind.
    car.x = at.x - (dirZ / length) * car.lane - (dirX / length) * car.back;
    car.z = at.z + (dirX / length) * car.lane - (dirZ / length) * car.back;

    // Pointed the way it is actually going, taken from where it just was: the
    // route is a polyline and its direction is whatever the last step did.
    const dx = car.x - was.x;
    const dz = car.z - was.z;
    if (Math.hypot(dx, dz) > 1) car.heading = Math.atan2(dx, dz);
  }

  private finish(won: boolean): void {
    this.state = 'finished';
    this.won = won;
    this.justFinished = true;
    this.resultHold = CITY_RESULT_HOLD;
  }
}
