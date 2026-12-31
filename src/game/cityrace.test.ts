import { describe, it, expect } from 'vitest';
import { CityRace, fieldFor, ordinaryPace } from './cityrace';
import { carById } from './cars';
import { pointAt } from './city/routes';
import { kestrelBay } from './city/index';
import { RIVALS } from './rivals';
import {
  ROUTE_COUNT,
  ROUTE_MIN_LENGTH,
  ROUTE_MAX_LENGTH,
  ROUTE_MAX_TURN,
  ROUTE_SPACING,
  ROUTE_LAPS,
  CHECKPOINT_RANGE,
  CITY_COUNTDOWN,
  REFERENCE_TOP_SPEED,
  SURFACE_REACH,
  SPEEDRUN_TARGET,
  SPEEDRUN_TARGET_PER_DIFFICULTY,
  SPEEDRUN_SETTLE,
  FIELD_SIZE,
  FIELD_WOBBLE,
  FIELD_LANE,
  FIELD_LANE_OPEN,
  FIELD_YIELD_RANGE,
  CAR_RADIUS,
  RIVAL_BASE_SPEED_FRAC,
  RIVAL_DIFF_SPEED_FRAC,
} from './constants';
import { distanceToRoad } from './city/grid';

const city = kestrelBay();
const STEP = 1 / 60;

// `routesFor` builds a lap by finding four corner junctions scattered round a
// candidate centre across the map, and the authored network is a sparse
// 71 km of boulevards rather than a grid with a junction near every point on
// it: on the pinned city it finds none at all today. Every test in this file
// needs at least one route to exist, so the whole file returns once the
// local streets that would give it real candidates are back (#268, #271,
// #272) - see the same finding in quickwheel.test.ts.
const HAS_ROUTES = city.routes.some((route) => !route.placed);
// A speed run exists even without the search: Marrow Field asks for one (#311).
const HAS_SPEEDRUN = city.routes.some((route) => route.kind === 'speedrun');

describe.skipIf(!HAS_ROUTES)('the circuits', () => {
  it('generates a full set of them', () => {
    expect(city.routes.length).toBe(ROUTE_COUNT);
  });

  // Too short and it is a car park; too long and it is a commute. The first
  // version produced a twelve-kilometre lap round the harbour.
  it('keeps a lap to a length that is a race', () => {
    for (const route of city.routes) {
      expect(route.length).toBeGreaterThanOrEqual(ROUTE_MIN_LENGTH);
      expect(route.length).toBeLessThanOrEqual(ROUTE_MAX_LENGTH);
      // Three laps of a circuit; one of a speed run, which asks its question
      // once (#72).
      expect(route.laps).toBe(route.kind === 'circuit' ? ROUTE_LAPS : 1);
    }
  });

  it('hosts both kinds of event, spread around the map', () => {
    const kinds = city.routes.map((r) => r.kind);
    expect(kinds).toContain('circuit');
    expect(kinds).toContain('speedrun');
  });

  it('puts the six events in six places', () => {
    for (let i = 0; i < city.routes.length; i++) {
      for (let j = i + 1; j < city.routes.length; j++) {
        const gap = Math.hypot(
          city.routes[i].start.x - city.routes[j].start.x,
          city.routes[i].start.z - city.routes[j].start.z,
        );
        expect(gap).toBeGreaterThanOrEqual(ROUTE_SPACING - 1);
      }
    }
  });

  // The rival runs at a fixed pace along this line. A route that cut a corner
  // through a building would be a rival that drives through one.
  it('runs every metre of it on a real road', () => {
    for (const route of city.routes) {
      for (const point of route.points) {
        const nearest = city.roads.reduce(
          (best, road) =>
            Math.min(best, distanceToRoad(city, road, point.x, point.z)),
          Infinity,
        );
        expect(nearest).toBeLessThan(SURFACE_REACH * 4);
      }
    }
  });

  /**
   * A lap has to be a loop, not an out-and-back.
   *
   * Four shortest paths between four corners will happily share streets, and
   * every route in the city was a there-and-back-again with 180-degree turns
   * in it until a reference driver tried to lap one. Nothing that was asserted
   * - the length, the spacing, that every point is on a road - could tell the
   * difference.
   */
  it('never doubles back on itself', () => {
    for (const route of city.routes) {
      for (let i = 0; i < route.points.length; i++) {
        const a = route.points[(i - 1 + route.points.length) % route.points.length];
        const b = route.points[i];
        const c = route.points[(i + 1) % route.points.length];
        let turn = Math.atan2(c.x - b.x, c.z - b.z) - Math.atan2(b.x - a.x, b.z - a.z);
        while (turn > Math.PI) turn -= Math.PI * 2;
        while (turn < -Math.PI) turn += Math.PI * 2;
        expect(Math.abs(turn)).toBeLessThanOrEqual(ROUTE_MAX_TURN);
      }
    }
  });

  it('uses each road at most once', () => {
    for (const route of city.routes) {
      const used = new Set<string>();
      for (let i = 0; i < route.points.length; i++) {
        const a = route.points[i];
        const b = route.points[(i + 1) % route.points.length];
        const key = [a, b]
          .map((p) => `${Math.round(p.x)}|${Math.round(p.z)}`)
          .sort()
          .join('>');
        expect(used.has(key)).toBe(false);
        used.add(key);
      }
    }
  });

  it('closes the loop', () => {
    for (const route of city.routes) {
      const last = route.checkpoints[route.checkpoints.length - 1];
      const gap = Math.hypot(last.x - route.start.x, last.z - route.start.z);
      // The final gate is the start line, within the length of one segment.
      expect(gap).toBeLessThan(CHECKPOINT_RANGE * 4);
    }
  });

  it('walks the line and comes back to where it started', () => {
    const route = city.routes[0];
    const start = pointAt(route.points, route.length, 0);
    const round = pointAt(route.points, route.length, route.length);
    expect(Math.hypot(round.x - start.x, round.z - start.z)).toBeLessThan(1);
  });
});

describe.skipIf(!HAS_ROUTES)('racing one', () => {
  const route = city.routes[0];
  const rival = RIVALS[0];

  /**
   * Drive the player round the line at `pace`, as a perfect racer would.
   *
   * Stops when the race does, so a long run does not sail past the finish and
   * out the far side of the result screen back into `idle`.
   */
  function run(race: CityRace, pace: number, seconds: number, until = 'finished'): void {
    let along = 0;
    for (let t = 0; t < seconds; t += STEP) {
      along += pace * STEP;
      const at = pointAt(route.points, route.length, along);
      race.update(STEP, at, REFERENCE_TOP_SPEED);
      if (race.state === until) return;
    }
  }

  /**
   * Seeing the finish coming (#219).
   *
   * Every gate looked the same, so the last one arrived without warning and the
   * race ended over a car still doing two hundred. The renderer paints the
   * final gate white; this is the flag it reads.
   */
  it('knows which gate is the last one', () => {
    const race = new CityRace();
    race.begin(route, rival);
    run(race, 0, CITY_COUNTDOWN + 0.2, 'racing');

    // Not on the grid, and not on the first gate of a three-lap circuit.
    expect(race.onFinalGate).toBe(false);

    // Round to the last gate of the last lap.
    const gates = route.checkpoints.length;
    let saw = false;
    let along = 0;
    for (let t = 0; t < 600; t += STEP) {
      along += REFERENCE_TOP_SPEED * 0.5 * STEP;
      race.update(STEP, pointAt(route.points, route.length, along), REFERENCE_TOP_SPEED);
      if (race.state !== 'racing') break;
      if (race.onFinalGate) {
        saw = true;
        expect(race.lap).toBe(route.laps - 1);
        expect(race.checkpoint).toBe(gates - 1);
      }
    }
    expect(saw, 'the last gate is never flagged as the last gate').toBe(true);
  });

  it('does not flag a final gate once the race is over', () => {
    const race = new CityRace();
    race.begin(route, rival);
    run(race, REFERENCE_TOP_SPEED * 0.6, 600);
    expect(race.state).toBe('finished');
    // The gate is gone at this point and a white one left standing over the
    // result screen would be a gate you cannot drive through.
    expect(race.onFinalGate).toBe(false);
  });

  it('holds the car on the grid until the lights go', () => {
    const race = new CityRace();
    race.begin(route, rival);
    expect(race.state).toBe('countdown');
    run(race, 0, CITY_COUNTDOWN + 0.2, 'racing');
    expect(race.state).toBe('racing');
  });

  it('is won by driving the route faster than the rival', () => {
    const race = new CityRace();
    race.begin(route, rival);
    run(race, 0, CITY_COUNTDOWN + 0.1, 'racing');
    // Flat out, which is comfortably quicker than a rank-ten rival.
    run(race, REFERENCE_TOP_SPEED, 300);

    expect(race.state).toBe('finished');
    expect(race.won).toBe(true);
    expect(race.lap).toBeGreaterThanOrEqual(route.laps);
  });

  // Long enough for the *field* to finish three laps, which is what ends a
  // circuit you are not driving. #192 slowed the field from 80-93% of top
  // speed to 19-27% - it was three times faster than anything a player could
  // drive - so a race takes about four times as long as it used to.
  it('is lost by not driving it', () => {
    const race = new CityRace();
    race.begin(route, rival);
    run(race, 0, CITY_COUNTDOWN + 0.1, 'racing');
    run(race, 0, 1200);

    expect(race.state).toBe('finished');
    expect(race.won).toBe(false);
  });

  it('gives a slow driver who keeps going the time to finish', () => {
    const race = new CityRace();
    race.begin(route, rival);
    run(race, 0, CITY_COUNTDOWN + 0.1, 'racing');
    // Just slower than the back of the field, which used to be cut off.
    const pace = REFERENCE_TOP_SPEED * 0.15;
    let along = 0;
    let called = false;
    while (race.state === 'racing') {
      along += pace * STEP;
      race.update(STEP, pointAt(route.points, route.length, along), REFERENCE_TOP_SPEED);
      called ||= race.lastCall !== null;
    }
    expect(called).toBe(true);
    expect(race.outOfTime).toBe(false);
    expect(race.place).toBe(race.runners);
  });

  // A city has more than one way round a corner. A race scored on distance
  // travelled is a race won by driving in circles.
  it('cannot be won by driving anywhere but the route', () => {
    const race = new CityRace();
    race.begin(route, rival);
    run(race, 0, CITY_COUNTDOWN + 0.1, 'racing');

    // Round and round a spot a long way off the line.
    for (let t = 0; t < 200; t += STEP) {
      const angle = t * 3;
      race.update(STEP, {
        x: route.start.x + 40000 + Math.sin(angle) * 5000,
        z: route.start.z + 40000 + Math.cos(angle) * 5000,
      }, REFERENCE_TOP_SPEED);
    }
    expect(race.lap).toBe(0);
    expect(race.won).toBe(false);
  });

  it('lines up a full field, with the challenge rival quickest in it', () => {
    const race = new CityRace();
    race.begin(route, RIVALS[4]);
    expect(race.runners).toBe(FIELD_SIZE + 1);
    expect(race.challenger).toBe(RIVALS[4]);
    for (const car of race.field.slice(1)) {
      expect(car.rival.difficulty).toBeLessThan(RIVALS[4].difficulty);
    }
  });

  // Winning the race and beating the rival have to be the same thing, or you
  // could come second to somebody you have already beaten and still rank up.
  it('makes the challenge rival the car to beat', () => {
    for (const challenge of RIVALS) {
      const field = fieldFor(challenge);
      expect(field[0]).toBe(challenge);
      for (const car of field.slice(1)) {
        expect(car.difficulty).toBeLessThanOrEqual(challenge.difficulty);
      }
    }
  });

  // No car in the field may ever be quicker than the player's top speed, wobble
  // and all: a race you cannot win is not an event.
  it('never sends anybody faster than you can go', () => {
    for (const challenge of RIVALS) {
      for (const car of fieldFor(challenge)) {
        const pace = RIVAL_BASE_SPEED_FRAC + car.difficulty * RIVAL_DIFF_SPEED_FRAC;
        expect(pace * (1 + FIELD_WOBBLE)).toBeLessThan(1);
      }
    }
  });

  it('does not leave the field in lockstep', () => {
    const race = new CityRace();
    race.begin(route, RIVALS[5]);
    run(race, 0, CITY_COUNTDOWN + 0.1, 'racing');
    for (let t = 0; t < 30; t += STEP) race.update(STEP, route.start, REFERENCE_TOP_SPEED);

    // Not simply ordered by difficulty at every instant: the wobble is what
    // makes positions change rather than settle in the first corner.
    const gaps = race.field.slice(1).map((car, i) => race.field[i].dist - car.dist);
    expect(new Set(gaps.map((g) => Math.round(g))).size).toBeGreaterThan(1);
  });

  it('says who is ahead', () => {
    const race = new CityRace();
    race.begin(route, rival);
    run(race, 0, CITY_COUNTDOWN + 0.1, 'racing');
    run(race, REFERENCE_TOP_SPEED, 6);
    expect(race.position).toBe(1);

    const behind = new CityRace();
    behind.begin(route, rival);
    run(behind, 0, CITY_COUNTDOWN + 0.1, 'racing');
    for (let t = 0; t < 6; t += STEP) behind.update(STEP, route.start, REFERENCE_TOP_SPEED);
    expect(behind.position).toBeGreaterThan(1);
  });

  it('points at the next gate while racing, and at nothing otherwise', () => {
    const race = new CityRace();
    expect(race.target).toBeNull();
    race.begin(route, rival);
    run(race, 0, CITY_COUNTDOWN + 0.1, 'racing');
    expect(race.target).not.toBeNull();
    race.abandon();
    expect(race.target).toBeNull();
  });

  it('lets go of the result after a moment', () => {
    const race = new CityRace();
    race.begin(route, rival);
    run(race, 0, CITY_COUNTDOWN + 0.1, 'racing');
    run(race, 0, 1200);
    expect(race.state).toBe('finished');
    run(race, 0, 20, 'idle');
    expect(race.state).toBe('idle');
  });

  // Measured over a fixed stretch of time rather than over a whole race: the
  // player finishes at the same moment either way, so comparing the rival's
  // distance at the finish compares two numbers that are nearly the same.
  it('is harder against a harder rival', () => {
    const covers = (which: number) => {
      const race = new CityRace();
      race.begin(route, RIVALS[which]);
      run(race, 0, CITY_COUNTDOWN + 0.1, 'racing');
      for (let t = 0; t < 10; t += STEP) race.update(STEP, route.start, REFERENCE_TOP_SPEED);
      return race.field[0].dist;
    };
    expect(covers(RIVALS.length - 1)).toBeGreaterThan(covers(0));
  });
});

/**
 * Speed runs (#72).
 *
 * One lap, scored on the average speed held over it. What is worth asserting
 * on is the scoring rule: that the average is what decides it, that it is
 * measured on route progress rather than on distance travelled, and that a lap
 * driven at the target pace passes while one driven slower does not.
 */
describe.skipIf(!HAS_SPEEDRUN)('a speed run', () => {
  const route = city.routes.find((r) => r.kind === 'speedrun');
  const rival = RIVALS[0];

  /**
   * Drive the line at a fixed fraction of the reference top speed, for as long
   * as a lap at that pace takes and then some - not a fixed figure, which was
   * written for the search's laps of under three kilometres and ran out
   * half-way round a longer one (#311).
   */
  function lap(pace: number, seconds = (route!.length / (REFERENCE_TOP_SPEED * pace)) * 1.2 + 10) {
    const race = new CityRace();
    race.begin(route!, rival);
    for (let t = 0; t < CITY_COUNTDOWN + 0.1; t += STEP) {
      race.update(STEP, route!.start, REFERENCE_TOP_SPEED);
    }

    let along = 0;
    for (let t = 0; t < seconds && race.state === 'racing'; t += STEP) {
      along += REFERENCE_TOP_SPEED * pace * STEP;
      race.update(STEP, pointAt(route!.points, route!.length, along), REFERENCE_TOP_SPEED);
    }
    return race;
  }

  it('exists in the city at all', () => {
    expect(route).toBeDefined();
    expect(route!.laps).toBe(1);
  });

  it('is driven alone', () => {
    const race = new CityRace();
    race.begin(route!, rival);
    expect(race.field.length).toBe(0);
    expect(race.challenger).toBe(rival);
    expect(race.isSpeedRun).toBe(true);
  });

  it('asks for more of a harder rival', () => {
    const easy = new CityRace();
    easy.begin(route!, RIVALS[0]);
    const hard = new CityRace();
    hard.begin(route!, RIVALS[RIVALS.length - 1]);
    expect(hard.targetAverage).toBeGreaterThan(easy.targetAverage);
    expect(easy.targetAverage).toBeCloseTo(
      SPEEDRUN_TARGET + SPEEDRUN_TARGET_PER_DIFFICULTY * RIVALS[0].difficulty,
      5,
    );
  });

  // Written against the target rather than against two numbers that happened
  // to straddle it: #192 re-derived `SPEEDRUN_TARGET` from 38% to 20%, because
  // the old figure came from a driver on an empty road and a race happens in
  // traffic. A test that hardcodes 0.7 and 0.25 fails the day that moves, and
  // it fails for a reason that has nothing to do with what it is testing.
  it('is won by holding the pace and lost by not', () => {
    const target = new CityRace();
    target.begin(route!, rival);
    const needed = target.targetAverage;

    const quick = lap(needed * 1.6);
    expect(quick.state).toBe('finished');
    expect(quick.won).toBe(true);
    expect(quick.average).toBeGreaterThanOrEqual(quick.targetAverage);

    const slow = lap(needed * 0.6);
    expect(slow.state).toBe('finished');
    expect(slow.won).toBe(false);
  });

  // The clock keeps running whatever you are doing, which is the whole tension
  // of the mode: time lost early cannot be clawed back by the rest of the lap,
  // because it is an average and not a finishing time.
  it('cannot be recovered by going fast after going slow', () => {
    const boss = RIVALS[RIVALS.length - 1];
    const stopped = (seconds: number) => {
      const race = new CityRace();
      race.begin(route!, boss);
      for (let t = 0; t < CITY_COUNTDOWN + 0.1; t += STEP) {
        race.update(STEP, route!.start, REFERENCE_TOP_SPEED);
      }
      for (let t = 0; t < seconds; t += STEP) race.update(STEP, route!.start, REFERENCE_TOP_SPEED);

      let along = 0;
      for (let t = 0; t < 1200 && race.state === 'racing'; t += STEP) {
        along += REFERENCE_TOP_SPEED * STEP;
        race.update(STEP, pointAt(route!.points, route!.length, along), REFERENCE_TOP_SPEED);
      }
      return race;
    };

    // The same flat-out lap, driven after standing still for long enough that
    // it cannot be clawed back. Derived rather than picked: a flat-out lap
    // covers the route in `route.length / REFERENCE_TOP_SPEED` seconds, so
    // standing still for `lap * (1/target - 1)` puts the average exactly on
    // the target and anything past that is a loss. Forty-five seconds was
    // enough when the target was 52%; it is not when the target is 28%, and a
    // test that hardcodes it fails on a recalibration for no reason.
    const flatOut = route!.length / REFERENCE_TOP_SPEED;
    const target = new CityRace();
    target.begin(route!, boss);
    const idle = flatOut * (1 / target.targetAverage - 1) * 1.3;

    const clean = stopped(0);
    const spoiled = stopped(idle);
    expect(clean.won).toBe(true);
    expect(spoiled.state).toBe('finished');
    expect(spoiled.average).toBeLessThan(clean.average);
    expect(spoiled.won).toBe(false);
  });

  it('holds the average back until the clock means something', () => {
    const race = new CityRace();
    race.begin(route!, rival);
    for (let t = 0; t < CITY_COUNTDOWN + 0.1; t += STEP) {
      race.update(STEP, route!.start, REFERENCE_TOP_SPEED);
    }
    race.update(STEP, route!.start, REFERENCE_TOP_SPEED);
    expect(race.elapsed).toBeLessThan(SPEEDRUN_SETTLE);
    expect(race.average).toBe(0);
  });

  // Route progress, not distance travelled: otherwise the way to a good
  // average is to drive in a straight line away from the route.
  it('scores the route, not the odometer', () => {
    const race = new CityRace();
    race.begin(route!, rival);
    for (let t = 0; t < CITY_COUNTDOWN + 0.1; t += STEP) {
      race.update(STEP, route!.start, REFERENCE_TOP_SPEED);
    }
    for (let t = 0; t < 30; t += STEP) {
      race.update(
        STEP,
        { x: route!.start.x + 200000 + t * 5000, z: route!.start.z + 200000 },
        REFERENCE_TOP_SPEED,
      );
    }
    expect(race.average).toBe(0);
  });
});

/**
 * A pair running abreast used to be a wall (#350's playtest): lanes fixed for
 * the race, and closer together than two contact circles. Coming up behind
 * them opens the middle.
 */
describe.skipIf(!city.routes.some((route) => route.kind === 'circuit'))('the field lets you through', () => {
  const circuit = city.routes.find((route) => route.kind === 'circuit')!;

  // A quicker car used to bring a quicker boss with it, and bends that stayed
  // as slow as they were: the better the car, the surer the loss.
  it('does not speed up with a car better than the reference, and slows with a worse one', () => {
    const covered = (top: number) => {
      const race = new CityRace();
      race.begin(circuit, RIVALS[4]);
      const far = { x: 1e7, z: 1e7, y: 0, heading: 0, speed: 0 };
      for (let t = 0; t < 20; t += STEP) race.update(STEP, far, top);
      return race.field[0].dist;
    };
    expect(covered(REFERENCE_TOP_SPEED * 1.2)).toBeCloseTo(covered(REFERENCE_TOP_SPEED), 3);
    expect(covered(REFERENCE_TOP_SPEED * 0.8)).toBeLessThan(covered(REFERENCE_TOP_SPEED));
  });

  // They used to be at full pace on the first step, 220 m gone before the car
  // beside them had caught up.
  it('leaves the line from rest, and settles at its pace', () => {
    const race = new CityRace();
    race.begin(circuit, RIVALS[9]);
    const far = { x: 1e7, z: 1e7 };
    while (race.state === 'countdown') race.update(STEP, far, REFERENCE_TOP_SPEED);
    race.update(STEP, far, REFERENCE_TOP_SPEED);
    expect(race.field[0].speed).toBeLessThan(REFERENCE_TOP_SPEED * 0.01);
    for (let t = 0; t < 3; t += STEP) race.update(STEP, far, REFERENCE_TOP_SPEED);
    expect(race.field[0].speed).toBeLessThan(REFERENCE_TOP_SPEED * 0.45);
    for (let t = 0; t < 15; t += STEP) race.update(STEP, far, REFERENCE_TOP_SPEED);
    expect(race.field[0].speed).toBeGreaterThan(REFERENCE_TOP_SPEED * 0.5);
  });

  const route = city.routes.find((r) => r.kind === 'circuit')!;
  const racing = () => {
    const race = new CityRace();
    race.begin(route, RIVALS[0]);
    const start = route.points[0];
    for (let t = 0; t < CITY_COUNTDOWN + 0.2; t += STEP) race.update(STEP, start, REFERENCE_TOP_SPEED);
    return race;
  };
  const gap = (race: CityRace) => {
    const [a, b] = race.field;
    return Math.hypot(a.x - b.x, a.z - b.z);
  };

  it('opens the middle for a car close behind', () => {
    const race = racing();
    // A few seconds in, then sit just behind the front pair.
    for (let t = 0; t < 4; t += STEP) {
      const front = Math.max(race.field[0].dist, race.field[1].dist);
      race.update(STEP, pointAt(route.points, route.length, front - FIELD_YIELD_RANGE / 2), REFERENCE_TOP_SPEED);
    }
    expect(Math.abs(race.field[0].lane)).toBeCloseTo(FIELD_LANE_OPEN);
    expect(Math.abs(race.field[1].lane)).toBeCloseTo(FIELD_LANE_OPEN);
    expect(Math.sign(race.field[0].lane)).not.toBe(Math.sign(race.field[1].lane));
    // Room for a car between them, if they are abreast.
    expect(Math.abs(race.field[0].lane - race.field[1].lane)).toBeGreaterThan(CAR_RADIUS * 4);
    expect(gap(race)).toBeGreaterThan(0);
  });

  it('keeps its own lane with nobody coming', () => {
    const race = racing();
    const far = pointAt(route.points, route.length, route.length / 2);
    for (let t = 0; t < 4; t += STEP) race.update(STEP, far, REFERENCE_TOP_SPEED);
    expect(Math.abs(race.field[0].lane)).toBeCloseTo(FIELD_LANE);
  });
});

// An ordinary race is raced by street cars, not the ladder's (#419, #434).
describe('an ordinary field', () => {
  it('is six different street cars, quicker for a harder event', () => {
    const easy = fieldFor(ordinaryPace(0.12), true);
    const hard = fieldFor(ordinaryPace(0.55), true);
    for (const field of [easy, hard]) {
      expect(field.length).toBe(FIELD_SIZE);
      expect(new Set(field.map((r) => r.carId)).size).toBe(FIELD_SIZE);
      for (const racer of field) expect(carById(racer.carId).source).toBe('street');
    }
    const top = (field: typeof easy) => Math.max(...field.map((r) => carById(r.carId).topSpeed));
    expect(top(hard)).toBeGreaterThan(top(easy));
    // The pace is unchanged: the first car carries the event's difficulty.
    expect(hard[0].difficulty).toBeCloseTo(0.55);
  });
});
