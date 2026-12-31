import type { CarBody, CarProfile } from '../cars';

/**
 * Gears and revs, which the sim does not have and the ear insists on.
 *
 * The car in `cityworld.ts` is one smooth curve from rest to its top speed,
 * and an engine note that follows that is a siren. This invents a gearbox over
 * the same speed, for the sound alone: nothing in the game reads it back.
 */
export interface EngineVoice {
  /** 0 is an electric car: one gear, no idle, a whine instead of a firing order. */
  cylinders: number;
  /** Revs a minute at rest and at the limit. */
  idle: number;
  redline: number;
  /** 0..1, how much of the top end gets out: a saloon is muffled, a hypercar is not. */
  bright: number;
}

const V8: EngineVoice = { cylinders: 8, idle: 750, redline: 6600, bright: 0.55 };
const SIX: EngineVoice = { cylinders: 6, idle: 850, redline: 7400, bright: 0.5 };
const FOUR: EngineVoice = { cylinders: 4, idle: 900, redline: 7000, bright: 0.4 };
const EXOTIC: EngineVoice = { cylinders: 10, idle: 1000, redline: 8600, bright: 0.85 };

const BY_BODY: Partial<Record<CarBody, EngineVoice>> = {
  muscle: V8,
  pony: V8,
  speedster: { ...V8, bright: 0.75 },
  longnose: { ...V8, idle: 700, bright: 0.7 },
  brute: { ...V8, redline: 7200, bright: 0.7 },
  pickup: { ...V8, redline: 5600, bright: 0.3 },
  suv: { ...SIX, redline: 6000, bright: 0.3 },
  hatch: FOUR,
  frame: { ...FOUR, idle: 1100, redline: 9000, bright: 0.8 },
  hyper: EXOTIC,
  wedge: { ...EXOTIC, bright: 0.75 },
};

/** The two that run on batteries, or start out that way. */
const ELECTRIC: ReadonlySet<string> = new Set(['current']);

export function voiceOf(car: Pick<CarProfile, 'id' | 'body'>): EngineVoice {
  if (ELECTRIC.has(car.id)) return { cylinders: 0, idle: 0, redline: 9000, bright: 0.5 };
  return BY_BODY[car.body] ?? SIX;
}

/**
 * Where each gear runs out, as a share of the car's top speed. The last goes
 * past 1 so that nitrous, which does too, is still pulling rather than on the
 * limiter.
 */
export const GEAR_TOPS = [0.15, 0.28, 0.43, 0.61, 0.82, 1.16] as const;
const SHIFT_UP = 0.96;
/** Down once the gear below would sit under this, well short of where it shifts up again. */
const SHIFT_DOWN = 0.74;
export const SHIFT_TIME = 0.16;

export interface GearInput {
  /** Speed over the car's top speed, either way round. */
  pace: number;
  /** 0..1. */
  throttle: number;
  /** Wheels turning without the road: a burnout, or the air. */
  spinning: boolean;
}

export class Gearbox {
  gear = 0;
  /** 0 is idle and 1 is the redline. */
  revs = 0;
  /** 0..1, how hard it is pulling. Dips through a shift, which is most of what a shift is. */
  load = 0;
  /** Up, down or neither, on the frame it happened. */
  shifted: -1 | 0 | 1 = 0;
  private shifting = 0;

  step(dt: number, { pace, throttle, spinning }: GearInput, electric = false): void {
    this.shifted = 0;
    this.shifting = Math.max(0, this.shifting - dt);
    const speed = Math.max(0, pace);
    if (electric) {
      this.gear = 0;
    } else if (this.shifting === 0 && !spinning) {
      // One at a time, so a car stopped dead against a wall drops through its
      // gears rather than being found in first.
      if (this.gear < GEAR_TOPS.length - 1 && speed / GEAR_TOPS[this.gear] > SHIFT_UP) this.shift(1);
      else if (this.gear > 0 && speed / GEAR_TOPS[this.gear - 1] < SHIFT_DOWN) this.shift(-1);
    }

    const top = electric ? GEAR_TOPS[GEAR_TOPS.length - 1] : GEAR_TOPS[this.gear];
    let want = Math.min(1, speed / top);
    // The clutch slips off the line: a car pulling away is not at idle.
    if (!electric && this.gear === 0) want = Math.max(want, throttle * 0.38);
    if (spinning) want = Math.max(want, throttle * 0.92);
    // Revs climb slower than they fall through a shift, and neither is instant.
    const rate = want > this.revs ? 9 : 14;
    this.revs += (want - this.revs) * Math.min(1, dt * rate);

    const pull = this.shifting > 0 ? 0.1 : throttle;
    this.load += (pull - this.load) * Math.min(1, dt * 18);
  }

  private shift(by: 1 | -1): void {
    this.gear += by;
    this.shifted = by;
    this.shifting = SHIFT_TIME;
  }

  reset(): void {
    this.gear = 0;
    this.revs = 0;
    this.load = 0;
    this.shifting = 0;
    this.shifted = 0;
  }
}

/** Revs a minute, from a gearbox's 0..1. */
export function rpmOf(voice: EngineVoice, revs: number): number {
  return voice.idle + (voice.redline - voice.idle) * revs;
}
