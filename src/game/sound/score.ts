/**
 * Which piece is playing, and why.
 *
 * Three of them and one question: is anybody racing you, or after you? Kept
 * apart from the playing of it so the answer can be tested, because the way
 * music goes wrong in a game is by changing its mind.
 */
export type Track = 'cruise' | 'race' | 'pursuit';
export const TRACKS: readonly Track[] = ['cruise', 'race', 'pursuit'];

export interface Situation {
  driving: boolean;
  /** An event with a start and a finish, countdown included. */
  racing: boolean;
  /** Running somebody down, or being run down by appointment. */
  hunting: boolean;
  police: 'clear' | 'pursuit' | 'cooldown';
}

/** How long it has to stay quiet before the music believes it. */
export const CALM = 4;

export function wanted(s: Situation): Track {
  if (!s.driving) return 'cruise';
  // A race with the police in it is still the race: the finish line is what
  // the driver is thinking about, and the sirens say the rest.
  if (s.racing) return 'race';
  if (s.hunting || s.police !== 'clear') return 'pursuit';
  return 'cruise';
}

export class Score {
  track: Track = 'cruise';
  /** Heard through a wall: they have lost you, and are looking. */
  muffled = false;
  private calm = 0;

  step(dt: number, s: Situation): void {
    const want = wanted(s);
    this.muffled = want === 'pursuit' && !s.hunting && s.police === 'cooldown';
    if (want !== 'cruise' || !s.driving) {
      this.track = want;
      this.calm = 0;
      return;
    }
    // Up at once and down slowly: a pursuit that ends and starts again round
    // the next corner was one pursuit.
    this.calm += dt;
    if (this.calm >= CALM) this.track = 'cruise';
  }
}
