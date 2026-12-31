import { describe, expect, it } from 'vitest';
import { CityWorld } from './cityworld';
import { Weather, WET_GRIP_LOSS } from './weather';

const run = (weather: Weather, seconds: number, each: (t: number) => void = () => {}) => {
  for (let t = 0; t < seconds; t += 0.25) {
    weather.step(0.25);
    each(t);
  }
};

describe('the weather', () => {
  it('is dry most of the time, and does rain', () => {
    let wet = 0;
    let total = 0;
    let most = 0;
    const weather = new Weather(true);
    run(weather, 4 * 3600, () => {
      total++;
      if (weather.wet > 0.05) wet++;
      most = Math.max(most, weather.wet);
    });
    expect(most).toBe(1);
    expect(wet / total).toBeGreaterThan(0.1);
    expect(wet / total).toBeLessThan(0.45);
  });

  it('gives a new game some minutes of dry road first', () => {
    const weather = new Weather(true);
    run(weather, 400);
    expect(weather.cloud).toBe(0);
  });

  it('is the same every time', () => {
    const [a, b] = [new Weather(true), new Weather(true)];
    run(a, 1000);
    run(b, 1000);
    expect([a.cloud, a.rain, a.wet]).toEqual([b.cloud, b.rain, b.wet]);
  });

  it('clouds over before it rains, and the road outlasts the shower', () => {
    const weather = new Weather(true);
    let cloudAt = 0;
    let rainAt = 0;
    let stopAt = 0;
    let dryAt = 0;
    run(weather, 1800, (t) => {
      if (!cloudAt && weather.cloud > 0) cloudAt = t;
      if (!rainAt && weather.rain > 0) rainAt = t;
      if (rainAt && !stopAt && weather.rain === 0) stopAt = t;
      if (stopAt && !dryAt && weather.wet === 0) dryAt = t;
    });
    expect(rainAt - cloudAt).toBeGreaterThan(20);
    expect(dryAt - stopAt).toBeGreaterThan(60);
  });

  it('never changes in a jump', () => {
    const weather = new Weather(true);
    let last = 0;
    run(weather, 3600, () => {
      expect(Math.abs(weather.wet - last)).toBeLessThan(0.02);
      last = weather.wet;
    });
  });

  it('holds where a tool puts it, and lets go', () => {
    const weather = new Weather(true);
    weather.force(1);
    run(weather, 60);
    expect(weather.wet).toBe(1);
    expect(weather.grip(false)).toBeCloseTo(1 - WET_GRIP_LOSS);
    expect(weather.grip(true)).toBe(1);
    weather.force(null);
    run(weather, 300);
    expect(weather.wet).toBe(0);
  });

  it('is off unless it is asked for', () => {
    const weather = new Weather(false);
    run(weather, 3600);
    expect(weather.cloud).toBe(0);
  });

  it('turns the car a little less at speed, and no less in the dry', () => {
    const turned = (wet: number) => {
      const world = new CityWorld(undefined, { traffic: false, police: false });
      const from = world.heading;
      world.speed = world.maxSpeed * 0.5;
      world.weather.force(wet);
      world.step(1 / 60, { up: true, down: false, left: true, right: false, nitro: false, confirm: false });
      return Math.abs(world.heading - from);
    };
    expect(turned(1) / turned(0)).toBeGreaterThan(0.85);
    expect(turned(1) / turned(0)).toBeLessThan(1);
  }, 60_000);
});
