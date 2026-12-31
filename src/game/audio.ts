import type { Heard, Source } from './sound/ears';
import { EARSHOT, SIREN_REACH, falloff } from './sound/ears';
import { Gearbox, rpmOf, voiceOf, type EngineVoice } from './sound/gears';
import { Jukebox } from './sound/jukebox';
import type { Made } from './sound/foley';
import { LOOP_NAMES, LOOP_RPM, SHOT_NAMES, soundNamed, type Samples, type ShotName } from './sound/synth';

/** One-shots allowed to overlap. Past this a pile-up is only a louder pile-up. */
const MOST_SHOTS = 14;
const SIRENS = 3;
const OTHERS = 4;

/** A loop that never stops, and the three things there are to turn on it. */
interface Voice {
  source: AudioBufferSourceNode;
  tone: BiquadFilterNode;
  gain: GainNode;
  pan: StereoPannerNode | null;
}

/** A voice lent to whichever car is near enough to be heard. */
interface Lent {
  voice: Voice;
  key: object | null;
}

function deviceContext(): BaseAudioContext | null {
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  return Ctor ? new Ctor() : null;
}

/** The speakers, rather than a rendering of them. */
const live = (ctx: BaseAudioContext): ctx is AudioContext => !('startRendering' in ctx);

/**
 * The game's sound, all of it synthesized (no asset files).
 *
 * `sound/ears.ts` says what there is to hear, `sound/gears.ts` what the engine
 * is doing and `sound/synth.ts` what each thing sounds like; this plays it.
 * Everything is null-guarded so audio never breaks the game.
 *
 * The voices are made once and turned up and down, never made per car: a
 * pursuit has cars arriving and leaving all the time, and a node made for each
 * is a leak waiting for a long evening. Only the one-shots come and go.
 *
 * WebAudio needs a user gesture to start, so {@link start} is called from a
 * keypress and is safe to call repeatedly. Tests and `tools/soundcheck.mjs`
 * hand in an offline context instead of the speakers.
 */
export class GameAudio {
  muted = false;
  /** The player's levels, 0..1 each (`settings.ts`). */
  private levels = { master: 1, effects: 1, music: 1 };
  /** Nothing at all, while the game is paused. */
  private hushed = false;

  private ctx: BaseAudioContext | null = null;
  private master: GainNode | null = null;
  /** The game itself, which a pause silences; a menu's own clicks are not on it. */
  private game: GainNode | null = null;
  /** Everything that is not music hangs off this one, and music off the next. */
  private effects: GainNode | null = null;
  private music: GainNode | null = null;
  private menus: GainNode | null = null;
  private echo: GainNode | null = null;
  private jukebox: Jukebox | null = null;

  private readonly box = new Gearbox();
  private voice: EngineVoice | null = null;
  private carId = '';
  private pulling: Voice | null = null;
  private coasting: Voice | null = null;
  private wind: Voice | null = null;
  private rain: Voice | null = null;
  private road: Voice | null = null;
  private grit: Voice | null = null;
  private squeal: Voice | null = null;
  private rush: Voice | null = null;
  private wails: Lent[] = [];
  private yelps: Voice[] = [];
  private others: Lent[] = [];

  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly made = new Map<string, Samples>();
  private playing = 0;
  /** The loops are made and running. Until then only one-shots can be heard. */
  private equipped = false;
  /** Makes the sounds off the page (`sound/foley.ts`), and goes when it has. */
  private foley: Worker | null = null;

  constructor(
    private readonly open: () => BaseAudioContext | null = deviceContext,
    private readonly records = (ctx: BaseAudioContext, to: AudioNode) => new Jukebox(ctx, to),
  ) {}

  start(): void {
    try {
      if (this.ctx) {
        if (this.ctx.state === 'suspended' && live(this.ctx)) void this.ctx.resume();
        return;
      }
      const ctx = this.open();
      if (!ctx) return;
      this.ctx = ctx;
      this.build(ctx);
      this.mix();
    } catch {
      this.ctx = null;
    }
  }

  /** One-shots sounding now. `tools/soundcheck.mjs` watches it come back to nothing. */
  get sounding(): number {
    return this.playing;
  }

  update(heard: Heard, dt: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const t = ctx.currentTime;
    this.mix();
    this.jukebox?.update(heard.track, heard.muffled, !heard.driving, dt);

    const on = heard.driving ? 1 : 0;
    if (this.equipped) this.engine(heard, dt, t, on);

    const { speed, squeal } = heard;
    const boost = heard.boosting ? on : 0;
    if (this.wind) this.turn(this.wind, t, on * speed ** 2 * 0.2, 1, 500 + 1900 * speed);
    if (this.rain) this.turn(this.rain, t, on * heard.rain * 0.14, 1);
    if (this.road) this.turn(this.road, t, on * (heard.spinning ? 0 : 1) * Math.min(1, speed * 3) * 0.2, 1, 130 + 260 * speed);
    if (this.grit) this.turn(this.grit, t, on * heard.grit * 0.5, 0.75 + 0.5 * speed);
    if (this.squeal) {
      // A flat tyre slaps instead of singing, low and all the time.
      const flat = heard.shredded && !heard.spinning ? Math.min(1, speed * 4) * 0.7 : 0;
      const loud = Math.max(squeal * 0.3, flat * 0.4);
      this.turn(this.squeal, t, on * loud, flat > squeal ? 0.34 : 0.9 + 0.2 * squeal);
    }
    if (this.rush) this.turn(this.rush, t, boost * 0.26, 1, 1500 + 1500 * speed);
    this.echo?.gain.setTargetAtTime(heard.tunnel ? on * 0.55 : 0, t, 0.2);

    this.around(heard.sources, t);
    for (const s of heard.shots) this.play(s.name, s.level, s.pan ?? 0);

    // Where there is no worker, one of these a frame until there are none left
    // to make, so that the first crash of the evening is not a dropped frame.
    if (this.foley) return;
    const next = SHOT_NAMES.find((name) => !this.buffers.has(`shot:${name}`));
    if (next) this.sound(next);
  }

  /** A press in a menu. Heard while the game under it is silent. */
  click(name: 'move' | 'pick' | 'back'): void {
    this.play(name, 0.5, 0, this.menus);
  }

  toggleMute(): void {
    this.muted = !this.muted;
    this.mix();
  }

  setLevels(levels: { master: number; effects: number; music: number }): void {
    this.levels = { master: levels.master, effects: levels.effects, music: levels.music };
    this.mix();
  }

  /**
   * Silence while the game is paused, and back again.
   *
   * Applied at once rather than on the next `update`: a hidden tab gets no
   * more frames, so an engine left for the frame loop to turn down would hum
   * behind whatever the player went to look at.
   */
  hush(on: boolean): void {
    this.hushed = on;
    this.mix();
  }

  private mix(): void {
    const { ctx, master, game, effects, music, menus, levels } = this;
    if (!ctx || !master || !game || !effects || !music || !menus) return;
    const t = ctx.currentTime;
    master.gain.setTargetAtTime(this.muted ? 0 : 0.9 * levels.master, t, 0.05);
    game.gain.setTargetAtTime(this.hushed ? 0 : 1, t, 0.05);
    effects.gain.setTargetAtTime(levels.effects, t, 0.05);
    menus.gain.setTargetAtTime(levels.effects, t, 0.05);
    music.gain.setTargetAtTime(levels.music, t, 0.05);
  }

  private build(ctx: BaseAudioContext): void {
    const gain = (value: number, to: AudioNode) => {
      const node = ctx.createGain();
      node.gain.value = value;
      node.connect(to);
      return node;
    };

    // The last word on loudness: a crash in a pursuit in a tunnel is four
    // loud things at once, and a sum past 1 is a crackle. The compressor leans
    // on it and the curve catches what gets by, bending where it would break.
    const clip = ctx.createWaveShaper();
    clip.curve = softClip();
    clip.connect(ctx.destination);
    const press = ctx.createDynamicsCompressor();
    press.threshold.value = -14;
    press.knee.value = 10;
    press.ratio.value = 6;
    press.attack.value = 0.004;
    press.release.value = 0.18;
    // The node turns its own output up to make good what it takes away, which
    // here would only be the quiet parts of a drive getting louder.
    const trim = gain(0.72, clip);
    press.connect(trim);

    const master = gain(0, press);
    this.master = master;
    this.game = gain(1, master);
    this.menus = gain(1, master);
    this.effects = gain(1, this.game);
    this.music = gain(1, this.game);

    this.jukebox = this.records(ctx, this.music);
    // An offline context renders from its first sample, so it cannot wait.
    if (live(ctx)) this.order(ctx);
    else this.equip();
  }

  /**
   * Have the sounds made off the page and start the loops when they are in,
   * a fraction of a second after the first key. Made here instead they were a
   * stutter at the moment the player first pulls away.
   */
  private order(ctx: BaseAudioContext): void {
    const finish = () => {
      this.foley?.terminate();
      this.foley = null;
      this.equip();
    };
    try {
      const foley = new Worker(new URL('./sound/foley.ts', import.meta.url), { type: 'module' });
      this.foley = foley;
      const due = new Set(SHOT_NAMES.map((name) => `shot:${name}`));
      foley.onmessage = ({ data }: MessageEvent<Made>) => {
        this.made.set(data.name, data.samples);
        if (data.name === LOOP_NAMES[LOOP_NAMES.length - 1]) this.equip();
        due.delete(data.name);
        if (due.size === 0) finish();
      };
      // Without it the page makes its own, as it used to.
      foley.onerror = finish;
      foley.postMessage(ctx.sampleRate);
    } catch {
      finish();
    }
  }

  /** Start everything that never stops. Once; whatever is not made yet is made here. */
  private equip(): void {
    const ctx = this.ctx;
    if (!ctx || this.equipped) return;
    this.equipped = true;

    // The tunnel is a send off the effects, closed in the open air.
    const room = ctx.createConvolver();
    room.normalize = false;
    const tail = ctx.createBuffer(2, Math.round(ctx.sampleRate * 1.6), ctx.sampleRate);
    tail.copyToChannel(this.samples('tunnel0'), 0);
    tail.copyToChannel(this.samples('tunnel1'), 1);
    room.buffer = tail;
    room.connect(this.game!);
    this.echo = ctx.createGain();
    this.echo.gain.value = 0;
    this.echo.connect(room);
    this.effects!.connect(this.echo);

    const noise = this.buffer('noise');
    this.wind = this.loop(noise, 'bandpass', 900, 0.5);
    this.rain = this.loop(noise, 'highpass', 3400, 0.5, 1.4);
    this.road = this.loop(noise, 'lowpass', 200, 0.8, 0.7);
    this.rush = this.loop(noise, 'bandpass', 2200, 0.8, 1.2);
    this.grit = this.loop(this.buffer('grit'), 'lowpass', 4200, 0.7);
    this.squeal = this.loop(this.buffer('squeal'), 'lowpass', 5200, 0.7);

    const wail = this.buffer('wail');
    const yelp = this.buffer('yelp');
    for (let i = 0; i < SIRENS; i++) {
      // Out of step with each other, or three cars are one loud car.
      const voice = this.loop(wail, 'lowpass', 3000, 0.7, 1, i * 1.37);
      this.wails.push({ voice, key: null });
      this.yelps.push(this.loop(yelp, 'lowpass', 3000, 0.7, 1, i * 0.41));
    }
    const four = this.buffer('engine4');
    for (let i = 0; i < OTHERS; i++) {
      this.others.push({ voice: this.loop(four, 'lowpass', 1200, 0.7, 1, i * 0.2), key: null });
    }
  }

  /** What the worker sent, or made on the spot if it has not. */
  private samples(name: string): Samples {
    const samples = this.made.get(name) ?? soundNamed(this.ctx!.sampleRate, name);
    this.made.delete(name);
    return samples;
  }

  private sound(name: ShotName): AudioBuffer {
    return this.buffer(`shot:${name}`);
  }

  private buffer(name: string): AudioBuffer {
    const ctx = this.ctx!;
    let buffer = this.buffers.get(name);
    if (!buffer) {
      const samples = this.samples(name);
      buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
      buffer.copyToChannel(samples, 0);
      this.buffers.set(name, buffer);
    }
    return buffer;
  }

  private loop(buffer: AudioBuffer, type: BiquadFilterType, hz: number, q: number, rate = 1, from = 0): Voice {
    const ctx = this.ctx!;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.playbackRate.value = rate;
    const tone = ctx.createBiquadFilter();
    tone.type = type;
    tone.frequency.value = hz;
    tone.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    // Missing from old Safari, where everything is simply in the middle.
    const pan = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
    source.connect(tone).connect(gain);
    if (pan) gain.connect(pan).connect(this.effects!);
    else gain.connect(this.effects!);
    source.start(0, from % buffer.duration);
    return { source, tone, gain, pan };
  }

  private drop(voice: Voice | null): void {
    if (!voice || !this.ctx) return;
    const { source, tone, gain, pan } = voice;
    const t = this.ctx.currentTime;
    gain.gain.setTargetAtTime(0, t, 0.03);
    source.onended = () => {
      for (const node of [source, tone, gain, pan]) node?.disconnect();
    };
    source.stop(t + 0.25);
  }

  private turn(voice: Voice, t: number, loud: number, rate: number, hz?: number, pan = 0): void {
    voice.gain.gain.setTargetAtTime(loud, t, 0.05);
    voice.source.playbackRate.setTargetAtTime(rate, t, 0.03);
    if (hz !== undefined) voice.tone.frequency.setTargetAtTime(hz, t, 0.05);
    voice.pan?.pan.setTargetAtTime(Math.max(-0.9, Math.min(0.9, pan)), t, 0.06);
  }

  private engine(heard: Heard, dt: number, t: number, on: number): void {
    if (heard.car.id !== this.carId || !this.voice) {
      this.carId = heard.car.id;
      const voice = voiceOf(heard.car);
      if (voice.cylinders !== this.voice?.cylinders) {
        this.drop(this.pulling);
        this.drop(this.coasting);
        const n = voice.cylinders;
        this.pulling = this.loop(
          n ? this.buffer(`engine${n}+`) : this.buffer('whine'),
          'lowpass', 1200, 0.9);
        this.coasting = n
          ? this.loop(this.buffer(`engine${n}`), 'lowpass', 900, 0.8)
          : null;
      }
      this.voice = voice;
      this.box.reset();
    }
    const voice = this.voice;
    const electric = voice.cylinders === 0;
    const box = this.box;
    box.step(dt, { pace: heard.pace, throttle: heard.throttle, spinning: heard.spinning }, electric);
    if (box.shifted === 1 && on) this.play('shift', 0.25);

    const { revs, load } = box;
    const rate = Math.max(0.02, rpmOf(voice, revs) / LOOP_RPM);
    const push = heard.boosting ? 1 : load;
    // Louder pulling than coasting and at the top than at the bottom, but
    // never by so much that cruising is silence with a car in it.
    const loud = electric ? Math.min(1, revs * 3) * 0.5 : 0.55 + 0.45 * revs;
    if (this.pulling) {
      const open = 500 + voice.bright * 1500 + revs * (1400 + voice.bright * 4200) * (0.4 + 0.6 * push);
      this.turn(this.pulling, t, on * loud * (electric ? 0.35 + 0.65 * push : push) * 0.42, rate, open);
    }
    if (this.coasting) this.turn(this.coasting, t, on * loud * (1 - push * 0.75) * 0.32, rate, 500 + 1100 * revs);
  }

  /** Lend the voices there are to the nearest cars that want one. */
  private around(sources: readonly Source[], t: number): void {
    const sirens = lend(this.wails, sources.filter((s) => s.kind === 'siren').slice(0, SIRENS));
    this.wails.forEach(({ voice }, i) => {
      const s = sirens[i];
      const yelp = this.yelps[i];
      if (!s) {
        voice.gain.gain.setTargetAtTime(0, t, 0.2);
        yelp.gain.gain.setTargetAtTime(0, t, 0.2);
        return;
      }
      // Three at once is the nearest one and some company, not three times it.
      const loud = falloff(s.distance, SIREN_REACH) * (s.key === sources.find((x) => x.kind === 'siren')?.key ? 0.62 : 0.26);
      const close = Math.max(0, Math.min(1, (70 - s.distance) / 30));
      const muffled = (900 + 3600 * falloff(s.distance, SIREN_REACH)) * (1 - 0.4 * s.behind);
      this.turn(voice, t, loud * (1 - close), s.doppler, muffled, s.pan);
      this.turn(yelp, t, loud * close, s.doppler, muffled, s.pan);
    });

    const cars = lend(this.others, sources.filter((s) => s.kind !== 'siren').slice(0, OTHERS));
    this.others.forEach(({ voice }, i) => {
      const s = cars[i];
      if (!s) {
        voice.gain.gain.setTargetAtTime(0, t, 0.15);
        return;
      }
      const racer = s.kind === 'racer';
      const loud = falloff(s.distance, EARSHOT * (racer ? 1.5 : 1)) * (racer ? 0.6 : 0.2 + 0.7 * s.pace);
      const rate = (racer ? 0.75 + 0.8 * ((s.pace * 4.3) % 1) : 0.4 + 1.1 * s.pace) * s.doppler;
      this.turn(voice, t, loud, rate, (racer ? 2200 : 1100) * (1 - 0.4 * s.behind), s.pan);
    });
  }

  private play(name: ShotName, loud: number, pan = 0, to: AudioNode | null = this.effects): void {
    const ctx = this.ctx;
    if (!ctx || !to || this.muted || this.playing >= MOST_SHOTS) return;
    // A context the browser has not let go yet has its clock stopped, and
    // everything asked of it would arrive together when it starts.
    if (live(ctx) && ctx.state !== 'running') return;
    try {
      const source = ctx.createBufferSource();
      source.buffer = this.sound(name);
      // No two crashes the same, and no two menu clicks different.
      if (to === this.effects) source.playbackRate.value = 0.95 + Math.random() * 0.1;
      const gain = ctx.createGain();
      gain.gain.value = Math.max(0, Math.min(1, loud)) * 0.8;
      const panner = pan !== 0 && typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
      source.connect(gain);
      if (panner) {
        panner.pan.value = Math.max(-0.9, Math.min(0.9, pan));
        gain.connect(panner).connect(to);
      } else gain.connect(to);
      this.playing++;
      source.onended = () => {
        this.playing--;
        source.disconnect();
        gain.disconnect();
        panner?.disconnect();
      };
      source.start();
    } catch {
      // A crash that fails to sound must never be a drive that stops.
    }
  }
}

/** Keep every voice with the car it has, and give the spare ones to the rest. */
function lend(voices: Lent[], wanted: Source[]): (Source | undefined)[] {
  const got = voices.map((v) => wanted.find((s) => s.key === v.key));
  const waiting = wanted.filter((s) => !got.includes(s));
  return voices.map((v, i) => {
    const s = got[i] ?? waiting.shift();
    v.key = s?.key ?? null;
    return s;
  });
}

/** Straight up to 0.7 and then bending over, never reaching 1. */
function softClip(): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(4097);
  for (let i = 0; i < curve.length; i++) {
    const x = (i / (curve.length - 1)) * 2 - 1;
    const over = Math.max(0, Math.abs(x) - 0.7);
    curve[i] = Math.sign(x) * (Math.min(0.7, Math.abs(x)) + 0.27 * Math.tanh(over / 0.27));
  }
  return curve;
}
