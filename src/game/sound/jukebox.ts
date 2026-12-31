import type { Recording } from './compose';
import { TRACKS, type Track } from './score';

/** Loudest a piece plays, under the player's own level. Below the engine, not over it. */
const LOUD: Record<Track, number> = { cruise: 0.42, race: 0.5, pursuit: 0.5 };
/** The title has nothing else in it, so it is turned down rather than up. */
const AT_TITLE = 0.8;
/** How quickly one gives way to another, as `setTargetAtTime` counts it. */
const FADE = 0.45;
/** Seconds of silence after which a piece is put away, to begin again next time. */
const PUT_AWAY = 6;

interface Playing {
  source: AudioBufferSourceNode;
  gain: GainNode;
  quiet: number;
}

type Composer = (track: Track) => Promise<Recording>;

/** Ask the worker for the pieces one at a time, and let it go after the last. */
function offThePage(): Composer {
  let worker: Worker | null = null;
  const waiting = new Map<Track, { done: (r: Recording) => void; failed: (e: unknown) => void }>();
  const close = () => {
    worker?.terminate();
    worker = null;
  };
  return (track) =>
    new Promise((done, failed) => {
      waiting.set(track, { done, failed });
      if (!worker) {
        worker = new Worker(new URL('./composer.ts', import.meta.url), { type: 'module' });
        worker.onmessage = ({ data }: MessageEvent<Recording & { track: Track }>) => {
          waiting.get(data.track)?.done(data);
          waiting.delete(data.track);
          if (waiting.size === 0) close();
        };
        worker.onerror = (e) => {
          for (const w of waiting.values()) w.failed(e);
          waiting.clear();
          close();
        };
      }
      worker.postMessage(track);
    });
}

/**
 * Plays whichever piece `score.ts` asks for, and fades between them.
 *
 * Only what is sounding has a node. A pursuit starts at its first bar because
 * its last outing was put away, and one that restarts within a few seconds
 * carries on from where it was.
 */
export class Jukebox {
  private readonly pieces = new Map<Track, AudioBuffer>();
  private readonly playing = new Map<Track, Playing>();
  private readonly wall: BiquadFilterNode;

  constructor(
    private readonly ctx: BaseAudioContext,
    to: AudioNode,
    compose: Composer = offThePage(),
  ) {
    this.wall = ctx.createBiquadFilter();
    this.wall.type = 'lowpass';
    this.wall.frequency.value = 16000;
    this.wall.connect(to);
    // All of them now, the one the title wants first: a pursuit that has to
    // wait for its music has it when it is over.
    for (const track of TRACKS) {
      compose(track)
        .then(({ rate, left, right }) => {
          const buffer = ctx.createBuffer(2, left.length, rate);
          buffer.copyToChannel(left, 0);
          buffer.copyToChannel(right, 1);
          this.pieces.set(track, buffer);
        })
        // Without its music the game is a game without music.
        .catch(() => undefined);
    }
  }

  /** How many pieces have a node, for `tools/soundcheck.mjs`. */
  get sounding(): number {
    return this.playing.size;
  }

  update(want: Track, muffled: boolean, title: boolean, dt: number): void {
    const t = this.ctx.currentTime;
    this.wall.frequency.setTargetAtTime(muffled ? 700 : 16000, t, 0.4);
    if (!this.playing.has(want)) this.begin(want);
    for (const [track, p] of this.playing) {
      const on = track === want;
      p.gain.gain.setTargetAtTime(on ? LOUD[track] * (title ? AT_TITLE : 1) : 0, t, FADE);
      p.quiet = on ? 0 : p.quiet + dt;
      if (p.quiet < PUT_AWAY) continue;
      p.source.stop();
      p.source.disconnect();
      p.gain.disconnect();
      this.playing.delete(track);
    }
  }

  private begin(track: Track): void {
    const buffer = this.pieces.get(track);
    if (!buffer) return;
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const gain = this.ctx.createGain();
    gain.gain.value = 0;
    source.connect(gain).connect(this.wall);
    source.start();
    this.playing.set(track, { source, gain, quiet: 0 });
  }
}
