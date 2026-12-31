import { describe, it, expect } from 'vitest';
import { kestrelBay } from './city/index';
import { CityWorld } from './cityworld';
import { distanceToRoad } from './city/grid';
import { breakablesFor, shortcuts } from './city/breakables';
import { Rng } from './city/rng';
import type { Cop } from './citypolice';
import {
  STEP,
  GATE_COUNT,
  GATE_DETOUR,
  BREAKER_SPACING,
  BREAKER_MIN_SPEED,
  BREAKER_SPEED_KEPT,
  BREAKER_BLAST,
  UNITS_PER_METRE,
} from './constants';

const city = kestrelBay();
const NONE = { left: false, right: false, up: false, down: false, confirm: false, nitro: false };
const M = UNITS_PER_METRE;
/** The ones that came from `breakablesFor` and are data now (#469), rather than from the prop editor. */
const generated = city.breakables.filter((b) => !b.placed);

describe('what there is to break', () => {
  it('puts stacks on the industrial kerbs', () => {
    const stacks = city.breakables.filter((b) => b.kind === 'stack');
    expect(stacks.length).toBeGreaterThan(0);
  });

  // A gate guards a shortcut (#361): it stands at the mouth of a way across
  // open ground between two roads that the network goes at least
  // GATE_DETOUR times as far round to join.
  // Asked of the roll rather than of the gates in the city: those stay put
  // (#469), and a new road shifts where along a kerb a shortcut is measured.
  it('puts every gate it rolls at the mouth of a shortcut', () => {
    const gates = breakablesFor(new Rng(1), city).filter((b) => b.kind === 'gate');
    expect(gates.length).toBeGreaterThan(10);
    expect(gates.length).toBeLessThanOrEqual(GATE_COUNT);
    const links = shortcuts(city);
    for (const gate of gates) {
      const link = links.find((l) => {
        const step = l.road.width / 2 + 4 * M;
        return Math.hypot(l.from.x + l.way.x * step - gate.at.x, l.from.z + l.way.z * step - gate.at.z) < 1;
      });
      expect(link, `gate ${gate.id} guards nothing`).toBeDefined();
      expect(link!.detour).toBeGreaterThanOrEqual(GATE_DETOUR);
    }
  });

  it('keeps them apart, so a corner is not four of them', () => {
    for (let i = 0; i < generated.length; i++) {
      for (let j = i + 1; j < generated.length; j++) {
        const gap = Math.hypot(
          generated[i].at.x - generated[j].at.x,
          generated[i].at.z - generated[j].at.z,
        );
        expect(gap).toBeGreaterThanOrEqual(BREAKER_SPACING - 1);
      }
    }
  });

  it('gives every one a stable id', () => {
    expect(new Set(city.breakables.map((b) => b.id)).size).toBe(city.breakables.length);
  });

  // Near enough a road to be driven into, and not so near it is in the road.
  it('stands them within reach of a road rather than out in a field', () => {
    // Every road, not the spatial index: a thing standing just outside a
    // road's cells is exactly the case being checked, and the index would
    // report nothing rather than a distance.
    for (const thing of generated) {
      const near = city.roads.reduce(
        (best, road) => Math.min(best, distanceToRoad(city, road, thing.at.x, thing.at.z)),
        Infinity,
      );
      expect(near).toBeLessThan(30 * M);
    }
  });
});

describe('breaking one', () => {
  const still = () => new CityWorld(undefined, { traffic: false, police: false });

  /** Put the car on top of the first thing that breaks. */
  function atOne(world: CityWorld) {
    const thing = world.city.breakables[0];
    world.x = thing.at.x;
    world.z = thing.at.z;
    world.y = thing.y;
    return thing;
  }

  /** A unit close enough to see it happen, so the provocation lands (#177). */
  function watching(world: CityWorld): Cop {
    const cop: Cop = {
      road: world.city.roads[0],
      t: 0,
      forward: true,
      speed: 0,
      damage: 0,
      x: world.x + 20 * M,
      z: world.z,
      y: world.y,
      heading: 0,
      kind: 'cruiser',
      role: 'patrol',
      offRoad: 0,
    };
    world.police.cops.push(cop);
    return cop;
  }

  it('comes down when you drive through it', () => {
    const world = still();
    const thing = atOne(world);
    world.speed = world.maxSpeed * 0.5;
    world.step(STEP, NONE);

    expect(world.broken.has(thing.id)).toBe(true);
    expect(world.rep.recent.some((a) => a.reason === 'breaker')).toBe(true);
  });

  // It gives, which is the whole difference between this and a wall. Something
  // you have to slow down for is not worth aiming at while being chased.
  it('barely slows you down', () => {
    const world = still();
    atOne(world);
    world.speed = world.maxSpeed * 0.5;
    const before = world.speed;
    world.step(STEP, NONE);
    expect(world.speed).toBeGreaterThan(before * BREAKER_SPEED_KEPT * 0.95);
  });

  // "Barely slows you down" measured over one step, and the next half second
  // is where it went wrong: the debris came down in front of the car and held
  // it there for the whole time it lay in the road.
  it('lets you out the far side, not pinned behind its own debris', () => {
    const world = still();
    const thing = world.city.breakables.find((b) => b.kind === 'gate' && b.placed) ?? world.city.breakables[0];
    // Head-on, from twenty metres out along the way the gate faces.
    world.heading = thing.angle;
    world.x = thing.at.x - Math.sin(thing.angle) * 20 * M;
    world.z = thing.at.z - Math.cos(thing.angle) * 20 * M;
    world.y = thing.y;
    world.speed = world.maxSpeed * 0.5;
    const drive = { ...NONE, up: true };
    for (let i = 0; i < 90; i++) world.step(STEP, drive);
    expect(world.broken.has(thing.id)).toBe(true);
    const past = (world.x - thing.at.x) * Math.sin(thing.angle) + (world.z - thing.at.z) * Math.cos(thing.angle);
    expect(past / M).toBeGreaterThan(20);
    expect(world.speed).toBeGreaterThan(world.maxSpeed * 0.4);

    // Once through, it is wreckage like any other: turn round into it and it
    // is solid.
    const debris = world.wrecks.find((w) => w.debris === false || w.entered)!;
    world.heading = thing.angle + Math.PI;
    world.x = debris.x + Math.sin(thing.angle) * 8 * M;
    world.z = debris.z + Math.cos(thing.angle) * 8 * M;
    world.speed = world.maxSpeed * 0.3;
    for (let i = 0; i < 30; i++) world.step(STEP, drive);
    expect(Math.hypot(world.x - debris.x, world.z - debris.z) / M).toBeGreaterThan(3);
  });

  it('stays down once it is down', () => {
    const world = still();
    const thing = atOne(world);
    world.speed = world.maxSpeed * 0.5;
    world.step(STEP, NONE);
    const paid = world.rep.total;
    for (let i = 0; i < 30; i++) world.step(STEP, NONE);
    expect(world.rep.total).toBe(paid);
    expect(world.broken.has(thing.id)).toBe(true);
  });

  it('is not knocked over by a car crawling past it', () => {
    const world = still();
    const thing = atOne(world);
    world.speed = world.maxSpeed * BREAKER_MIN_SPEED * 0.5;
    for (let i = 0; i < 30; i++) world.step(STEP, NONE);
    expect(world.broken.has(thing.id)).toBe(false);
  });

  // The point of the whole thing: the city doing something to the police,
  // rather than the police doing something to you.
  it('lands on whoever was close behind', () => {
    const world = still();
    const thing = atOne(world);
    const cop: Cop = {
      road: world.onRoad!,
      t: 0.5,
      forward: true,
      speed: 0,
      damage: 0,
      x: thing.at.x + BREAKER_BLAST * 0.2,
      z: thing.at.z,
      y: thing.y,
      heading: 0,
      kind: 'cruiser',
      role: 'chase',
      offRoad: 0,
    };
    world.police.cops.push(cop);
    world.speed = world.maxSpeed * 0.5;
    world.step(STEP, NONE);

    expect(world.police.cops).not.toContain(cop);
    expect(world.takedowns).toBe(1);
  });

  // Scaled by how close they were, so it is neither useless nor a button that
  // deletes a pursuit.
  it('hurts the one at the edge of it without finishing them', () => {
    const world = still();
    const thing = atOne(world);
    const cop: Cop = {
      road: world.onRoad!,
      t: 0.5,
      forward: true,
      speed: 0,
      damage: 0,
      x: thing.at.x + BREAKER_BLAST * 0.8,
      z: thing.at.z,
      y: thing.y,
      heading: 0,
      kind: 'cruiser',
      role: 'chase',
      offRoad: 0,
    };
    world.police.cops.push(cop);
    world.speed = world.maxSpeed * 0.5;
    world.step(STEP, NONE);

    expect(world.police.cops).toContain(cop);
    expect(cop.damage).toBeGreaterThan(0);
    expect(cop.damage).toBeLessThan(1);
  });

  it('leaves the one on the next street alone', () => {
    const world = still();
    const thing = atOne(world);
    const cop: Cop = {
      road: world.onRoad!,
      t: 0.5,
      forward: true,
      speed: 0,
      damage: 0,
      x: thing.at.x + BREAKER_BLAST * 4,
      z: thing.at.z,
      y: thing.y,
      heading: 0,
      kind: 'cruiser',
      role: 'chase',
      offRoad: 0,
    };
    world.police.cops.push(cop);
    world.speed = world.maxSpeed * 0.5;
    world.step(STEP, NONE);

    expect(world.police.cops).toContain(cop);
    expect(cop.damage).toBe(0);
  });

  // Using the city against them is not free - while they are looking. Since
  // #177 a provocation nobody saw is free, which is the whole point of the
  // trigger: bringing a gate down on an empty street is not a crime scene.
  it('makes them angrier while a pursuit is running', () => {
    const world = still();
    world.police.heat = 0.3;
    atOne(world);
    watching(world);
    world.speed = world.maxSpeed * 0.5;
    world.step(STEP, NONE);
    expect(world.police.heat).toBeGreaterThan(0.3);
    expect(world.police.state).toBe('pursuit');
  });

  it('is free when there is nobody there to see it', () => {
    const world = still();
    world.police.heat = 0;
    atOne(world);
    world.speed = world.maxSpeed * 0.5;
    world.step(STEP, NONE);

    expect(world.broken.size).toBe(1); // it still came down
    expect(world.police.heat).toBe(0);
    expect(world.police.state).toBe('clear');
  });

  it('leaves the wreckage in the road', () => {
    const world = still();
    atOne(world);
    world.speed = world.maxSpeed * 0.5;
    world.step(STEP, NONE);
    expect(world.wrecks.length).toBeGreaterThan(0);
    expect(world.wrecks[0].police).toBe(false);
  });
});
