import { controlName, using } from './controls';
import {
  LESSON_DRIVE_FRAC,
  LESSON_DRIVE_TIME,
  LESSON_GAP,
  LESSON_NITRO_TIME,
  LESSON_PATIENCE,
} from './constants';

/**
 * The first minutes, a line at a time.
 *
 * A friend with a link has nobody beside them, so a brand-new save is told four
 * things: how to drive, the nitrous, the map, and how to get into an event.
 * Each line goes when the thing in it has been *done* - that is the only proof
 * it was read - or after `LESSON_PATIENCE`, because a line that never leaves is
 * a nag. Done is for good: it is saved, and never said again.
 *
 * Watched rather than told, like the story (`story.ts`), and separate from it:
 * the story is about the city and can be missed, and this is about the keys.
 * Nothing here stops the world or takes a control away.
 */
export type LessonId = 'drive' | 'nitro' | 'map' | 'event';

export const LESSONS: readonly LessonId[] = ['drive', 'nitro', 'map', 'event'];

/** What the world looks like this step, as far as a lesson cares. */
export interface LessonSnapshot {
  /** 0..1 of top speed. */
  speedFrac: number;
  steering: boolean;
  boosting: boolean;
  /** Somewhere has been picked, and the line on the road leads to it. */
  guided: boolean;
  /** That line starts behind the car. */
  lineBehind: boolean;
  /** Parked where ENTER starts an event. */
  atStart: boolean;
  /** In an event, or lining up for one. */
  racing: boolean;
  /** Something louder is going on: a chase, a bust, the river. */
  busy: boolean;
}

export class Lessons {
  /** Only the front door turns this on, so tools and playtests see no lessons. */
  on = false;
  readonly done = new Set<LessonId>();
  /** Set when `done` grows, for whoever keeps the save. They clear it. */
  changed = false;
  /** The lesson on screen, if any. */
  current: LessonId | null = null;

  private driven = 0;
  private steered = false;
  private boosted = 0;
  /** A menu is over the line, so it is not being read and its time waits. */
  covered = false;
  private mapOpen = false;
  private shown = 0;
  private quiet = 0;
  private now: LessonSnapshot | null = null;

  load(done: readonly string[]): void {
    for (const id of LESSONS) if (done.includes(id)) this.done.add(id);
  }

  /** The map is the view's, not the sim's, so the view says when it is up. */
  map(open: boolean): void {
    // On the way out rather than on the way in: the map covers the whole
    // screen, and the next line should not arrive underneath it.
    if (this.on && this.mapOpen && !open) this.finish('map');
    this.mapOpen = open;
  }

  /** Enough of this. Every line, for good. */
  skip(): void {
    if (this.current) for (const id of LESSONS) this.finish(id);
  }

  update(dt: number, now: LessonSnapshot): void {
    if (!this.on) return;
    this.now = now;

    // Doing a thing counts whether or not its line is up: somebody who finds
    // the nitrous on their own does not need telling about it afterwards.
    if (now.speedFrac > LESSON_DRIVE_FRAC) this.driven += dt;
    if (now.steering) this.steered = true;
    if (now.boosting) this.boosted += dt;
    if (this.driven >= LESSON_DRIVE_TIME && this.steered) this.finish('drive');
    if (this.boosted >= LESSON_NITRO_TIME) this.finish('nitro');
    if (now.racing) this.finish('event');

    this.quiet += dt;
    const next = LESSONS.find((id) => !this.done.has(id)) ?? null;
    // The nitrous is explained on the move, where it can be tried.
    const waiting = next === 'nitro' && now.speedFrac <= LESSON_DRIVE_FRAC && this.current !== 'nitro';
    if (!next || now.busy || now.racing || waiting) {
      this.current = null;
      return;
    }
    if (this.current !== next) {
      if (this.quiet < LESSON_GAP) return;
      this.current = next;
    }
    if (!this.covered && !this.mapOpen) this.shown += dt;
    if (this.shown >= LESSON_PATIENCE) this.finish(next);
  }

  /** The line to show, in the words of whatever is being played with. */
  text(): string | null {
    const touch = using.device === 'touch';
    const pad = using.device === 'pad';
    switch (this.current) {
      case 'drive':
        if (pad) return 'Right trigger to go, left trigger to brake, left stick to steer.';
        return touch
          ? 'Right thumb to go and brake, left thumb to steer.'
          : 'W or UP to go, S or DOWN to brake, A and D or the arrows to steer.';
      case 'nitro':
        return `Hold ${controlName('nitro')} for nitrous. Near misses, drifts and jumps refill it.`;
      case 'map':
        return `Hold ${controlName('map')} for the map: events, repairs and what every mark means.`;
      case 'event':
        if (this.now?.atStart) {
          return `This is a start line. ${controlName('confirm')} begins the event, or just drive on.`;
        }
        if (this.now?.guided && this.now.lineBehind) return 'The line to the event starts behind you. Turn round.';
        if (this.now?.guided) return 'Follow the line on the road. It ends where the event starts.';
        if (pad) return 'D-pad right, then RACES: pick an event and set it as the destination. A line leads you there.';
        return touch
          ? 'MENU, then RACES: pick an event and set it as the destination. A line leads you there.'
          : 'Press L for the menu, L again for RACES, pick with I and K, then L twice. A line leads you there.';
      default:
        return null;
    }
  }

  private finish(id: LessonId): void {
    if (this.done.has(id)) return;
    this.done.add(id);
    this.changed = true;
    if (this.current === id) this.current = null;
    this.shown = 0;
    this.quiet = 0;
  }
}
