// The half of `soundcheck.mjs` that runs in the browser: scripts of things to
// hear, and the game's own `GameAudio` playing them into an offline context.
import { GameAudio } from '/src/game/audio.ts';
import { compose, secondsOf } from '/src/game/sound/compose.ts';
import { Jukebox } from '/src/game/sound/jukebox.ts';
import { impactShot } from '/src/game/sound/ears.ts';
import { Gearbox, rpmOf, voiceOf } from '/src/game/sound/gears.ts';
import { SHOT_NAMES } from '/src/game/sound/synth.ts';
import { CARS, carById } from '/src/game/cars.ts';

export const RATE = 44100;
const STEP = 1 / 60;

/** A quiet car, standing still. Scripts change what they need to. */
export const still = (over = {}) => ({
  driving: true, car: CARS[0], pace: 0, speed: 0, throttle: 0, spinning: false, boosting: false,
  squeal: 0, rain: 0, grit: 0, shredded: false, tunnel: false, sources: [], shots: [], track: 'cruise', muffled: false, ...over,
});

const composed = new Map();
/** The real one, written on the page and before it is asked for: a rendering does not wait for a worker. */
function piece(track) {
  if (!composed.has(track)) composed.set(track, compose(track));
  return composed.get(track);
}

function studio(seconds) {
  const ctx = new OfflineAudioContext(2, Math.round(seconds * RATE), RATE);
  let jukebox;
  const audio = new GameAudio(() => ctx, (c, to) => (jukebox = new Jukebox(c, to, (track) => Promise.resolve(piece(track)))));
  return { ctx, audio, pieces: () => jukebox.sounding };
}

/** Play `script(t, dt)`, a `Heard` for each moment, and hand back both ears. */
export async function render(seconds, script, { each, levels = { master: 1, effects: 1, music: 0 } } = {}) {
  const { ctx, audio, pieces } = studio(seconds);
  audio.start();
  // The effects by themselves unless a script asks: they are measured alone.
  audio.setLevels(levels);
  let frame = 0;
  let most = 0;
  const tick = () => {
    const t = frame * STEP;
    each?.(audio, t);
    audio.update(script(t, STEP), STEP);
    most = Math.max(most, audio.sounding);
    frame++;
    const next = frame * STEP;
    if (next < seconds - 0.01) void ctx.suspend(next).then(() => { tick(); void ctx.resume(); });
  };
  tick();
  const out = await ctx.startRendering();
  // `onended` arrives as an event, after the samples do.
  await new Promise((done) => setTimeout(done, 200));
  return { left: out.getChannelData(0), right: out.getChannelData(1), sounding: audio.sounding, most, pieces: pieces() };
}

/** Every one-shot by itself, at the level the game asks for a loud one. */
export async function shots() {
  const out = {};
  for (const name of SHOT_NAMES) {
    const x = await render(1, (t) => still({ driving: false, shots: t === 0.5 ? [{ name, level: 1 }] : [] }));
    out[name] = { peak: stats(x, 0.5).peak, rms: stats(x, 0.5, 0.7).rms };
  }
  return out;
}

export function stats({ left, right }, from = 0, to = left.length / RATE) {
  let peak = 0;
  let sum = 0;
  let bad = 0;
  let step = 0;
  const a = Math.round(from * RATE);
  const b = Math.min(left.length, Math.round(to * RATE));
  for (let i = a; i < b; i++) {
    for (const x of [left, right]) {
      if (!Number.isFinite(x[i])) bad++;
      peak = Math.max(peak, Math.abs(x[i]));
      sum += x[i] * x[i];
      if (i > a) step = Math.max(step, Math.abs(x[i] - x[i - 1]));
    }
  }
  return { peak, rms: Math.sqrt(sum / Math.max(1, 2 * (b - a))), bad, step };
}

/** 16-bit stereo WAV, as base64 because that is what gets out of a page. */
export function wav({ left, right }) {
  const data = new DataView(new ArrayBuffer(44 + left.length * 4));
  const text = (at, s) => [...s].forEach((c, i) => data.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF'); data.setUint32(4, 36 + left.length * 4, true); text(8, 'WAVEfmt ');
  data.setUint32(16, 16, true); data.setUint16(20, 1, true); data.setUint16(22, 2, true);
  data.setUint32(24, RATE, true); data.setUint32(28, RATE * 4, true);
  data.setUint16(32, 4, true); data.setUint16(34, 16, true);
  text(36, 'data'); data.setUint32(40, left.length * 4, true);
  for (let i = 0; i < left.length; i++) {
    data.setInt16(44 + i * 4, Math.max(-1, Math.min(1, left[i])) * 32767, true);
    data.setInt16(46 + i * 4, Math.max(-1, Math.min(1, right[i])) * 32767, true);
  }
  const bytes = new Uint8Array(data.buffer);
  let out = '';
  for (let i = 0; i < bytes.length; i += 32768) out += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(out);
}

const at = (pace, throttle = 1, over = {}) => still({ pace, speed: Math.min(1, pace), throttle, ...over });
const source = (kind, distance, pan, over = {}) => ({ key: SOURCE[kind], kind, distance, pan, behind: 0, doppler: 1, pace: 0.4, ...over });
const SOURCE = { siren: {}, traffic: {}, racer: {} };
/** Something going by from `d` metres behind to `d` ahead over `over` seconds. */
const pass = (kind, u, d, pan) => {
  const x = (u - 0.5) * 2;
  return source(kind, Math.hypot(x * d, 4), pan * (1 - Math.abs(x)) + pan * 0.2, { behind: x < 0 ? -x : 0, doppler: 1 - 0.09 * Math.tanh(x * 6), pace: 0.5 });
};

/** The demo: [label, seconds, script(t in the part, u 0..1 through it, once)]. */
export const DEMO = [
  ['Engine at idle (the starter, a six)', 2.5, () => at(0, 0)],
  ['Flat out through the gears', 11, (t) => at(1 - Math.exp(-t / 4.2))],
  ['Off the throttle and braking, tyres scrubbing', 4, (t) => at(0.93 - t * 0.2, 0, { squeal: t > 0.8 && t < 3 ? 0.35 : 0 })],
  ['A held corner, then a drift', 5, (t) => at(0.45, 0.8, { squeal: t < 2 ? 0.45 : t < 4 ? 0.95 : 0 })],
  ['Burnout', 2.5, () => at(0, 1, { spinning: true, squeal: 0.9 })],
  ['Nitrous', 4, (t, u, once) => at(0.5 + t * 0.13, 1, { boosting: t < 3, shots: once(0) ? [{ name: 'nitro', level: 0.9 }] : [] })],
  ['Knock, crash, wreck', 5.5, (t, u, once) => at(0.35, 0.3, { shots: once(0.5) ? [impactShot(0.08)] : once(1.7) ? [impactShot(0.4)] : once(3.2) ? [impactShot(1)] : [] })],
  ['Through a gate, cafe tables, a wooden shelter', 5, (t, u, once) => at(0.4, 0.6, { shots: once(0.3) ? [{ name: 'metal', level: 0.9 }] : once(1.9) ? [{ name: 'glass', level: 0.9 }] : once(3.4) ? [{ name: 'wood', level: 0.9 }] : [] })],
  ['A jump and the landing', 3, (t, u, once) => at(0.6, 1, { spinning: t > 0.5 && t < 1.8, shots: once(1.8) ? [{ name: 'landing', level: 0.8 }] : [] })],
  ['Spikes, then driving on the rims', 3.5, (t, u, once) => at(0.35, 0.6, { shredded: t > 0.5, shots: once(0.5) ? [{ name: 'pop', level: 1 }] : [] })],
  ['Off the road', 3, () => at(0.3, 0.6, { grit: 0.8 })],
  ['Traffic going by on the left, then the right', 5, (t) => at(0.3, 0.3, { sources: [t < 2.5 ? pass('traffic', t / 2.5, 60, -1) : pass('traffic', t / 2.5 - 1, 60, 1)] })],
  ['A siren from far behind, onto the bumper, and past', 9, (t, u) => at(0.5, 0.6, { sources: [pass('siren', u < 0.75 ? u / 1.5 : 0.5 + (u - 0.75) * 2, 260, 0.8)] })],
  ['A tunnel, flat out', 4.5, (t) => at(0.6 + t * 0.03, 1, { tunnel: t < 3.8 })],
  ['Other engines: V8, exotic, featherweight, electric', 12, (t) => {
    const car = ['ridgeback', 'nightfall', 'kite', 'current'][Math.min(3, Math.floor(t / 3))];
    return at(0.12 + 0.12 * (t % 3), 1, { car: carById(car) });
  }],
  ['Lights, checkpoint, win, busted, escaped', 9, (t, u, once) => at(0, 0, { shots: once(0.2) || once(1) || once(1.8) ? [{ name: 'count', level: 0.8 }] : once(2.6) ? [{ name: 'go', level: 0.8 }] : once(3.8) ? [{ name: 'gate', level: 0.7 }] : once(4.6) ? [{ name: 'won', level: 0.8 }] : once(6.2) ? [{ name: 'busted', level: 0.9 }] : once(7.7) ? [{ name: 'escaped', level: 0.8 }] : [] })],
];
export const DEMO_SECONDS = DEMO.reduce((n, [, s]) => n + s, 0);

export function demo() {
  return (t) => {
    let from = 0;
    for (const [, seconds, script] of DEMO) {
      const mine = t - from;
      if (mine < seconds - 1e-6) return script(mine, mine / seconds, (when) => mine >= when && mine - STEP < when);
      from += seconds;
    }
    return still();
  };
}

/** The strongest note within a quarter either side of `hz`: a scan, one bin at a time. */
function strongest(x, from, seconds, hz) {
  const a = Math.round(from * RATE);
  const n = Math.round(seconds * RATE);
  let best = 0;
  let found = 0;
  for (let f = hz * 0.75; f <= hz * 1.3; f += hz * 0.004) {
    let re = 0;
    let im = 0;
    for (let i = 0; i < n; i++) {
      const window = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n);
      re += x[a + i] * window * Math.cos((2 * Math.PI * f * i) / RATE);
      im += x[a + i] * window * Math.sin((2 * Math.PI * f * i) / RATE);
    }
    const power = re * re + im * im;
    if (power > best) [best, found] = [power, f];
  }
  return found;
}

/** Hold a car at a speed and find its firing note, against what the gearbox says it is. */
export async function pitch(id, pace) {
  const car = carById(id);
  const voice = voiceOf(car);
  const box = new Gearbox();
  const heard = await render(2.5, () => {
    box.step(STEP, { pace, throttle: 1, spinning: false });
    // The road and the wind are not what is being measured.
    return still({ car, pace, throttle: 1 });
  });
  const rpm = rpmOf(voice, box.revs);
  const want = (rpm / 120) * voice.cylinders;
  return { car: id, pace, gear: box.gear + 1, rpm: Math.round(rpm), want, got: strongest(heard.left, 1.6, 0.6, want) };
}

const MUSIC = { master: 1, effects: 0, music: 1 };

/** One piece through once and a little way round again, as the game plays it. */
export const loop = (track) => render(secondsOf(track) + 6, () => still({ track }), { levels: MUSIC });
export { secondsOf };

/** Cruise, wanted, hidden, racing and home, with the engine off. */
export const changes = () => render(32, (t) => still({
  track: t < 6 ? 'cruise' : t < 16 ? 'pursuit' : t < 24 ? 'race' : 'cruise', muffled: t >= 11 && t < 16,
}), { levels: MUSIC });

/** Everything at once, for the balance between the two. */
export const together = (levels) => render(8, (t) => still({ pace: 0.6, speed: 0.6, throttle: 1, track: 'race' }), { levels });
