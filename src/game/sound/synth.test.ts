import { describe, expect, it } from 'vitest';
import {
  SHOT_NAMES,
  engineLoop,
  gritLoop,
  noiseLoop,
  peakOf,
  shot,
  sirenLoop,
  squealLoop,
  tunnelTail,
  whineLoop,
} from './synth';

const RATE = 44100;
const LOOPS = {
  four: () => engineLoop(RATE, 4, true),
  six: () => engineLoop(RATE, 6, true),
  eight: () => engineLoop(RATE, 8, false),
  ten: () => engineLoop(RATE, 10, true),
  whine: () => whineLoop(RATE),
  noise: () => noiseLoop(RATE),
  squeal: () => squealLoop(RATE),
  grit: () => gritLoop(RATE),
  wail: () => sirenLoop(RATE, false),
  yelp: () => sirenLoop(RATE, true),
};

describe('loops', () => {
  for (const [name, make] of Object.entries(LOOPS)) {
    it(`${name} is finite, inside the rails, centred, and meets itself`, () => {
      const x = make();
      expect(x.every(Number.isFinite)).toBe(true);
      expect(peakOf(x)).toBeLessThanOrEqual(0.96);
      expect(peakOf(x)).toBeGreaterThan(0.1);
      expect(Math.abs(x.reduce((a, b) => a + b, 0) / x.length)).toBeLessThan(1e-4);
      // The join is no bigger a step than the loop takes anywhere else, in
      // level or in slope: a click is one or the other.
      const at = (i: number) => x[((i % x.length) + x.length) % x.length];
      const step = (i: number) => Math.abs(at(i) - at(i - 1));
      const bend = (i: number) => Math.abs(at(i + 1) - 2 * at(i) + at(i - 1));
      let mostStep = 0;
      let mostBend = 0;
      for (let i = 10; i < x.length - 10; i++) {
        mostStep = Math.max(mostStep, step(i));
        mostBend = Math.max(mostBend, bend(i));
      }
      for (let i = -2; i <= 2; i++) {
        expect(step(i)).toBeLessThanOrEqual(mostStep);
        expect(bend(i)).toBeLessThanOrEqual(mostBend);
      }
    });
  }
});

describe('one-shots', () => {
  for (const name of SHOT_NAMES) {
    it(`${name} is finite, does not clip, and starts and ends at nothing`, () => {
      const x = shot(RATE, name);
      expect(x.every(Number.isFinite)).toBe(true);
      expect(peakOf(x)).toBeLessThanOrEqual(0.96);
      expect(peakOf(x)).toBeGreaterThan(0.25);
      expect(Math.abs(x[0])).toBeLessThan(1e-3);
      expect(Math.abs(x[x.length - 1])).toBeLessThan(1e-3);
    });
  }

  it('is the same sound every time', () => {
    expect(shot(RATE, 'crash')).toEqual(shot(RATE, 'crash'));
  });
});

describe('the tunnel', () => {
  it('dies away', () => {
    const x = tunnelTail(RATE, 0);
    expect(x.every(Number.isFinite)).toBe(true);
    expect(peakOf(x.slice(-RATE / 10))).toBeLessThan(peakOf(x) * 0.02);
  });
});
