import { afterEach, describe, expect, it } from 'vitest';
import { PadReader, stick, trigger, type PadLike } from './gamepad';
import { controlName, controlRows, using } from './controls';
import { Lessons } from './lessons';
import { kestrelBay } from './city/index';
import { CityWorld, type InputState } from './cityworld';

/** A pad with these buttons down (a number is how far) and the left stick here. */
function pad(down: Record<number, number> = {}, x = 0, y = 0, more: Partial<PadLike> = {}): PadLike {
  const buttons = Array.from({ length: 17 }, (_, i) => ({ value: down[i] ?? 0, pressed: (down[i] ?? 0) > 0 }));
  return { id: 'pad', index: 0, connected: true, mapping: 'standard', axes: [x, y, 0, 0], buttons, ...more };
}

afterEach(() => {
  using.device = 'keys';
  using.padId = '';
});

// Outside the tests: generating the bay can outlast a test's own clock.
const city = kestrelBay();

describe('a gamepad', () => {
  it('ignores a stick that rests off centre, and still reaches full lock', () => {
    expect(stick(0.12)).toBe(0);
    expect(stick(-0.12)).toBe(0);
    expect(stick(NaN)).toBe(0);
    expect(stick(1)).toBe(1);
    expect(stick(-1)).toBe(-1);
    expect(stick(0.5)).toBeGreaterThan(0);
    expect(stick(0.5)).toBeLessThan(0.5);
    expect(trigger(0.03)).toBe(0);
    expect(trigger(1)).toBe(1);
  });

  it('answers under the names the keys and the thumbs use', () => {
    const r = new PadReader();
    r.read([pad({ 7: 0.5, 0: 1, 3: 1 }, -1)], 0);
    expect(r.pressed('up')).toBe(true);
    expect(r.pressed('down')).toBe(false);
    expect(r.pressed('left')).toBe(true);
    expect(r.pressed('nitro')).toBe(true);
    expect(r.pressed('map')).toBe(true);
    expect(r.pressed('confirm')).toBe(false);
    expect(r.throttle).toBeGreaterThan(0.3);
    expect(r.throttle).toBeLessThan(0.7);
    r.read([pad({ 1: 1, 2: 1, 5: 1, 6: 1, 15: 1 }, 1)], 1);
    for (const id of ['look', 'confirm', 'nitro', 'down', 'right', 'quick:in'] as const) expect(r.pressed(id)).toBe(true);
    expect(r.pressed('up')).toBe(false);
  });

  it('is one press per press in a menu, and repeats only a direction', () => {
    const r = new PadReader();
    const at = (t: number, p: PadLike) => {
      r.read([p], t);
      return r.action;
    };
    expect(at(0, pad({ 0: 1 }))).toBe('select');
    expect(at(1, pad({ 0: 1 }))).toBeNull();
    expect(at(2, pad())).toBeNull();
    expect(at(3, pad({ 1: 1 }))).toBe('back');
    expect(at(4, pad({ 13: 1 }))).toBe('down');
    expect(at(4.1, pad({ 13: 1 }))).toBeNull();
    expect(at(4.5, pad({ 13: 1 }))).toBe('down');
    expect(at(5, pad({}, 0, -1))).toBe('up');
    r.read([pad({ 9: 1 })], 6);
    expect(r.pause).toBe(true);
    r.read([pad({ 9: 1 })], 7);
    expect(r.pause).toBe(false);
  });

  it('forgets what was held when the screen changed, until it is let go', () => {
    const r = new PadReader();
    r.read([pad({ 0: 1, 7: 1, 13: 1 })], 0);
    r.forget();
    r.read([pad({ 0: 1, 7: 1, 13: 1 })], 5);
    expect(r.pressed('nitro')).toBe(false);
    expect(r.pressed('up')).toBe(true); // a foot already down means it
    expect(r.action).toBeNull();
    r.read([pad()], 6);
    r.read([pad({ 0: 1 })], 7);
    expect(r.pressed('nitro')).toBe(true);
  });

  it('says once that the pad in use has gone, and lets go of everything', () => {
    const r = new PadReader();
    r.read([], 0);
    expect(r.lost).toBe(false);
    r.read([pad({ 7: 1, 0: 1 }, 1)], 1);
    r.read([null], 2);
    expect(r.lost).toBe(true);
    expect([r.steer, r.throttle, r.pressed('nitro'), r.pressed('up')]).toEqual([0, 0, false, false]);
    r.read([null], 3);
    expect(r.lost).toBe(false);
    r.read([pad({ 0: 1 })], 4);
    expect(r.touched).toBe(true);
  });

  it('plays on the pad last touched, and not on a stuck or unknown one', () => {
    const r = new PadReader();
    const stuck = pad({}, -1, 0, { index: 0 });
    const odd = pad({ 0: 1 }, 1, 0, { index: 1, mapping: '' });
    r.read([stuck, odd], 0);
    r.read([stuck, odd], 1);
    expect(r.touched).toBe(false);
    expect(r.steer).toBe(0);
    r.read([stuck, odd, pad({ 0: 1 }, 1, 0, { index: 2 })], 2);
    expect(r.index).toBe(2);
    expect(r.steer).toBe(1);
  });

  it('is what the words are about once it has been used', () => {
    const lessons = new Lessons();
    lessons.current = 'nitro';
    expect(lessons.text()).toContain('SHIFT');
    using.device = 'pad';
    expect(lessons.text()).toContain('Hold A ');
    expect(controlRows().map(([key]) => key)).toContain('LEFT STICK');
    using.padId = 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)';
    expect(controlName('confirm')).toBe('SQUARE');
    using.device = 'keys';
    expect(controlName('confirm')).toBe('ENTER');
  });
});

describe('how far, in the sim', () => {
  const NONE: InputState = { left: false, right: false, up: false, down: false, confirm: false, nitro: false };
  const drive = (input: Partial<InputState>, seconds: number, speed = 0) => {
    const w = new CityWorld(city, { traffic: false, police: false });
    w.speed = speed * w.maxSpeed;
    for (let i = 0; i < seconds * 60; i++) w.step(1 / 60, { ...NONE, ...input });
    return w;
  };

  it('is the same car as the keys when it is all the way', () => {
    const keys = drive({ up: true, left: true }, 2);
    const full = drive({ up: true, left: true, throttle: 1, steer: -1 }, 2);
    expect([full.x, full.z, full.speed, full.heading]).toEqual([keys.x, keys.z, keys.speed, keys.heading]);
  });

  it('steers less, goes slower and brakes softer when it is part of the way', () => {
    const turn = (steer: number) => {
      const w = drive({}, 0, 0.3);
      const from = w.heading;
      for (let i = 0; i < 20; i++) w.step(1 / 60, { ...NONE, left: true, steer });
      return Math.abs(w.heading - from);
    };
    expect(turn(-0.4) / turn(-1)).toBeCloseTo(0.4, 1);
    const speeds = [0.1, 0.5, 1].map((throttle) => drive({ up: true, throttle }, 1.5).speed);
    expect(speeds[0]).toBeGreaterThan(0);
    expect(speeds[1]).toBeGreaterThan(speeds[0]);
    expect(speeds[2]).toBeGreaterThan(speeds[1]);
    const coasting = drive({}, 0.5, 0.5).speed;
    const light = drive({ down: true, brake: 0.2 }, 0.5, 0.5).speed;
    expect(light).toBeLessThan(coasting);
    expect(drive({ down: true }, 0.5, 0.5).speed).toBeLessThan(light);
  });
});
