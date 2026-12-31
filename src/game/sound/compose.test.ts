import { describe, expect, it } from 'vitest';
import { compose, secondsOf } from './compose';
import { TRACKS } from './score';
import { peakOf } from './synth';

// A quarter of the rate it ships at: the same notes, and a test that is quick.
const RATE = 8000;

describe('the music', () => {
  for (const track of TRACKS) {
    it(`${track} is finite, does not clip, and has no hole or click at the join`, { timeout: 30000 }, () => {
      const { left, right } = compose(track, RATE);
      expect(left.length).toBe(Math.round(secondsOf(track) * RATE));
      expect(secondsOf(track)).toBeGreaterThan(30);
      for (const x of [left, right]) {
        expect(x.every(Number.isFinite)).toBe(true);
        expect(peakOf(x)).toBeLessThan(0.95);
        let most = 0;
        for (let i = 1; i < x.length; i++) most = Math.max(most, Math.abs(x[i] - x[i - 1]));
        expect(Math.abs(x[0] - x[x.length - 1])).toBeLessThan(most);
        // Never a second with nothing in it, the first and last included.
        for (let s = 0; s + RATE <= x.length; s += RATE) expect(peakOf(x.subarray(s, s + RATE))).toBeGreaterThan(0.05);
      }
    });
  }
});
