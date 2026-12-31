/**
 * Quality levels (alpha, E).
 *
 * `high` is the signed-off look and must stay it: change the look there, then
 * decide what the lower levels can afford. The numbers behind the choices, and
 * how to measure them again, are in docs/research/quality-levels.md.
 */
export type QualityLevel = 'low' | 'medium' | 'high';
export type Quality = 'auto' | QualityLevel;

export interface QualitySpec {
  /** The most device pixels per CSS pixel, whatever the screen offers. */
  pixelRatio: number;
  /** Multisampling of the scene: 0 or 4. */
  samples: number;
  /** Side of the sun's shadow map in texels. */
  shadowMap: number;
  /**
   * Draw the shadow map only when the view has moved on, not every frame.
   * Only things that stand still can cast into it, so cars lose their shadow;
   * the streets keep theirs, and without them they are lit all wrong.
   */
  shadowsHeld: boolean;
  ao: boolean;
  bloom: boolean;
  /** Metres to the far end of the haze at street level. */
  fogFar: number;
  /** Metres past which buildings and props are not drawn. */
  reach: number;
}

export const QUALITY: Record<QualityLevel, QualitySpec> = {
  high: { pixelRatio: 2, samples: 4, shadowMap: 4096, shadowsHeld: false, ao: true, bloom: true, fogFar: 2000, reach: Infinity },
  medium: { pixelRatio: 1.25, samples: 4, shadowMap: 2048, shadowsHeld: false, ao: true, bloom: true, fogFar: 1600, reach: 1600 },
  low: { pixelRatio: 0.75, samples: 0, shadowMap: 2048, shadowsHeld: true, ao: false, bloom: true, fogFar: 900, reach: 900 },
};

/**
 * A first guess from the graphics chip's own name.
 *
 * Only a guess: `Governor` corrects it when it is too high. An unknown or
 * hidden name gets medium. Software renderers and older integrated chips
 * start at low, because the first seconds are what a tester remembers.
 */
export function guessQuality(gpu: string): QualityLevel {
  const name = gpu.toLowerCase();
  if (/swiftshader|llvmpipe|software|basic render/.test(name)) return 'low';
  if (/\b(rtx|gtx|quadro)\b|geforce|radeon(\(tm\))? (rx|pro)\b|\barc(\(tm\))? [ab]\d/.test(name)) return 'high';
  if (/apple m\d/.test(name)) return 'high';
  if (/intel|mali|adreno|powervr|radeon/.test(name)) return 'low';
  return 'medium';
}

/** Below this many frames a second, for `SLOW_WINDOWS` in a row, a level is too much. */
export const SLOW_FPS = 40;
const WINDOW = 2;
const SLOW_WINDOWS = 2;
/** Loading, compiling and a level's own change are not the level's speed. */
const SETTLE = 4;

/**
 * Steps `auto` down when frames are slow, and never back up: a level that
 * flickers between two looks is worse than either.
 */
export class Governor {
  private settle = SETTLE;
  private time = 0;
  private frames = 0;
  private slow = 0;

  constructor(public level: QualityLevel) {}

  /** Tell it how long a frame took, in seconds. True when the level dropped. */
  frame(seconds: number): boolean {
    // A hidden tab, a breakpoint or a load: not a frame.
    if (seconds > 0.5) {
      this.settle = Math.max(this.settle, 1);
      this.time = this.frames = this.slow = 0;
      return false;
    }
    if (this.settle > 0) {
      this.settle -= seconds;
      return false;
    }
    this.time += seconds;
    this.frames++;
    if (this.time < WINDOW) return false;
    this.slow = this.frames / this.time < SLOW_FPS ? this.slow + 1 : 0;
    this.time = this.frames = 0;
    if (this.slow < SLOW_WINDOWS || this.level === 'low') return false;
    this.level = this.level === 'high' ? 'medium' : 'low';
    this.settle = SETTLE;
    this.slow = 0;
    return true;
  }
}
