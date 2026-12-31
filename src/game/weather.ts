/**
 * The weather (#585): long dry spells with a shower now and then.
 *
 * Simulation rather than decoration, for the reason the clock is: the tyres
 * and the sky have to agree about whether the road is wet. The schedule comes
 * from a seed of its own and only from elapsed time, so the same drive gets
 * the same rain, and nothing else in the sim shares its numbers.
 *
 * Three amounts, because they do not move together. The cloud arrives first,
 * so a shower can be seen coming; the rain follows; and the road stays wet for
 * minutes after the rain has stopped.
 */

/** Seconds between showers: least, and how much more at most. */
const DRY_SPELL = [420, 420] as const;
/** Seconds a shower lasts, from the first cloud. */
const SHOWER = [150, 90] as const;
/** Seconds each amount takes to go all the way. */
const CLOUD_IN = 45;
const CLOUD_OUT = 80;
const RAIN_RAMP = 30;
const SOAK = 35;
const DRYING = 160;
/** It rains once the cloud is this thick. */
const RAINS_AT = 0.7;

/**
 * Grip lost on a road that is wet through. Small on purpose: enough that a
 * bend taken flat out runs a little wide, never enough that a player who has
 * not noticed the rain is put into a wall by it.
 */
export const WET_GRIP_LOSS = 0.1;

const toward = (from: number, to: number, by: number) =>
  from < to ? Math.min(to, from + by) : Math.max(to, from - by);

export class Weather {
  /** How overcast it is, 0..1. */
  cloud = 0;
  /** How hard it is raining, 0..1. */
  rain = 0;
  /** How wet the roads are, 0..1. */
  wet = 0;
  private raining = false;
  private left: number;
  private forced = false;
  private seed = 0x5eab1a5e;

  /** `on` false is a city where it never rains, which is what a playtest wants. */
  constructor(private readonly on: boolean) {
    this.left = this.span(DRY_SPELL);
  }

  /** Hold the weather at `amount` (0 dry, 1 pouring), for tools; null lets it run again. */
  force(amount: number | null): void {
    this.forced = amount !== null;
    if (amount !== null) this.cloud = this.rain = this.wet = Math.max(0, Math.min(1, amount));
  }

  step(dt: number): void {
    if (this.forced || !this.on) return;
    this.left -= dt;
    if (this.left <= 0) {
      this.raining = !this.raining;
      this.left = this.span(this.raining ? SHOWER : DRY_SPELL);
    }
    this.cloud = toward(this.cloud, this.raining ? 1 : 0, dt / (this.raining ? CLOUD_IN : CLOUD_OUT));
    this.rain = toward(this.rain, this.raining && this.cloud > RAINS_AT ? 1 : 0, dt / RAIN_RAMP);
    this.wet = this.rain > this.wet ? toward(this.wet, this.rain, dt / SOAK) : toward(this.wet, this.rain, dt / DRYING);
  }

  /** What is left of the tyres' grip; 1 on a dry road and under a roof. */
  grip(covered: boolean): number {
    return covered ? 1 : 1 - WET_GRIP_LOSS * this.wet;
  }

  private span([least, more]: readonly [number, number]): number {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return least + (this.seed / 4294967296) * more;
  }
}
