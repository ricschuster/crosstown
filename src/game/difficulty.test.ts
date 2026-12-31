import { beforeEach, describe, expect, it } from 'vitest';
import { CityWorld } from './cityworld';
import { STEP } from './constants';
import { DIFFICULTIES, EASE_AFTER, easeFor, NORMAL_TERMS, termsFor } from './difficulty';
import { decodeProgress } from './progress';
import { RIVALS } from './rivals';
import { memoryStore, setStore } from './storage';

// The city, built here rather than inside whichever test comes first.
new CityWorld(undefined, { traffic: false, police: false });

const NONE = { left: false, right: false, up: false, down: false, confirm: false, nitro: false };
const REAPER = RIVALS[9];

beforeEach(() => setStore(memoryStore()));

/** A world parked on the next rival's line with the Rep to race them. */
function atTheLine(difficulty?: (typeof DIFFICULTIES)[number]): CityWorld {
  const world = new CityWorld(undefined, { traffic: false, police: false, difficulty });
  world.rep.total = 1e6;
  const { start } = world.rivalRoute!;
  world.x = start.x;
  world.z = start.z;
  return world;
}

/** Press confirm and let the field run for a while after the lights. */
function paceOfTheField(world: CityWorld): number {
  world.step(STEP, { ...NONE, confirm: true });
  expect(world.race.challenger).not.toBeNull();
  for (let t = 0; t < 60 && world.race.state === 'countdown'; t += STEP) world.step(STEP, NONE);
  for (let t = 0; t < 20; t += STEP) world.step(STEP, NONE);
  return world.race.field[0].dist;
}

describe('the difficulty', () => {
  it('is the tuning itself on Normal, and what a world has unless told', () => {
    expect(new Set(Object.values({ ...NORMAL_TERMS, heat: 1 }))).toEqual(new Set([1]));
    expect(NORMAL_TERMS.heat).toBe(0);
    expect(termsFor('normal')).toEqual(NORMAL_TERMS);
    expect(new CityWorld(undefined, { traffic: false, police: false }).difficulty).toBe('normal');
  });

  it('puts the three in order, in the field you race', () => {
    const [relaxed, normal, hard] = DIFFICULTIES.map((d) => paceOfTheField(atTheLine(d)));
    expect(relaxed).toBeLessThan(normal);
    expect(normal).toBeLessThan(hard);
  });

  it('waits for the next event: a race under way keeps the terms it began on', () => {
    const world = atTheLine('normal');
    world.step(STEP, { ...NONE, confirm: true });
    world.difficulty = 'relaxed';
    for (let t = 0; t < 1; t += STEP) world.step(STEP, NONE);
    expect(world.race.terms).toEqual(NORMAL_TERMS);
  });
});

describe('the safety net', () => {
  const losses = (count: number) => ({ rank: REAPER.rank, count });

  it('stays out of it until a rival has won several times, then grows to a cap', () => {
    expect(easeFor('normal', REAPER, losses(EASE_AFTER - 1))).toBe(0);
    const first = easeFor('normal', REAPER, losses(EASE_AFTER));
    expect(first).toBeGreaterThan(0);
    const most = easeFor('normal', REAPER, losses(50));
    expect(most).toBeGreaterThan(first);
    expect(most).toBeLessThanOrEqual(0.1);
    expect(easeFor('relaxed', REAPER, losses(50))).toBe(most);
  });

  it('is for that rival only, and never on Hard', () => {
    expect(easeFor('normal', RIVALS[8], losses(50))).toBe(0);
    expect(easeFor('hard', REAPER, losses(50))).toBe(0);
  });

  it('counts goes lost to a rival, says so, saves them, and slows their field', () => {
    const fresh = paceOfTheField(atTheLine());
    setStore(memoryStore());
    const world = atTheLine();
    for (let i = 0; i < EASE_AFTER; i++) {
      expect(world.rivalEases).toBe(0);
      // Everybody else home first, and then you.
      world.step(STEP, { ...NONE, confirm: true });
      const { race } = world;
      const route = race.route!;
      for (let t = 0; t < 60 && race.state === 'countdown'; t += STEP) world.step(STEP, NONE);
      for (const car of race.field) car.dist = route.length * route.laps + 1e5;
      race.lap = route.laps - 1;
      race.checkpoint = route.checkpoints.length - 1;
      for (let t = 0; t < 30 && race.state !== 'idle'; t += STEP) {
        if (race.state === 'racing') {
          world.x = race.target!.x;
          world.z = race.target!.z;
        }
        world.step(STEP, NONE);
      }
      expect(world.losses).toEqual({ rank: 10, count: i + 1 });
      world.x = world.rivalRoute!.start.x;
      world.z = world.rivalRoute!.start.z;
      world.step(STEP, NONE);
    }
    expect(world.rivalEases).toBe(EASE_AFTER);
    const back = new CityWorld(undefined, { traffic: false, police: false });
    expect(back.losses).toEqual(world.losses);
    expect(paceOfTheField(world)).toBeLessThan(fresh);
  });

  it('reads a save from before it, or with nonsense in it, as no losses', () => {
    expect(decodeProgress('{"beaten":2}').losses).toBeNull();
    expect(decodeProgress('{"beaten":2,"losses":["x",1]}').losses).toBeNull();
  });
});
