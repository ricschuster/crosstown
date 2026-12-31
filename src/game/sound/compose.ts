import { filter, noise, noiseSource, peakOf, type Samples } from './synth';
import type { Track } from './score';

/**
 * The music, which is arithmetic like the rest of the sound.
 *
 * Three pieces for this game and nowhere else. The chords and the drums are
 * written out below; the tunes are not. Each comes out of a seeded walk over
 * the notes of its chords, which keeps it in key, keeps it the same every time
 * and means nobody sat down with somebody else's song in their head.
 *
 * Everything is written into a ring: a note that rings past the end lands on
 * the beginning, so the loop has no seam to hide. No WebAudio, and slow enough
 * (a good part of a second each) that `composer.ts` runs it off the page.
 */
export const MUSIC_RATE = 32000;
const TAU = Math.PI * 2;
const BAR = 16;

export interface Piece {
  bpm: number;
  bars: number;
}

export const PIECES: Record<Track, Piece> = {
  cruise: { bpm: 98, bars: 16 },
  race: { bpm: 132, bars: 24 },
  pursuit: { bpm: 152, bars: 24 },
};

export function secondsOf(track: Track): number {
  return (PIECES[track].bars * 4 * 60) / PIECES[track].bpm;
}

/** The two ears of a part, before it is mixed with the others. */
interface Bus {
  left: Samples;
  right: Samples;
}

interface Tone {
  wave: 'saw' | 'square' | 'sine';
  /** Where the filter settles, and how much further open it starts, in Hz. */
  cutoff: number;
  sweep?: number;
  /** Seconds. */
  attack: number;
  decay: number;
  /** 0..1, where it holds after the decay. */
  hold: number;
  release: number;
  /** Two of them this many cents apart, one towards each ear. */
  spread?: number;
}

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/** The corner of a saw, rounded, or it folds back as a whistle in no key. */
function corner(p: number, step: number): number {
  if (p < step) {
    const t = p / step;
    return t + t - t * t - 1;
  }
  if (p > 1 - step) {
    const t = (p - 1) / step;
    return t * t + t + t + 1;
  }
  return 0;
}

class Desk {
  readonly length: number;
  /** Samples in a sixteenth, not a whole number: rounded where it is used. */
  readonly tick: number;
  private readonly kicks: number[] = [];

  constructor(readonly rate: number, { bpm, bars }: Piece) {
    this.length = Math.round((rate * bars * 4 * 60) / bpm);
    this.tick = this.length / (bars * BAR);
  }

  bus(): Bus {
    return { left: new Float32Array(this.length), right: new Float32Array(this.length) };
  }

  /** A pitched note at a sixteenth, for a number of them. */
  note(to: Bus, at: number, long: number, midi: number, loud: number, tone: Tone, pan = 0): void {
    const { rate, length } = this;
    const start = Math.round(at * this.tick);
    const held = Math.round(long * this.tick);
    const total = held + Math.round(tone.release * rate);
    const spread = tone.spread ?? 0;
    for (const side of spread ? [-1, 1] : [0]) {
      const step = (hz(midi) * 2 ** ((side * spread) / 2400)) / rate;
      const place = Math.max(-1, Math.min(1, pan + side * 0.7));
      const l = loud * Math.cos(((place + 1) * Math.PI) / 4);
      const r = loud * Math.sin(((place + 1) * Math.PI) / 4);
      let phase = side > 0 ? 0.37 : 0;
      let low = 0;
      let band = 0;
      let f = 0;
      for (let i = 0; i < total; i++) {
        const t = i / rate;
        if (i % 16 === 0) {
          const open = tone.cutoff + (tone.sweep ?? 0) * Math.exp((-t * 3) / tone.decay);
          f = 2 * Math.sin((Math.PI * Math.min(open, rate * 0.16)) / rate);
        }
        phase += step;
        if (phase >= 1) phase -= 1;
        let v: number;
        if (tone.wave === 'sine') v = Math.sin(TAU * phase);
        else if (tone.wave === 'saw') v = 2 * phase - 1 - corner(phase, step);
        else {
          const half = phase < 0.5 ? phase + 0.5 : phase - 0.5;
          v = (phase < 0.5 ? 1 : -1) + corner(phase, step) - corner(half, step);
        }
        const high = v - low - 1.1 * band;
        band += f * high;
        low += f * band;
        let env = t < tone.attack ? t / tone.attack : tone.hold + (1 - tone.hold) * Math.exp((-(t - tone.attack) * 3) / tone.decay);
        if (i > held) env *= 1 - (i - held) / (total - held);
        const n = (start + i) % length;
        to.left[n] += low * env * l;
        to.right[n] += low * env * r;
      }
    }
  }

  hit(to: Bus, at: number, sample: Samples, loud: number, pan = 0): void {
    const start = Math.round(at * this.tick);
    const l = loud * Math.cos(((pan + 1) * Math.PI) / 4);
    const r = loud * Math.sin(((pan + 1) * Math.PI) / 4);
    for (let i = 0; i < sample.length; i++) {
      const n = (start + i) % this.length;
      to.left[n] += sample[i] * l;
      to.right[n] += sample[i] * r;
    }
  }

  kick(to: Bus, at: number, sample: Samples, loud: number): void {
    this.hit(to, at, sample, loud);
    this.kicks.push(Math.round(at * this.tick));
  }

  /** Everything but the drums makes room for the kick, which is what makes it push. */
  duck(bus: Bus, depth: number): void {
    const { rate, length } = this;
    const dip = new Float32Array(length);
    const long = Math.round(rate * 0.45);
    for (const at of this.kicks) {
      for (let i = 0; i < long; i++) {
        const t = i / rate;
        const n = (at + i) % length;
        dip[n] = Math.max(dip[n], depth * Math.exp(-t * 9) * (1 - Math.exp(-t * 500)) * (1 - i / long));
      }
    }
    for (let i = 0; i < length; i++) {
      bus.left[i] *= 1 - dip[i];
      bus.right[i] *= 1 - dip[i];
    }
  }

  /** An echo that crosses the road and comes back, round the ring twice so it is already there at the start. */
  echo(bus: Bus, sixteenths: number, back: number, wet: number): void {
    const { length } = this;
    const lag = Math.round(sixteenths * this.tick);
    const l = new Float32Array(length);
    const r = new Float32Array(length);
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < length; i++) {
        const from = (i - lag + length) % length;
        l[i] = bus.left[from] + r[from] * back;
        r[i] = bus.right[from] * 0.4 + l[from] * back;
      }
    }
    for (let i = 0; i < length; i++) {
      bus.left[i] += l[i] * wet;
      bus.right[i] += r[i] * wet;
    }
  }

  mix(parts: Bus[], rms: number): Bus {
    const out = this.bus();
    for (const part of parts) {
      for (let i = 0; i < this.length; i++) {
        out.left[i] += part.left[i];
        out.right[i] += part.right[i];
      }
    }
    let sum = 0;
    for (const x of [out.left, out.right]) {
      filter(x, this.rate, 'high', 32, 0.707, true);
      for (const v of x) sum += v * v;
    }
    const gain = rms / (Math.sqrt(sum / (2 * this.length)) || 1);
    for (const x of [out.left, out.right]) {
      // Leaned on rather than cut off: the peaks are drums, and drums can take it.
      for (let i = 0; i < x.length; i++) x[i] = 0.9 * Math.tanh((x[i] * gain) / 0.9);
    }
    return out;
  }
}

// --- Drums ---------------------------------------------------------------

function drum(rate: number, seconds: number, make: (t: number, i: number) => number): Samples {
  const out = new Float32Array(Math.round(rate * seconds));
  for (let i = 0; i < out.length; i++) out[i] = make(i / rate, i) * Math.min(1, i / 24) * Math.min(1, (out.length - 1 - i) / 200);
  return out;
}

function kit(rate: number) {
  const hiss = filter(noise(rate, 301), rate, 'high', 6500);
  const crack = filter(noise(rate, 302), rate, 'band', 1900, 0.6);
  let phase = 0;
  const kick = drum(rate, 0.34, (t) => {
    phase += (TAU * (46 + 150 * Math.exp(-t * 38))) / rate;
    return Math.sin(phase) * Math.exp(-t * 9);
  });
  const snare = drum(rate, 0.3, (t, i) => crack[i] * 1.6 * Math.exp(-t * 16) + Math.sin(TAU * 196 * t) * 0.5 * Math.exp(-t * 24));
  const hat = drum(rate, 0.06, (t, i) => hiss[i] * Math.exp(-t * 70));
  const open = drum(rate, 0.26, (t, i) => hiss[i] * Math.exp(-t * 14));
  const tom = (hzAt: number) => drum(rate, 0.4, (t) => Math.sin(TAU * hzAt * t * (1 + 0.25 * Math.exp(-t * 20))) * Math.exp(-t * 10));
  return { kick, snare, hat, open, high: tom(150), low: tom(98) };
}

// --- Tunes ---------------------------------------------------------------

/**
 * Two bars of rhythm said three times and answered once, on notes that walk
 * by step through the scale and come home to the chord on the strong beats.
 */
function tune(
  seed: number,
  chords: readonly (readonly number[])[],
  scale: readonly number[],
  busy: number,
): { at: number; long: number; midi: number }[] {
  const next = noiseSource(seed);
  const chance = () => next() * 0.5 + 0.5;
  for (let i = 0; i < 20; i++) next();
  const rhythm = (): number[] => {
    const hits = [0];
    for (let s = 2; s < BAR * 2 - 4; s++) {
      const strong = s % 8 === 0 ? 1.5 : s % 4 === 0 ? 1.1 : s % 2 === 0 ? 0.9 : 0.25;
      if (s - hits[hits.length - 1] >= 2 && chance() < busy * strong) hits.push(s);
    }
    return hits;
  };
  const said = rhythm();
  const answer = rhythm();
  const out: { at: number; long: number; midi: number }[] = [];
  let here = Math.floor(scale.length / 2);
  for (let pair = 0; pair < chords.length / 2; pair++) {
    const hits = pair % 4 === 3 ? answer : said;
    hits.forEach((s, i) => {
      const chord = chords[pair * 2 + (s >= BAR ? 1 : 0)];
      here = Math.max(0, Math.min(scale.length - 1, here + Math.round(next() * 2.4)));
      if (s % 8 === 0) {
        const home = (n: number) => chord.some((c) => (c - n) % 12 === 0);
        for (let d = 0; d < scale.length; d++) {
          if (home(scale[here + d])) { here += d; break; }
          if (home(scale[here - d])) { here -= d; break; }
        }
      }
      const until = hits[i + 1] ?? BAR * 2 - 2;
      out.push({ at: pair * BAR * 2 + s, long: Math.min(6, until - s) * 0.9, midi: scale[here] });
    });
  }
  return out;
}

/** The notes of a scale between two pitches. */
function between(root: number, steps: readonly number[], from: number, to: number): number[] {
  const out: number[] = [];
  for (let n = from; n <= to; n++) if (steps.includes((((n - root) % 12) + 12) % 12)) out.push(n);
  return out;
}

// --- The pieces ----------------------------------------------------------

/** Free roam: unhurried, minor with its sixth raised, more road than song. */
function cruise(desk: Desk): Bus {
  const { kick, snare, hat, open } = kit(desk.rate);
  const [drums, bass, pads, keys] = [desk.bus(), desk.bus(), desk.bus(), desk.bus()];
  // C dorian, two bars to a chord.
  const four = [[48, 63, 67, 70, 74], [53, 60, 63, 69, 74], [51, 62, 67, 70, 77], [46, 62, 65, 69, 72]];
  const bars = Array.from({ length: 16 }, (_, b) => four[Math.floor(b / 2) % 4]);
  const soft: Tone = { wave: 'saw', cutoff: 650, sweep: 500, attack: 0.5, decay: 2.5, hold: 0.7, release: 0.9, spread: 16 };
  const round: Tone = { wave: 'saw', cutoff: 260, sweep: 500, attack: 0.008, decay: 0.35, hold: 0.45, release: 0.07 };
  const bell: Tone = { wave: 'square', cutoff: 900, sweep: 1500, attack: 0.004, decay: 0.5, hold: 0.12, release: 0.25 };
  for (let b = 0; b < 16; b++) {
    const at = b * BAR;
    const [root, ...chord] = bars[b];
    if (b % 2 === 0) for (const n of chord) desk.note(pads, at, BAR * 2 - 1, n, 0.12, soft);
    for (const s of b % 2 ? [0, 7, 10] : [0, 10]) desk.kick(drums, at + s, kick, 0.75);
    for (const s of [4, 12]) desk.hit(drums, at + s, snare, 0.34);
    for (let s = 0; s < 16; s += 2) desk.hit(drums, at + s, s === 14 && b % 4 === 3 ? open : hat, s % 4 === 2 ? 0.2 : 0.11, 0.25);
    for (const [s, long, up] of [[0, 5, 0], [6, 2, 0], [10, 3, 0], [14, 1.5, b % 2 ? 7 : 12]] as const) {
      desk.note(bass, at + s, long, root - 12 + up, 0.42, round);
    }
  }
  for (const n of tune(1207, bars, between(60, [0, 2, 3, 5, 7, 9, 10], 67, 84), 0.42)) {
    // Half the time through it leaves the road to itself.
    if (n.at % (BAR * 8) < BAR * 6) desk.note(keys, n.at, n.long, n.midi, 0.17, bell, -0.2);
  }
  desk.echo(keys, 3, 0.45, 0.5);
  desk.duck(pads, 0.4);
  return desk.mix([drums, bass, pads, keys], 0.13);
}

/** Racing: a kick on every beat and a bass that gets out of its way. */
function race(desk: Desk): Bus {
  const { kick, snare, hat, open, high, low } = kit(desk.rate);
  const [drums, bass, pads, arps, lead] = [desk.bus(), desk.bus(), desk.bus(), desk.bus(), desk.bus()];
  // F sharp minor, a bar to a chord, and the last eight climb instead.
  const home = [[42, 61, 66, 69], [42, 61, 66, 69], [38, 62, 66, 69], [40, 59, 64, 68]];
  const climb = [[35, 59, 62, 66], [37, 61, 64, 68], [38, 62, 66, 69], [40, 64, 68, 71]];
  const bars = Array.from({ length: 24 }, (_, b) => (b < 16 ? home : climb)[b % 4]);
  const growl: Tone = { wave: 'saw', cutoff: 380, sweep: 1500, attack: 0.004, decay: 0.16, hold: 0.25, release: 0.04 };
  const wide: Tone = { wave: 'saw', cutoff: 1100, sweep: 900, attack: 0.02, decay: 0.8, hold: 0.5, release: 0.2, spread: 22 };
  const pluck: Tone = { wave: 'saw', cutoff: 700, sweep: 2600, attack: 0.003, decay: 0.13, hold: 0.05, release: 0.05 };
  const cry: Tone = { wave: 'square', cutoff: 1500, sweep: 1400, attack: 0.01, decay: 0.4, hold: 0.5, release: 0.12, spread: 9 };
  for (let b = 0; b < 24; b++) {
    const at = b * BAR;
    const [root, ...chord] = bars[b];
    const bridge = b >= 8 && b < 12;
    if (!bridge) for (let s = 0; s < 16; s += 4) desk.kick(drums, at + s, kick, 0.85);
    else desk.kick(drums, at, kick, 0.85);
    if (!bridge) for (const s of [4, 12]) desk.hit(drums, at + s, snare, 0.42);
    for (let s = 0; s < 16; s++) if (s % 4 !== 2) desk.hit(drums, at + s, hat, s % 2 ? 0.09 : 0.16, -0.25);
    for (let s = 2; s < 16; s += 4) desk.hit(drums, at + s, open, bridge ? 0.1 : 0.2, 0.2);
    if (b % 8 === 7 || b === 11) {
      [high, high, low, low].forEach((t, i) => desk.hit(drums, at + 12 + i, t, 0.5, 0.3 - i * 0.2));
    }
    for (let s = 0; s < 16; s++) {
      if (s % 4 === 0) continue;
      desk.note(bass, at + s, 0.85, root + (s % 8 === 7 ? 12 : 0), s % 4 === 2 ? 0.42 : 0.3, growl);
    }
    for (const n of chord) desk.note(pads, at, bridge ? 15 : 6, n, 0.1, wide);
    if (!bridge) for (const n of chord) desk.note(pads, at + 10, 3, n, 0.09, wide);
    const run = [0, 1, 2, 1, 0, 2, 1, 2];
    for (let s = 0; s < 16; s += 1) {
      if (s % 3 === 2 && !bridge) continue;
      desk.note(arps, at + s, 0.8, chord[run[s % 8]] + (s % 5 === 4 ? 24 : 12), 0.13, pluck, s % 2 ? 0.5 : -0.5);
    }
  }
  for (const n of tune(8821, bars, between(66, [0, 2, 3, 5, 7, 8, 10], 73, 88), 0.55)) {
    const bar = Math.floor(n.at / BAR);
    if ((bar >= 4 && bar < 8) || bar >= 14) desk.note(lead, n.at, n.long, n.midi, 0.13, cry, 0.1);
  }
  desk.echo(arps, 3, 0.4, 0.35);
  desk.echo(lead, 6, 0.35, 0.35);
  for (const bus of [bass, pads, arps]) desk.duck(bus, 0.55);
  return desk.mix([drums, bass, pads, arps, lead], 0.15);
}

/** Wanted: one note that will not let go, and the one a semitone over it. */
function pursuit(desk: Desk): Bus {
  const { kick, snare, hat, open, high, low } = kit(desk.rate);
  const [drums, bass, stabs, pulse, lead] = [desk.bus(), desk.bus(), desk.bus(), desk.bus(), desk.bus()];
  // E with a flat second: nothing resolves, which is the point of being chased.
  const roots = [40, 40, 41, 40, 40, 43, 41, 39];
  const bars = Array.from({ length: 24 }, (_, b) => {
    const r = roots[b % 8];
    return [r, r + 24, r + 27, r + 31];
  });
  const grind: Tone = { wave: 'saw', cutoff: 320, sweep: 1900, attack: 0.003, decay: 0.12, hold: 0.3, release: 0.03, spread: 12 };
  const stab: Tone = { wave: 'saw', cutoff: 900, sweep: 2400, attack: 0.006, decay: 0.3, hold: 0.15, release: 0.12, spread: 26 };
  const tick: Tone = { wave: 'square', cutoff: 1300, sweep: 900, attack: 0.002, decay: 0.07, hold: 0, release: 0.03 };
  const wail: Tone = { wave: 'saw', cutoff: 1300, sweep: 700, attack: 0.05, decay: 0.8, hold: 0.7, release: 0.25, spread: 14 };
  for (let b = 0; b < 24; b++) {
    const at = b * BAR;
    const [root, ...chord] = bars[b];
    const thin = b >= 16 && b < 20;
    for (const s of thin ? [0, 10] : b % 2 ? [0, 6, 10] : [0, 3, 10]) desk.kick(drums, at + s, kick, 0.85);
    for (const s of [4, 12]) desk.hit(drums, at + s, snare, thin ? 0.2 : 0.44);
    if (!thin) for (const s of [7, 9, 15]) desk.hit(drums, at + s, snare, 0.1);
    for (let s = 0; s < 16; s++) desk.hit(drums, at + s, s === 14 ? open : hat, s % 4 === 0 ? 0.19 : 0.1, 0.25);
    if (b % 4 === 3) [high, low, high, low, low].forEach((t, i) => desk.hit(drums, at + 11 + i, t, 0.45, i % 2 ? 0.4 : -0.4));
    for (let s = 0; s < 16; s++) {
      if (thin && s % 4 !== 0) continue;
      const up = s === 11 ? 1 : s === 6 ? 12 : 0;
      desk.note(bass, at + s, s % 2 ? 0.7 : 0.9, root + up, s % 4 === 0 ? 0.42 : 0.28, grind);
    }
    for (const s of b % 2 ? [0, 3] : [0, 3, 6]) {
      if (b % 8 < 4 && b < 8) break;
      for (const n of chord) desk.note(stabs, at + s, 1.6, n, 0.12, stab);
    }
    for (let s = 0; s < 16; s++) desk.note(pulse, at + s, 0.5, root + 36 + (s % 8 === 7 ? 1 : 0), s % 4 ? 0.06 : 0.11, tick, s % 2 ? 0.6 : -0.6);
    if (b % 4 === 0 && b >= 8) {
      desk.note(lead, at, 14, root + 36, 0.12, wail);
      desk.note(lead, at + 16, 14, root + 37, 0.12, wail);
    }
  }
  desk.echo(stabs, 3, 0.35, 0.3);
  desk.echo(lead, 4, 0.4, 0.3);
  for (const bus of [bass, stabs, lead]) desk.duck(bus, 0.45);
  return desk.mix([drums, bass, stabs, pulse, lead], 0.15);
}

const WRITTEN: Record<Track, (desk: Desk) => Bus> = { cruise, race, pursuit };

export interface Recording {
  rate: number;
  left: Samples;
  right: Samples;
}

export function compose(track: Track, rate = MUSIC_RATE): Recording {
  const { left, right } = WRITTEN[track](new Desk(rate, PIECES[track]));
  if (!Number.isFinite(peakOf(left) + peakOf(right))) throw new Error(`${track} came out as nonsense`);
  return { rate, left, right };
}
