import type { Rival } from './rivals';

/**
 * How hard the events fight back, and the one place it is decided.
 *
 * Normal is the game as it is tuned in `constants.ts`: every factor in it is
 * one, so the probes and the playtests, which run on Normal, measure the
 * tuning itself. The other two scale it and add nothing of their own.
 *
 * Only events. What the city does while you drive about in it - traffic,
 * damage, a pursuit you started yourself - is the same for everybody, and so
 * is what an event pays: a setting that also moved the Rep would make the
 * ladder's prices mean something different in each.
 */
export type Difficulty = 'relaxed' | 'normal' | 'hard';

export const DIFFICULTIES: readonly Difficulty[] = ['relaxed', 'normal', 'hard'];

/** What each is, in the menu's words. No numbers: nobody can feel a percentage. */
export const DIFFICULTY_WORDS: Record<Difficulty, { label: string; about: string }> = {
  relaxed: {
    label: 'Relaxed',
    about: 'Rivals leave you room for mistakes, and the police go easier in a race.',
  },
  normal: {
    label: 'Normal',
    about: 'Rivals race hard. One who keeps beating you will hold back a little.',
  },
  hard: {
    label: 'Hard',
    about: 'Rivals and police give you nothing. For people who know the roads.',
  },
};

/** What one event is run at. Fixed when it starts, so a change waits for the next. */
export interface Terms {
  /** The field's pace, on what `RIVAL_BASE_SPEED_FRAC` gives it. */
  field: number;
  /** A speed run's target average. */
  target: number;
  /** The pace of a rival running for it after the race. */
  runner: number;
  /** What each hit does to their car. */
  hits: number;
  /** Heat levels on top of the one the rival's race calls. */
  heat: number;
  /** The pace a chase holds behind you in a race, on `RACE_CHASE_PACE`. */
  chase: number;
}

const TERMS: Record<Difficulty, Terms> = {
  relaxed: { field: 0.88, target: 0.85, runner: 0.9, hits: 1.35, heat: -1, chase: 0.9 },
  normal: { field: 1, target: 1, runner: 1, hits: 1, heat: 0, chase: 1 },
  hard: { field: 1.06, target: 1.1, runner: 1.05, hits: 0.85, heat: 1, chase: 1.06 },
};

/** Normal's, for anything that starts an event without saying. */
export const NORMAL_TERMS: Readonly<Terms> = TERMS.normal;

/** How often one rival has seen you off without giving up the car. Saved. */
export interface Losses {
  rank: number;
  count: number;
}

/**
 * The safety net: a rival who has beaten you `EASE_AFTER` times holds back a
 * little on the next go, and a little more after each further one, to a cap,
 * and their race calls one heat level less: from the middle of the ladder up,
 * half the goes a slower driver loses are lost to the police.
 * Not on Hard, which is where somebody goes to be refused. The player is told
 * (`CityWorld.rivalEases`): help that is hidden is a game that is lying about
 * who won.
 */
export const EASE_AFTER = 4;
const EASE_STEP = 0.025;
const EASE_MOST = 0.1;

export function easeFor(difficulty: Difficulty, rival: Rival | null, losses: Losses | null): number {
  if (difficulty === 'hard' || !rival || losses?.rank !== rival.rank) return 0;
  return Math.min(EASE_MOST, EASE_STEP * Math.max(0, losses.count - EASE_AFTER + 1));
}

/** The terms of an event starting now. */
export function termsFor(difficulty: Difficulty, ease = 0): Terms {
  const terms = TERMS[difficulty];
  return {
    ...terms,
    field: terms.field * (1 - ease),
    target: terms.target * (1 - ease),
    runner: terms.runner * (1 - ease),
    heat: terms.heat - (ease > 0 ? 1 : 0),
  };
}
