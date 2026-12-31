import { describe, it, expect } from 'vitest';
import { CityWorld } from './cityworld';
import { CARS } from './cars';
import { eventsFor } from './carevents';
import { CAR_RADIUS, FINALE_HOLD, STEP, STORY_HOLD } from './constants';
import { FINALE_SEEN, leftToDo } from './finale';
import { RIVALS } from './rivals';

const NONE = { left: false, right: false, up: false, down: false, confirm: false, nitro: false };
const run = (world: CityWorld, seconds: number, confirm = false) => {
  for (let t = 0; t < seconds; t += STEP) world.step(STEP, { ...NONE, confirm });
};
const until = (done: () => boolean, world: CityWorld, seconds: number) => {
  for (let t = 0; t < seconds && !done(); t += STEP) world.step(STEP, NONE);
  return done();
};

/** One rival to go, and their car run down and wrecked. */
function lastClaim(): CityWorld {
  const world = new CityWorld(undefined, { traffic: false, police: false });
  world.beaten = RIVALS.length - 1;
  world.rep.total = 100_000;
  world.story.seen.add('first-find'); // long since told, by the last rival
  run(world, 0.1);
  world.claim.begin(RIVALS[RIVALS.length - 1], world, world.onRoad);
  for (let t = 0; t < 90 && world.claim.state === 'running'; t += STEP) {
    const runner = world.claim.runner!;
    world.x = runner.x - Math.sin(runner.heading) * CAR_RADIUS;
    world.z = runner.z - Math.cos(runner.heading) * CAR_RADIUS;
    world.y = runner.y;
    world.heading = runner.heading;
    world.speed = world.maxSpeed;
    world.step(STEP, NONE);
  }
  return world;
}

/** The card up, with nothing else going on. */
function cardUp(): CityWorld {
  const world = lastClaim();
  expect(until(() => world.finale.state === 'up', world, 60)).toBe(true);
  return world;
}

describe('the end of the ladder', { timeout: 30_000 }, () => {
  it('says the story line, then puts the card up', () => {
    const world = lastClaim();
    expect(world.beaten).toBe(RIVALS.length);
    expect(world.finale.state).toBe('owed');
    expect(until(() => world.story.current !== null, world, STORY_HOLD * 2)).toBe(true);
    expect(world.story.current!.text).toContain('Nobody left above you');
    expect(world.finale.state).toBe('owed');
    expect(until(() => world.finale.state === 'up', world, STORY_HOLD * 3)).toBe(true);
    expect(world.finaleTotals.cars[0]).toBe(2);
  });

  it('stops the world until it is read, and not on a press held from before', () => {
    const world = cardUp();
    const { x, z } = world;
    for (let t = 0; t < FINALE_HOLD * 3; t += STEP) world.step(STEP, { ...NONE, up: true, confirm: true });
    expect(world.finale.state).toBe('up');
    expect([world.x, world.z]).toEqual([x, z]);
    run(world, 0.1);
    run(world, STEP, true);
    expect(world.finale.state).toBe('none');
    for (let t = 0; t < 2; t += STEP) world.step(STEP, { ...NONE, up: true });
    expect(Math.hypot(world.x - x, world.z - z)).toBeGreaterThan(CAR_RADIUS);
  });

  it('comes back after a reload in the middle, and never once read', () => {
    cardUp().save();
    const again = new CityWorld(undefined, { traffic: false, police: false });
    expect(until(() => again.finale.state === 'up', again, 60)).toBe(true);
    run(again, FINALE_HOLD + 0.1);
    run(again, STEP, true);
    expect(again.story.seen.has(FINALE_SEEN)).toBe(true);

    const later = new CityWorld(undefined, { traffic: false, police: false });
    expect(later.beaten).toBe(RIVALS.length);
    expect(until(() => later.finale.state !== 'none', later, 5)).toBe(false);
  });

  it('leaves every ordinary race open, in any car', () => {
    const world = cardUp();
    run(world, FINALE_HOLD + 0.1);
    run(world, STEP, true);
    for (const car of [CARS[0], CARS[CARS.length - 1]]) {
      world.drive(car);
      for (const route of world.city.routes) {
        world.x = route.start.x;
        world.z = route.start.z;
        world.speed = 0;
        run(world, 0.1);
        run(world, STEP, true);
        expect(world.race.state, `${route.name} in ${car.id}`).toBe('countdown');
        expect(world.race.challenger).toBeNull();
        world.race.abandon();
      }
    }
  });

  // It used to begin one and call it off in the same step, which looked like a
  // race that would not start.
  it('does not start a race under BUSTED, and does right after it', () => {
    const world = new CityWorld(undefined, { traffic: false, police: false });
    const route = world.city.routes[0];
    world.x = route.start.x;
    world.z = route.start.z;
    run(world, 0.1);
    world.busted = true;
    run(world, STEP, true);
    expect(world.race.state).toBe('idle');
    run(world, 5);
    expect(world.busted).toBe(false);
    run(world, STEP, true);
    expect(world.race.state).toBe('countdown');
  });

  it('counts what is left, and says so when nothing is', () => {
    const none = { rivals: 10, rep: 1, cars: [3, 3], boards: [5, 5], cameras: [2, 2], routes: [9, 9] } as const;
    const totals = { ...none, cars: [2, 3], boards: [1, 5] } as unknown as Parameters<typeof leftToDo>[0];
    expect(leftToDo(totals)).toBe('Still out there: 1 car to find and 4 boards to smash.');
    expect(leftToDo(none as unknown as Parameters<typeof leftToDo>[0])).toContain('nothing left');
  });

  it('counts a race once, whichever cars have won it', () => {
    const world = new CityWorld(undefined, { traffic: false, police: false });
    const routes = world.city.routes;
    expect(world.finaleTotals.routes).toEqual([0, routes.length]);
    for (const car of [CARS[0], CARS[1]]) {
      const event = eventsFor(car, routes).find((e) => e.route === routes[0])!;
      world.results.set(event.id, 1);
    }
    expect(world.finaleTotals.routes).toEqual([1, routes.length]);
  });
});
