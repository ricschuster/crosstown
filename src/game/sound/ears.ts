import { underground } from '../citypolice';
import { LATERAL_GRIP, REFERENCE_TOP_SPEED, STEP, UNITS_PER_METRE } from '../constants';
import type { CityWorld, InputState } from '../cityworld';
import type { BreakableKind } from '../city/types';
import type { CarProfile } from '../cars';
import { Score, type Track } from './score';
import type { ShotName } from './synth';

/**
 * What there is to hear, read off the sim once a frame.
 *
 * The sim does not know there is sound (ADR-0003), so everything that happens
 * at a moment is noticed here from the outside, as a difference between this
 * frame and the last: a car that was in the air and is not has landed. Plain
 * numbers out and no WebAudio, so it can be tested against a real city.
 */

/** Something out there making a noise, as it reaches the driver. */
export interface Source {
  /** The sim's own object, so a voice can stay with the car it started on. */
  key: object;
  kind: 'siren' | 'traffic' | 'racer';
  /** Metres. */
  distance: number;
  /** -1 hard left to 1 hard right. */
  pan: number;
  /** 0..1, how far behind the driver it is. */
  behind: number;
  /** What coming at you does to its pitch. */
  doppler: number;
  /** Its own speed, 0..1 of the reference car's top. */
  pace: number;
}

export interface Shot {
  name: ShotName;
  /** 0..1. */
  level: number;
  pan?: number;
}

export interface Heard {
  /** Driving, or sitting at the title. */
  driving: boolean;
  car: CarProfile;
  /** Speed over this car's top speed, and over the fastest there is. */
  pace: number;
  speed: number;
  throttle: number;
  /** The wheels are turning and the road is not. */
  spinning: boolean;
  boosting: boolean;
  /** 0..1, how much the tyres are complaining. */
  squeal: number;
  /** 0..1, off the tarmac. */
  grit: number;
  /** Running on rims. */
  shredded: boolean;
  tunnel: boolean;
  /** Rain on the roof, 0..1. */
  rain: number;
  sources: Source[];
  shots: Shot[];
  /** What the music makes of it. */
  track: Track;
  muffled: boolean;
}

/** As far as anything but a siren carries, in metres. */
export const EARSHOT = 70;
export const SIREN_REACH = 320;
const SOUND_SPEED = 343;
const HIT_GAP = 0.25;

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

const BREAKS: Record<BreakableKind, ShotName> = {
  gate: 'metal',
  stack: 'metal',
  'cafe-tables': 'glass',
  'picnic-shelter': 'wood',
};

/** How loud something this far off is, 1 beside the car and 0 at `reach`. */
export function falloff(distance: number, reach: number): number {
  const near = 1 / (1 + distance / (reach * 0.12));
  return near * clamp01((reach - distance) / (reach * 0.4));
}

export function impactShot(severity: number): Shot {
  const s = clamp01(severity);
  return { name: s > 0.62 ? 'wreck' : s > 0.2 ? 'crash' : 'bump', level: 0.35 + 0.65 * s };
}

/** Where something is from the driver's seat. Forward is (sin h, cos h); see `CityWorld.step`. */
export function bearing(heading: number, dx: number, dz: number): { pan: number; behind: number } {
  const d = Math.hypot(dx, dz) || 1;
  const ahead = (dx * Math.sin(heading) + dz * Math.cos(heading)) / d;
  const right = (-dx * Math.cos(heading) + dz * Math.sin(heading)) / d;
  // Something in the car's own lane is not wholly in one ear.
  const close = Math.min(1, d / (UNITS_PER_METRE * 6));
  return { pan: right * close, behind: clamp01(-ahead) };
}

export class Ears {
  private was: {
    airborne: boolean;
    crash: number;
    damage: number;
    speed: number;
    broken: number;
    dunked: boolean;
    smashed: number;
    shredded: boolean;
    boosting: boolean;
    busted: boolean;
    escaped: number;
    heading: number;
    race: string;
    count: number;
    gates: number;
    throttle: number;
    airtime: number;
  } | null = null;
  private wrecks = new WeakSet<object>();
  /** 0..1, how close to its grip the car is cornering, over the last while. */
  private lean = 0;
  private scrub = 0;
  private readonly score = new Score();
  private sinceHit = 1;
  private lastHit = 0;
  private readonly pacers = new WeakMap<object, { dist: number; speed: number }>();

  read(world: CityWorld, input: InputState, dt: number, driving: boolean): Heard {
    const shots: Shot[] = [];
    const speed = Math.abs(world.speed);
    const throttle = input.up ? (input.throttle ?? 1) : 0;
    const now = {
      airborne: world.airborne,
      crash: world.crashFlash,
      damage: world.damage,
      speed,
      broken: world.broken.size,
      dunked: world.dunked > 0,
      smashed: world.collectibles.smashed.size,
      shredded: world.shredded > 0,
      boosting: world.boosting,
      busted: world.busted,
      escaped: world.escapedFlash,
      heading: world.heading,
      race: world.race.state,
      count: Math.ceil(world.race.countdown),
      gates: world.race.lap * 1000 + world.race.checkpoint,
      throttle,
      airtime: world.airborne ? (this.was?.airtime ?? 0) + dt : 0,
    };
    const was = this.was ?? now;
    const first = this.was === null;
    this.was = now;

    this.sinceHit += dt;
    if (!first && dt > 0) this.happened(world, was, now, shots);
    for (const wreck of world.wrecks) {
      if (this.wrecks.has(wreck)) continue;
      this.wrecks.add(wreck);
      const metres = Math.hypot(wreck.x - world.x, wreck.z - world.z) / UNITS_PER_METRE;
      const level = falloff(metres, 160);
      if (first || level < 0.03) continue;
      shots.push({ name: 'wreck', level, pan: bearing(world.heading, wreck.x - world.x, wreck.z - world.z).pan });
    }

    // Cornering near the limit. The sim turns a car at the limit of its grip
    // whenever a key is down at speed, so a tap would squeal: what complains
    // here is holding it there.
    const turn = Math.atan2(Math.sin(now.heading - was.heading), Math.cos(now.heading - was.heading));
    const pull = dt > 0 ? Math.min(1.5, (Math.abs(turn) / dt) * speed / (LATERAL_GRIP * world.car.grip)) : 0;
    this.lean += (pull - this.lean) * Math.min(1, dt * 2.6);
    const brakes = input.down && !input.up && world.speed > world.maxSpeed * 0.25 ? (input.brake ?? 1) : 0;
    this.scrub += (brakes - this.scrub) * Math.min(1, dt * 3);
    const grounded = !world.airborne;
    const tarmac = world.onRoad !== null && world.onRoad.surface === 'asphalt';
    const squeal =
      grounded && tarmac
        ? clamp01(
            Math.max(
              clamp01((this.lean - 0.7) / 0.35) * 0.6 * clamp01(speed / (REFERENCE_TOP_SPEED * 0.2)),
              world.drifting ? 0.45 + Math.abs(world.slip) * 1.2 : 0,
              world.burnout > 0 ? 0.9 : 0,
              clamp01((this.scrub - 0.6) / 0.4) * 0.35,
            ),
          )
        : 0;

    this.score.step(dt, {
      driving,
      racing: world.race.state === 'countdown' || world.race.state === 'racing',
      hunting: world.claim.state === 'running' || world.ambush.state === 'running',
      police: world.police.state,
    });

    return {
      driving,
      track: this.score.track,
      muffled: this.score.muffled,
      car: world.car,
      pace: speed / world.maxSpeed,
      speed: clamp01(speed / REFERENCE_TOP_SPEED),
      throttle: input.down && world.burnout === 0 ? 0 : throttle,
      spinning: world.airborne || world.burnout > 0,
      boosting: world.boosting,
      squeal,
      grit: grounded && !tarmac ? clamp01(speed / (REFERENCE_TOP_SPEED * 0.35)) : 0,
      shredded: now.shredded,
      tunnel: underground(world.city, world, world.onRoad),
      rain: underground(world.city, world, world.onRoad) ? 0 : world.weather.rain,
      sources: driving ? this.around(world, dt) : [],
      shots: driving ? shots : [],
    };
  }

  private happened(
    world: CityWorld,
    was: NonNullable<Ears['was']>,
    now: NonNullable<Ears['was']>,
    shots: Shot[],
  ): void {
    const hurt = Math.max(0, now.damage - was.damage);
    const things = now.broken > was.broken;
    if (things) {
      const id = [...world.broken].at(-1);
      const kind = world.city.breakables.find((b) => b.id === id)?.kind ?? 'stack';
      shots.push({ name: BREAKS[kind], level: 0.9 });
    }
    if (now.smashed > was.smashed) shots.push({ name: 'wood', level: 0.9 });

    const landed = was.airborne && !now.airborne;
    if (now.dunked) {
      // The river is a hit to the sim and nothing like one to the ear.
      if (!was.dunked) shots.push({ name: 'splash', level: 0.9 });
    } else if (landed && was.airtime > 0.12) {
      shots.push({ name: 'landing', level: clamp01(0.3 + was.airtime * 0.35 + hurt * 3) });
    } else if (hurt > 0.002 || now.crash > was.crash + 0.01) {
      // Damage is capped in how often it lands and in how much there is, so
      // the speed it cost speaks for the hits that no longer have any to give.
      const lost = Math.max(0, was.speed - now.speed) / REFERENCE_TOP_SPEED;
      const severity = Math.max(hurt / 0.2, lost * 1.4) * (things ? 0.4 : 1);
      // Leaning on a wall is a hit on every step of it. One bang, then only
      // something harder until the quarter second is up.
      if (this.sinceHit > HIT_GAP || severity > this.lastHit * 1.5 + 0.05) {
        shots.push(impactShot(severity));
        this.sinceHit = 0;
        this.lastHit = severity;
      }
    }

    if (now.shredded && !was.shredded) shots.push({ name: 'pop', level: 1 });
    if (now.boosting && !was.boosting) shots.push({ name: 'nitro', level: 0.9 });
    if (was.throttle > 0.5 && now.throttle < 0.2 && now.speed > world.maxSpeed * 0.3) {
      shots.push({ name: 'breath', level: 0.5 });
    }

    if (now.race === 'countdown' && (was.race !== 'countdown' || now.count < was.count) && now.count > 0) {
      shots.push({ name: 'count', level: 0.8 });
    }
    if (now.race === 'racing' && was.race !== 'racing') shots.push({ name: 'go', level: 0.8 });
    if (now.race === 'racing' && was.race === 'racing' && now.gates > was.gates) shots.push({ name: 'gate', level: 0.7 });
    if (now.race === 'finished' && was.race === 'racing') {
      shots.push({ name: world.race.place === 1 ? 'won' : 'lost', level: 0.8 });
    }
    if (now.busted && !was.busted) shots.push({ name: 'busted', level: 0.9 });
    if (now.escaped > was.escaped) shots.push({ name: 'escaped', level: 0.8 });
    if (world.radio.justSpoke) shots.push({ name: 'radio', level: 0.6 });
  }

  private around(world: CityWorld, dt: number): Source[] {
    const out: Source[] = [];
    const vx = Math.sin(world.travel) * world.speed;
    const vz = Math.cos(world.travel) * world.speed;
    const add = (
      kind: Source['kind'],
      reach: number,
      key: object,
      at: { x: number; z: number; heading: number },
      speed: number,
    ) => {
      const dx = at.x - world.x;
      const dz = at.z - world.z;
      const d = Math.hypot(dx, dz);
      if (d > reach * UNITS_PER_METRE) return;
      const closing =
        ((vx - Math.sin(at.heading) * speed) * dx + (vz - Math.cos(at.heading) * speed) * dz) /
        Math.max(d, UNITS_PER_METRE * 3) /
        UNITS_PER_METRE;
      out.push({
        key,
        kind,
        distance: d / UNITS_PER_METRE,
        ...bearing(world.heading, dx, dz),
        doppler: Math.max(0.75, Math.min(1.35, SOUND_SPEED / (SOUND_SPEED - Math.min(closing, 120)))),
        pace: clamp01(Math.abs(speed) / REFERENCE_TOP_SPEED),
      });
    };

    // The ones after you (#177). A patrol driving past with its siren off is
    // not a pursuit, and hearing one wail every time a marked car goes by
    // would make the sound meaningless.
    for (const cop of world.police.cops) {
      if (cop.role !== 'patrol' && world.police.pursuers > 0) add('siren', SIREN_REACH, cop, cop, cop.speed);
      else add('traffic', EARSHOT, cop, cop, cop.speed);
    }
    for (const car of world.traffic.cars) add('traffic', EARSHOT, car, car, car.speed);
    if (world.race.state !== 'idle') {
      for (const car of world.race.field) {
        if (car.out) continue;
        // The field is a distance along the route rather than a speed, and
        // some frames step the sim twice and some not at all.
        const pacer = this.pacers.get(car) ?? { dist: car.dist, speed: 0 };
        if (dt > 0) pacer.speed += ((car.dist - pacer.dist) / Math.max(dt, STEP) - pacer.speed) * Math.min(1, dt * 6);
        pacer.dist = car.dist;
        this.pacers.set(car, pacer);
        add('racer', EARSHOT * 1.5, car, car, pacer.speed);
      }
    }
    const runner = world.claim.runner;
    if (runner) add('racer', EARSHOT * 1.5, runner, runner, runner.speed);
    return out.sort((a, b) => a.distance - b.distance);
  }
}
