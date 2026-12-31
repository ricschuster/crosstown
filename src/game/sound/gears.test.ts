import { describe, expect, it } from 'vitest';
import { CARS, STARTER_CAR } from '../cars';
import { GEAR_TOPS, Gearbox, rpmOf, voiceOf } from './gears';

const STEP = 1 / 60;

/** Drive a speed trace through a gearbox and say what it did. */
function drive(paces: number[], throttle = 1) {
  const box = new Gearbox();
  const shifts: number[] = [];
  const revs: number[] = [];
  for (const pace of paces) {
    box.step(STEP, { pace, throttle, spinning: false });
    if (box.shifted) shifts.push(box.shifted);
    revs.push(box.revs);
  }
  return { box, shifts, revs };
}
const ramp = (from: number, to: number, seconds: number) =>
  Array.from({ length: seconds * 60 }, (_, i) => from + ((to - from) * i) / (seconds * 60 - 1));

describe('the gearbox behind the engine note', () => {
  it('goes up through every gear once on a pull to the top, and the revs fall at each', () => {
    const { shifts, revs, box } = drive(ramp(0, 1, 13));
    expect(shifts).toEqual(GEAR_TOPS.slice(1).map(() => 1));
    expect(box.gear).toBe(GEAR_TOPS.length - 1);
    const drops = revs.filter((r, i) => i > 6 && r < revs[i - 6] - 0.04).length;
    expect(drops).toBeGreaterThan(GEAR_TOPS.length - 1);
  });

  it('does not hunt between two gears at any steady speed', () => {
    for (let pace = 0; pace <= 1.13; pace += 0.01) {
      const { shifts } = drive([...ramp(0, pace, 6), ...Array<number>(300).fill(pace)]);
      expect(shifts.every((s) => s === 1), `at ${pace}`).toBe(true);
    }
  });

  it('comes back down to first and to idle when the car stops', () => {
    const { box } = drive([...ramp(0, 1, 10), ...ramp(1, 0, 4), ...Array<number>(60).fill(0)], 0);
    expect(box.gear).toBe(0);
    expect(box.revs).toBeLessThan(0.02);
  });

  it('revs a car that is standing still with its wheels spinning', () => {
    const box = new Gearbox();
    for (let i = 0; i < 60; i++) box.step(STEP, { pace: 0, throttle: 1, spinning: true });
    expect(box.revs).toBeGreaterThan(0.85);
    expect(box.gear).toBe(0);
  });

  it('gives an electric car one gear', () => {
    const box = new Gearbox();
    for (const pace of ramp(0, 1, 5)) box.step(STEP, { pace, throttle: 1, spinning: false }, true);
    expect(box.gear).toBe(0);
    expect(box.revs).toBeGreaterThan(0.8);
  });

  it('has an engine for every car, and revs stay between idle and the redline', () => {
    for (const car of CARS) {
      const voice = voiceOf(car);
      expect(rpmOf(voice, 0)).toBe(voice.idle);
      expect(rpmOf(voice, 1)).toBe(voice.redline);
      expect(voice.redline).toBeGreaterThan(voice.idle);
    }
    expect(new Set(CARS.map((c) => voiceOf(c).cylinders)).size).toBeGreaterThan(3);
    expect(voiceOf(STARTER_CAR).cylinders).toBe(6);
  });
});
