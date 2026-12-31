/**
 * Every sound in the game, as arithmetic.
 *
 * No file is loaded and nothing is recorded: each function here fills an array
 * of samples, and `audio.ts` plays them. Kept clear of WebAudio on purpose, so
 * the tests can read the samples and say that a loop meets itself, that nothing
 * clips and that nothing is NaN, which is most of what can be known about a
 * sound without ears.
 *
 * Seeded, not `Math.random`, so a sound that is wrong is wrong every time.
 */
export type Samples = Float32Array<ArrayBuffer>;

const TAU = Math.PI * 2;

export function noiseSource(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) / 0xffffffff) * 2 - 1;
  };
}

export function peakOf(x: ArrayLike<number>): number {
  let peak = 0;
  for (let i = 0; i < x.length; i++) peak = Math.max(peak, Math.abs(x[i]));
  return peak;
}

function rmsOf(x: ArrayLike<number>): number {
  let sum = 0;
  for (let i = 0; i < x.length; i++) sum += x[i] * x[i];
  return Math.sqrt(sum / Math.max(1, x.length));
}

/** Take the middle out of it and set how loud it is, never past `ceiling`. */
export function level(x: Samples, rms: number, ceiling = 0.95): Samples {
  let mean = 0;
  for (const v of x) mean += v;
  mean /= x.length;
  for (let i = 0; i < x.length; i++) x[i] -= mean;
  const gain = Math.min(rms / (rmsOf(x) || 1), ceiling / (peakOf(x) || 1));
  for (let i = 0; i < x.length; i++) x[i] *= gain;
  return x;
}

type Shape = 'low' | 'high' | 'band';

/**
 * A two-pole filter, in place. `around` runs it over the array twice and keeps
 * the second go, by when it has forgotten where it started: that is what makes
 * filtered noise meet itself at the loop point.
 */
export function filter(x: Samples, rate: number, shape: Shape, hz: number, q = 0.707, around = false): Samples {
  const w = (TAU * Math.min(hz, rate * 0.45)) / rate;
  const alpha = Math.sin(w) / (2 * q);
  const cos = Math.cos(w);
  const a0 = 1 + alpha;
  let b0: number;
  let b1: number;
  let b2: number;
  if (shape === 'low') [b0, b1, b2] = [(1 - cos) / 2, 1 - cos, (1 - cos) / 2];
  else if (shape === 'high') [b0, b1, b2] = [(1 + cos) / 2, -(1 + cos), (1 + cos) / 2];
  else [b0, b1, b2] = [alpha, 0, -alpha];
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let pass = around ? 0 : 1; pass < 2; pass++) {
    for (let i = 0; i < x.length; i++) {
      const v = x[i];
      const y = (b0 * v + b1 * x1 + b2 * x2 + 2 * cos * y1 - (1 - alpha) * y2) / a0;
      x2 = x1;
      x1 = v;
      y2 = y1;
      y1 = y;
      if (pass === 1) x[i] = y;
    }
  }
  return x;
}

export function noise(length: number, seed: number): Samples {
  const next = noiseSource(seed);
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) out[i] = next();
  return out;
}

function mix(into: Samples, from: Samples, gain: number, at = 0): void {
  for (let i = 0; i < from.length && at + i < into.length; i++) into[at + i] += from[i] * gain;
}

// --- Loops ---------------------------------------------------------------

/** The revs an engine loop is written at. Played faster or slower for the rest. */
export const LOOP_RPM = 4000;
const LOOP_CYCLES = 28;

/**
 * An engine, as its exhaust: one pulse per cylinder per two turns of the crank,
 * no two quite alike.
 *
 * The unevenness is the engine. A perfect row of pulses is an organ pipe; what
 * makes eight cylinders burble is that they do not fire evenly into the same
 * pipe, and what stops a loop sounding like a loop is that it is 28 turns long
 * with every pulse a little off.
 */
export function engineLoop(rate: number, cylinders: number, loaded: boolean): Samples {
  const length = Math.round((rate * LOOP_CYCLES * 120) / LOOP_RPM);
  const out = new Float32Array(length);
  const next = noiseSource(cylinders * 131 + (loaded ? 7 : 0));
  const own = Array.from({ length: cylinders }, (_, i) => ({
    // A V8's two banks take turns unevenly; everything else is only untidy.
    late: (cylinders === 8 ? [0, 0.16, -0.05, 0.1, 0, -0.12, 0.08, 0][i] : 0.03 * next()) as number,
    loud: 1 + (cylinders === 8 ? 0.3 : 0.14) * next(),
  }));
  const pulses = cylinders * LOOP_CYCLES;
  const gap = length / pulses;
  const tail = Math.min(length, Math.round(rate * 0.03));
  // One pulse, worked out once. It fades to nothing at the end rather than
  // stopping, or every pulse clicks.
  const body = new Float32Array(tail);
  const hiss = new Float32Array(tail);
  for (let i = 0; i < tail; i++) {
    const t = i / rate;
    const fade = 1 - i / tail;
    const thump = Math.exp(-t * 210) * Math.sin(TAU * 118 * t);
    const bark = Math.exp(-t * 420) * Math.sin(TAU * 460 * t);
    body[i] = (thump + bark * (loaded ? 0.9 : 0.25)) * fade;
    hiss[i] = Math.exp(-t * 700) * (loaded ? 0.28 : 0.05) * fade;
  }
  for (let p = 0; p < pulses; p++) {
    const mine = own[p % cylinders];
    const start = Math.round((p + mine.late + next() * (loaded ? 0.015 : 0.04)) * gap) + length;
    const loud = mine.loud * (1 + next() * (loaded ? 0.08 : 0.2));
    for (let i = 0; i < tail; i++) out[(start + i) % length] += (body[i] + hiss[i] * next()) * loud;
  }
  return level(out, 0.22);
}

/** The electric car: gears whining against each other, and nothing under them. */
export function whineLoop(rate: number): Samples {
  const turns = 60;
  const length = Math.round((rate * turns * 60) / LOOP_RPM);
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const p = (TAU * turns * i) / length;
    out[i] = Math.sin(p * 2) * 0.5 + Math.sin(p * 9) * 0.35 + Math.sin(p * 11 + Math.sin(p)) * 0.22 + Math.sin(p * 18) * 0.08;
  }
  return level(out, 0.16);
}

export function noiseLoop(rate: number, seconds = 2): Samples {
  return level(noise(Math.round(rate * seconds), 77), 0.3);
}

/** Rubber letting go: a few notes that cannot hold still, with the tearing over them. */
export function squealLoop(rate: number): Samples {
  const length = rate * 2;
  const out = new Float32Array(length);
  const tear = filter(noise(length, 41), rate, 'band', 1500, 1.6, true);
  // Slow wander that comes back to where it began, as a sum of whole turns.
  const wander = (i: number, a: number, b: number) =>
    Math.sin((TAU * a * i) / length) * 0.6 + Math.sin((TAU * b * i) / length + 1) * 0.4;
  for (const [hz, loud, a, b] of [
    [742, 1, 7, 19],
    [918, 0.7, 5, 23],
    [1130, 0.45, 11, 17],
  ]) {
    let phase = 0;
    // Whole turns round the loop: the wander averages to nothing, so the
    // phase it ends on is the note's own, and that is a whole number at 0.5 Hz.
    for (let i = 0; i < length; i++) {
      phase += (TAU * (hz + 26 * wander(i, a, b))) / rate;
      const v = Math.sin(phase);
      out[i] += loud * (v + 0.35 * Math.sin(phase * 2) + 0.2 * Math.sin(phase * 3)) * (0.75 + 0.25 * wander(i, 13, 29));
    }
  }
  for (let i = 0; i < length; i++) out[i] += tear[i] * 3.2;
  return level(out, 0.2);
}

/** Off the road: stones and turf under the car. */
export function gritLoop(rate: number): Samples {
  const length = rate * 2;
  const next = noiseSource(913);
  const out = filter(noise(length, 12), rate, 'low', 240, 0.8, true);
  for (let n = 0; n < 340; n++) {
    const at = Math.floor((next() * 0.5 + 0.5) * (length - 1));
    const loud = 0.12 + 0.3 * Math.abs(next()) ** 3;
    const size = Math.round(rate * 0.004);
    for (let i = 0; i < size; i++) out[(at + i) % length] += next() * loud * (1 - i / size) ** 2;
  }
  return level(out, 0.2);
}

/**
 * A siren, one of two: the slow wail of a car a way off and the yelp of one on
 * your bumper. Which is which is distance, in `ears.ts`, and nothing else.
 */
export function sirenLoop(rate: number, yelp: boolean): Samples {
  const seconds = yelp ? 1.2 : 4;
  const sweeps = yelp ? 4 : 1;
  const [low, high] = yelp ? [620, 1380] : [540, 1240];
  const length = Math.round(rate * seconds);
  const hz = new Float32Array(length);
  let turns = 0;
  for (let i = 0; i < length; i++) {
    const at = ((i * sweeps) / length) % 1;
    // Up quicker than it comes down, as a horn driver charging and draining does.
    const rise = at < 0.4 ? Math.sin((at / 0.4) * (Math.PI / 2)) : Math.cos(((at - 0.4) / 0.6) * (Math.PI / 2));
    hz[i] = low + (high - low) * rise;
    turns += hz[i] / rate;
  }
  // A whole number of turns, so the end of the loop is the start of it.
  const fit = Math.round(turns) / turns;
  const out = new Float32Array(length);
  let phase = 0;
  for (let i = 0; i < length; i++) {
    for (let h = 1; h <= 7; h += 1) out[i] += Math.sin(phase * h) / (h % 2 ? h : h * 2.2);
    phase += (TAU * hz[i] * fit) / rate;
  }
  filter(out, rate, 'band', 1300, 0.6, true);
  return level(out, 0.2);
}

/** The tunnel: a second and a half of a hard round room, one array per ear. */
export function tunnelTail(rate: number, ear: 0 | 1): Samples {
  const length = Math.round(rate * 1.6);
  const out = noise(length, 500 + ear);
  for (let i = 0; i < length; i++) out[i] *= Math.exp((-i / rate) * 4.2);
  filter(out, rate, 'low', 2600);
  filter(out, rate, 'high', 140);
  // The first few walls are heard one at a time.
  const next = noiseSource(60 + ear);
  for (let n = 1; n < 7; n++) out[Math.round(rate * (0.013 * n + 0.004 * next()))] += 0.7 / n;
  // As much comes back as goes in, whatever the length: the send decides how
  // much that is.
  return level(out, 1 / Math.sqrt(length));
}

// --- One at a time -------------------------------------------------------

/** Struck things: notes that are in no key, each dying at its own rate. */
function ring(out: Samples, rate: number, notes: readonly (readonly [number, number, number])[], at = 0): void {
  const start = Math.round(at * rate);
  for (const [hz, loud, decay] of notes) {
    // Until it is 80 dB down; the rest of the array is only arithmetic.
    const end = Math.min(out.length, start + Math.ceil((9.2 / decay) * rate));
    for (let i = start; i < end; i++) {
      const t = (i - start) / rate;
      out[i] += loud * Math.exp(-t * decay) * Math.sin(TAU * hz * t);
    }
  }
}

function thud(out: Samples, rate: number, from: number, to: number, decay: number, loud: number): void {
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    phase += (TAU * (to + (from - to) * Math.exp(-t * 26))) / rate;
    out[i] += loud * Math.exp(-t * decay) * Math.sin(phase);
  }
}

function burst(out: Samples, rate: number, seed: number, hz: number, q: number, decay: number, loud: number, at = 0): void {
  const start = Math.round(at * rate);
  const x = filter(noise(out.length - start, seed), rate, 'band', hz, q);
  for (let i = 0; i < x.length; i++) x[i] *= Math.exp((-i / rate) * decay);
  mix(out, x, loud, start);
}

/** Broken glass: a lot of very small bells, landing over half a second. */
function shards(out: Samples, rate: number, seed: number, count: number, over: number, loud: number): void {
  const next = noiseSource(seed);
  for (let n = 0; n < count; n++) {
    const at = (next() * 0.5 + 0.5) ** 1.7 * over;
    ring(out, rate, [[2600 + 2700 * (next() + 1), loud * (0.4 + 0.6 * Math.abs(next())), 45 + 40 * Math.abs(next())]], at);
  }
}

const PANEL = [
  [187, 0.5, 13],
  [311, 0.42, 16],
  [523, 0.3, 19],
  [871, 0.2, 26],
  [1429, 0.12, 34],
] as const;

/** Notes, for the few times the game has something to say in one. */
function notes(out: Samples, rate: number, list: readonly (readonly [number, number])[], decay = 7): void {
  for (const [hz, at] of list) {
    ring(out, rate, [[hz, 0.5, decay], [hz * 2, 0.14, decay * 1.6], [hz * 3, 0.05, decay * 2.2]], at);
  }
}

type Recipe = [seconds: number, peak: number, make: (out: Samples, rate: number) => void];

const RECIPES = {
  /** A scrape or a nudge. */
  bump: [0.35, 0.5, (o, r) => {
    thud(o, r, 130, 62, 17, 1);
    burst(o, r, 3, 700, 0.8, 24, 1.1);
  }],
  crash: [0.9, 0.8, (o, r) => {
    thud(o, r, 120, 44, 9, 1.2);
    burst(o, r, 5, 520, 0.6, 11, 2);
    burst(o, r, 6, 2300, 0.7, 18, 0.8, 0.012);
    ring(o, r, PANEL, 0.006);
  }],
  /** The one that ends somebody's car. */
  wreck: [1.8, 0.95, (o, r) => {
    thud(o, r, 110, 34, 5, 1.6);
    burst(o, r, 8, 380, 0.5, 6, 2.6);
    burst(o, r, 9, 1700, 0.6, 9, 1.2, 0.03);
    ring(o, r, PANEL, 0.004);
    ring(o, r, PANEL.map(([hz, loud, d]) => [hz * 0.83, loud * 0.7, d] as const), 0.17);
    burst(o, r, 10, 900, 0.7, 14, 0.9, 0.31);
    shards(o, r, 11, 50, 0.9, 0.07);
  }],
  wood: [0.8, 0.8, (o, r) => {
    thud(o, r, 170, 80, 18, 0.9);
    const next = noiseSource(21);
    for (let n = 0; n < 9; n++) burst(o, r, 22 + n, 500 + 500 * (next() + 1), 2.2, 40, 1.1, 0.03 * n + 0.012 * (next() + 1));
  }],
  metal: [1.2, 0.8, (o, r) => {
    burst(o, r, 31, 1100, 0.6, 20, 1.1);
    ring(o, r, [[233, 0.5, 6], [412, 0.45, 5], [677, 0.4, 6.5], [1103, 0.3, 8], [1787, 0.2, 11], [2541, 0.12, 14]]);
    ring(o, r, [[198, 0.3, 8], [355, 0.3, 7], [590, 0.2, 9]], 0.14);
  }],
  glass: [1.1, 0.7, (o, r) => {
    burst(o, r, 36, 3800, 0.5, 26, 1);
    shards(o, r, 37, 80, 0.8, 0.16);
  }],
  landing: [0.5, 0.7, (o, r) => {
    thud(o, r, 95, 42, 12, 1.2);
    burst(o, r, 44, 300, 0.7, 19, 1);
    burst(o, r, 45, 900, 1.5, 30, 0.5, 0.05);
  }],
  splash: [1.8, 0.8, (o, r) => {
    thud(o, r, 90, 36, 6, 0.9);
    burst(o, r, 47, 800, 0.4, 3.4, 2);
    burst(o, r, 48, 3200, 0.5, 2.6, 0.5, 0.08);
  }],
  /** A tyre, on the spikes. */
  pop: [0.7, 0.85, (o, r) => {
    thud(o, r, 260, 70, 22, 1);
    burst(o, r, 51, 1400, 0.5, 34, 1.6);
    burst(o, r, 52, 3100, 0.8, 6, 0.5, 0.02);
  }],
  nitro: [0.7, 0.6, (o, r) => {
    const x = filter(noise(o.length, 61), r, 'band', 2100, 0.7);
    for (let i = 0; i < x.length; i++) {
      const t = i / r;
      x[i] *= Math.min(1, t * 22) * Math.exp(-t * 6);
    }
    mix(o, x, 1);
    thud(o, r, 90, 48, 8, 0.35);
  }],
  /** The gate in a shift, and the breath a turbo lets go when the throttle shuts. */
  shift: [0.12, 0.4, (o, r) => {
    burst(o, r, 71, 420, 1.2, 60, 1);
    ring(o, r, [[860, 0.12, 80]]);
  }],
  breath: [0.35, 0.4, (o, r) => {
    const x = filter(noise(o.length, 75), r, 'band', 2700, 1.1);
    for (let i = 0; i < x.length; i++) x[i] *= Math.min(1, (i / r) * 60) * Math.exp((-i / r) * 13) * (0.7 + 0.3 * Math.sin((TAU * 31 * i) / r));
    mix(o, x, 1);
  }],
  /** A radio keying up (#76). A voice band with everything either side thrown away; no speech. */
  radio: [0.2, 0.5, (o, r) => burst(o, r, 81, 1600, 3.5, 24, 1)],
  move: [0.05, 0.3, (o, r) => ring(o, r, [[1250, 0.5, 110]])],
  pick: [0.16, 0.4, (o, r) => notes(o, r, [[660, 0], [990, 0.045]], 32)],
  back: [0.16, 0.35, (o, r) => notes(o, r, [[660, 0], [440, 0.045]], 32)],
  /** The lights, and the last of them. */
  count: [0.25, 0.5, (o, r) => notes(o, r, [[440, 0]], 15)],
  go: [0.7, 0.55, (o, r) => notes(o, r, [[880, 0]], 6)],
  gate: [0.4, 0.4, (o, r) => notes(o, r, [[784, 0], [1175, 0.06]], 13)],
  won: [1.6, 0.6, (o, r) => notes(o, r, [[523, 0], [659, 0.11], [784, 0.22], [1047, 0.36]], 4)],
  lost: [1.2, 0.5, (o, r) => notes(o, r, [[392, 0], [311, 0.18]], 5)],
  busted: [1.6, 0.7, (o, r) => {
    notes(o, r, [[196, 0], [185, 0.02], [147, 0.26]], 3.2);
    burst(o, r, 91, 500, 0.7, 12, 0.8);
  }],
  escaped: [1.3, 0.5, (o, r) => notes(o, r, [[440, 0], [659, 0.12], [880, 0.24]], 4.5)],
} as const satisfies Record<string, Recipe>;

export type ShotName = keyof typeof RECIPES;
export const SHOT_NAMES = Object.keys(RECIPES) as ShotName[];

export function shot(rate: number, name: ShotName): Samples {
  const [seconds, peak, make] = RECIPES[name] as Recipe;
  const out = new Float32Array(Math.round(rate * seconds));
  make(out, rate);
  // Starts and ends at nothing. A millisecond at the front is still a bang.
  const front = Math.round(rate * 0.001);
  const end = Math.min(out.length, Math.round(rate * 0.03));
  for (let i = 0; i < front; i++) out[i] *= i / front;
  for (let i = 0; i < end; i++) out[out.length - 1 - i] *= i / end;
  const gain = peak / (peakOf(out) || 1);
  for (let i = 0; i < out.length; i++) out[i] *= gain;
  return out;
}

/** Everything that plays round and round, and the two ears of the tunnel. */
const LOOPS: Record<string, (rate: number) => Samples> = {
  tunnel0: (rate) => tunnelTail(rate, 0),
  tunnel1: (rate) => tunnelTail(rate, 1),
  noise: (rate) => noiseLoop(rate),
  grit: gritLoop,
  squeal: squealLoop,
  wail: (rate) => sirenLoop(rate, false),
  yelp: (rate) => sirenLoop(rate, true),
  whine: whineLoop,
  // Under load and off it, for every engine there is a car with.
  ...Object.fromEntries(
    [4, 6, 8, 10, 12].flatMap((n) => [
      [`engine${n}+`, (rate: number) => engineLoop(rate, n, true)],
      [`engine${n}`, (rate: number) => engineLoop(rate, n, false)],
    ]),
  ),
};
export const LOOP_NAMES = Object.keys(LOOPS);

/** Every sound by the one name the page and the worker both know it by. */
export const EVERY_SOUND = [...LOOP_NAMES, ...SHOT_NAMES.map((name) => `shot:${name}`)];

export function soundNamed(rate: number, name: string): Samples {
  const loop = LOOPS[name];
  return loop ? loop(rate) : shot(rate, name.slice('shot:'.length) as ShotName);
}
