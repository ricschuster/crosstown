import { describe, expect, it } from 'vitest';
import { CALM, Score, wanted, type Situation } from './score';

const ROAM: Situation = { driving: true, racing: false, hunting: false, police: 'clear' };

describe('which piece plays', () => {
  it('answers one question at a time', () => {
    expect(wanted(ROAM)).toBe('cruise');
    expect(wanted({ ...ROAM, racing: true })).toBe('race');
    expect(wanted({ ...ROAM, police: 'pursuit' })).toBe('pursuit');
    expect(wanted({ ...ROAM, police: 'cooldown' })).toBe('pursuit');
    expect(wanted({ ...ROAM, hunting: true })).toBe('pursuit');
    // The race is still the race with a cop in it.
    expect(wanted({ ...ROAM, racing: true, police: 'pursuit' })).toBe('race');
    // And nothing behind the title gets a say.
    expect(wanted({ driving: false, racing: true, hunting: true, police: 'pursuit' })).toBe('cruise');
  });

  it('goes up at once and comes down only when it has stayed quiet', () => {
    const score = new Score();
    score.step(0.1, { ...ROAM, police: 'pursuit' });
    expect(score.track).toBe('pursuit');
    score.step(CALM / 2, ROAM);
    expect(score.track).toBe('pursuit');
    // Found again round the corner: the wait starts over.
    score.step(0.1, { ...ROAM, police: 'pursuit' });
    score.step(CALM * 0.8, ROAM);
    expect(score.track).toBe('pursuit');
    score.step(CALM * 0.3, ROAM);
    expect(score.track).toBe('cruise');
  });

  it('is muffled only while they are searching, and drops everything at the title', () => {
    const score = new Score();
    score.step(0.1, { ...ROAM, police: 'cooldown' });
    expect(score.muffled).toBe(true);
    score.step(0.1, { ...ROAM, police: 'pursuit' });
    expect(score.muffled).toBe(false);
    score.step(0.1, { ...ROAM, driving: false });
    expect(score.track).toBe('cruise');
  });
});
