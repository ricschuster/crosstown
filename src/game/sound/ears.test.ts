import { describe, expect, it } from 'vitest';
import { CityWorld, type InputState } from '../cityworld';
import { UNITS_PER_METRE } from '../constants';
import { Ears, bearing, falloff, impactShot } from './ears';

const STILL: InputState = { left: false, right: false, up: false, down: false, confirm: false, nitro: false };
const DT = 1 / 60;
// Built here and not in a test: the first city of a run takes seconds.
new CityWorld(undefined, { traffic: false, police: false });
const world = () => new CityWorld(undefined, { traffic: false, police: false });
const names = (h: { shots: { name: string }[] }) => h.shots.map((s) => s.name);

describe('where a sound comes from', () => {
  it('puts the driver\'s right hand on the right', () => {
    // Facing +z the right hand points at -x (`CityWorld.step`).
    const far = UNITS_PER_METRE * 40;
    expect(bearing(0, -far, 0).pan).toBeCloseTo(1);
    expect(bearing(0, far, 0).pan).toBeCloseTo(-1);
    expect(bearing(Math.PI / 2, 0, far).pan).toBeCloseTo(1);
    expect(bearing(0, 0, far)).toMatchObject({ behind: 0 });
    expect(bearing(0, 0, -far).behind).toBeCloseTo(1);
  });

  it('fades with distance and stops at its reach', () => {
    expect(falloff(0, 100)).toBe(1);
    expect(falloff(20, 100)).toBeGreaterThan(falloff(60, 100));
    expect(falloff(100, 100)).toBe(0);
  });
});

describe('what the driver hears', () => {
  it('says nothing about how the world was found', () => {
    const w = world();
    w.damage = 0.5;
    w.shredded = 3;
    expect(names(new Ears().read(w, STILL, DT, true))).toEqual([]);
  });

  it('hears a hit once, as hard as it was', () => {
    const w = world();
    const ears = new Ears();
    ears.read(w, STILL, DT, true);
    w.damage += 0.02;
    w.crashFlash = 1;
    expect(names(ears.read(w, STILL, DT, true))).toEqual(['bump']);
    // Still leaning on it: the sim raises the flash on every step of contact.
    w.crashFlash = 0.9;
    ears.read(w, STILL, DT, true);
    w.crashFlash = 1;
    expect(names(ears.read(w, STILL, DT, true))).toEqual([]);
    w.damage += 0.3;
    w.crashFlash = 1;
    expect(names(ears.read(w, STILL, DT, true))).toEqual(['wreck']);
    expect(impactShot(1).level).toBeGreaterThan(impactShot(0.1).level);
  });

  it('is silent at the title, whatever happens behind it', () => {
    const w = world();
    const ears = new Ears();
    ears.read(w, STILL, DT, false);
    w.damage += 0.4;
    const heard = ears.read(w, STILL, DT, false);
    expect(heard.driving).toBe(false);
    expect(heard.shots).toEqual([]);
    expect(heard.sources).toEqual([]);
  });

  it('squeals for a corner that is held and not for a tap', () => {
    const at = (seconds: number) => {
      const w = world();
      const ears = new Ears();
      w.speed = w.maxSpeed * 0.6;
      let most = 0;
      for (let i = 0; i < seconds * 60; i++) {
        // Turned by hand, so no wall gets a say in it.
        w.heading += (14400 * w.car.grip) / w.speed / 60;
        most = Math.max(most, ears.read(w, STILL, DT, true).squeal);
      }
      expect(w.onRoad).not.toBeNull();
      return most;
    };
    expect(at(0.2)).toBe(0);
    expect(at(1.5)).toBeGreaterThan(0.3);
  });

  it('revs and squeals through a burnout, on the sim\'s own input', () => {
    const w = world();
    const ears = new Ears();
    const both = { ...STILL, up: true, down: true };
    let heard = ears.read(w, both, DT, true);
    for (let i = 0; i < 30; i++) {
      w.step(DT, both);
      heard = ears.read(w, both, DT, true);
    }
    expect(heard.spinning).toBe(true);
    expect(heard.throttle).toBe(1);
    expect(heard.squeal).toBeGreaterThan(0.8);
  });

  it('hears a cop only when it is after you, and higher as it closes', () => {
    const w = new CityWorld();
    const ears = new Ears();
    const cop = { x: w.x, z: w.z - UNITS_PER_METRE * 100, y: w.y, heading: 0, speed: 6000, role: 'patrol', kind: 'cruiser' };
    w.traffic.cars.length = 0;
    w.police.cops.length = 0;
    w.police.cops.push(cop as never);
    expect(ears.read(w, STILL, DT, true).sources).toEqual([]);
    cop.role = 'chase';
    const siren = ears.read(w, STILL, DT, true).sources[0];
    expect(siren.kind).toBe('siren');
    expect(siren.distance).toBeCloseTo(100);
    expect(siren.doppler).toBeGreaterThan(1.05);
    cop.heading = Math.PI;
    expect(ears.read(w, STILL, DT, true).sources[0].doppler).toBeLessThan(0.95);
  });

  it('hears the race and the chase, for the music', () => {
    const w = world();
    const ears = new Ears();
    expect(ears.read(w, STILL, DT, true).track).toBe('cruise');
    w.police.state = 'cooldown';
    expect(ears.read(w, STILL, DT, true)).toMatchObject({ track: 'pursuit', muffled: true });
    w.race.state = 'countdown';
    expect(ears.read(w, STILL, DT, true)).toMatchObject({ track: 'race', muffled: false });
  });
});
