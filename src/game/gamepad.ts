import { PAD_DEAD_ZONE, PAD_REPEAT_FIRST, PAD_REPEAT_NEXT, PAD_STEER_CURVE, PAD_TRIGGER_DEAD } from './constants';
import type { ControlId } from './touch';
import type { MenuAction } from './menu';

/**
 * A gamepad, read once a frame.
 *
 * Not a second control path: `pressed` answers the same question the keyboard
 * and the touch layer do, under the same names, and `cityview.ts` asks all
 * three at once. The only things it adds are the two a key cannot say - how
 * far the stick is over and how hard a trigger is squeezed.
 *
 * It is handed the pads rather than going and getting them, so a test can be
 * a pad. Only the browser's "standard" layout is read: without it button 0 can
 * be anything, and a throttle that is really a brake is worse than no pad.
 */

/** The parts of the browser's `Gamepad` this reads. */
export interface PadLike {
  readonly id: string;
  readonly index: number;
  readonly connected: boolean;
  readonly mapping: string;
  readonly axes: readonly number[];
  readonly buttons: readonly { readonly pressed: boolean; readonly value: number }[];
}

const LEFT_TRIGGER = 6;
const RIGHT_TRIGGER = 7;
const DPAD: Record<'up' | 'down' | 'left' | 'right', number> = { up: 12, down: 13, left: 14, right: 15 };
const SELECT = 0;
const BACK = 1;
/** Start, or whatever this maker calls it. */
const PAUSE = 9;

/** Which buttons mean which control. Numbers are places on the pad, not letters. */
const BUTTONS: Partial<Record<ControlId, readonly number[]>> = {
  nitro: [0, 5],
  look: [1],
  confirm: [2],
  map: [3],
  skip: [11],
  // The Quick Menu was made for a D-pad (#420) and here it gets one.
  'quick:in': [DPAD.right],
  'quick:out': [DPAD.left],
  'quick:up': [DPAD.up],
  'quick:down': [DPAD.down],
};

/** A stick's reading with the slack round its middle taken out, and the rest finer near it. */
export function stick(value: number): number {
  const over = (Math.abs(value) - PAD_DEAD_ZONE) / (0.95 - PAD_DEAD_ZONE);
  if (!(over > 0)) return 0; // also catches NaN, which some drivers report
  return Math.sign(value) * Math.min(1, over) ** PAD_STEER_CURVE;
}

/** The same for a trigger, straight rather than curved. */
export function trigger(value: number): number {
  const over = (value - PAD_TRIGGER_DEAD) / (0.95 - PAD_TRIGGER_DEAD);
  return over > 0 ? Math.min(1, over) : 0;
}

interface Snapshot {
  down: ReadonlySet<number>;
  /** The left stick is well off centre. */
  over: boolean;
}

function look(pad: PadLike): Snapshot {
  const down = new Set<number>();
  pad.buttons.forEach((b, i) => {
    // A trigger is a button that can be half pressed, and half is a press.
    if (i === LEFT_TRIGGER || i === RIGHT_TRIGGER ? b.value > 0.5 : b.pressed) down.add(i);
  });
  return { down, over: Math.hypot(pad.axes[0] ?? 0, pad.axes[1] ?? 0) > 0.5 };
}

type Direction = 'up' | 'down' | 'left' | 'right';

export class PadReader {
  /** -1 hard left to 1 hard right. */
  steer = 0;
  throttle = 0;
  brake = 0;
  /** Something on a pad was pressed or pushed since the last read. */
  touched = false;
  /** The pad in use went away since the last read. */
  lost = false;
  /** The maker's name for it, for the labels. */
  id = '';

  /** The pad being played on, as the browser numbers them: whichever was touched last, or -1. */
  index = -1;
  /** What each pad was doing last time, to tell a press from a hold. */
  private before = new Map<number, Snapshot>();
  private down: ReadonlySet<number> = new Set();
  private readonly tapped = new Set<number>();
  /** Held through a change of screen, and nothing until they are let go. */
  private readonly stale = new Set<number>();
  private direction: Direction | null = null;
  private directionStale = false;
  private repeatAt = Infinity;
  private moved: Direction | null = null;

  /** Take a reading. `now` is in seconds and only ever compared with itself. */
  read(pads: readonly (PadLike | null)[], now: number): void {
    this.touched = false;
    this.lost = false;
    this.tapped.clear();
    this.moved = null;

    const seen = new Map<number, Snapshot>();
    for (const pad of pads) {
      if (!pad?.connected || pad.mapping !== 'standard') continue;
      const snapshot = look(pad);
      const was = this.before.get(pad.index);
      seen.set(pad.index, snapshot);
      const press = [...snapshot.down].some((i) => !was?.down.has(i));
      // A stick already over when the pad turns up is a stick that is stuck,
      // or something that only claims to be a gamepad.
      if (!press && !(snapshot.over && was && !was.over)) continue;
      this.touched = true;
      if (pad.index !== this.index) this.stale.clear();
      this.index = pad.index;
    }
    const was = this.before.get(this.index)?.down;
    this.before = seen;

    const pad = pads.find((p) => p?.index === this.index);
    const snapshot = seen.get(this.index);
    if (!pad || !snapshot) {
      this.lost = this.index !== -1;
      this.index = -1;
      this.steer = this.throttle = this.brake = 0;
      this.down = new Set();
      this.stale.clear();
      this.direction = null;
      return;
    }

    this.id = pad.id;
    this.down = snapshot.down;
    for (const i of this.down) if (!was?.has(i)) this.tapped.add(i);
    for (const i of [...this.stale]) if (!this.down.has(i)) this.stale.delete(i);
    this.steer = stick(pad.axes[0] ?? 0);
    this.throttle = trigger(pad.buttons[RIGHT_TRIGGER]?.value ?? 0);
    this.brake = trigger(pad.buttons[LEFT_TRIGGER]?.value ?? 0);
    this.point(pad, now);
  }

  /** Is this control held? The same question, by the same names, as `TouchControls.pressed`. */
  pressed(id: ControlId): boolean {
    if (id === 'left') return this.steer < 0;
    if (id === 'right') return this.steer > 0;
    if (id === 'up') return this.throttle > 0;
    if (id === 'down') return this.brake > 0;
    return (BUTTONS[id] ?? []).some((i) => this.down.has(i) && !this.stale.has(i));
  }

  /** What this read means to a menu, if anything. */
  get action(): MenuAction | null {
    if (this.tapped.has(SELECT)) return 'select';
    if (this.tapped.has(BACK)) return 'back';
    return this.moved;
  }

  /** The pause button, on the read it went down. */
  get pause(): boolean {
    return this.tapped.has(PAUSE);
  }

  /**
   * Whatever is held now is not a press of anything until it is let go: the A
   * that picked Resume must not light the nitrous. The stick and the triggers
   * are left alone, because a foot already down on the throttle means it.
   */
  forget(): void {
    for (const i of this.down) this.stale.add(i);
    this.tapped.clear();
    this.moved = null;
    this.directionStale = this.direction !== null;
  }

  /** The D-pad, or the stick as one, with a repeat while it is held over. */
  private point(pad: PadLike, now: number): void {
    const x = pad.axes[0] ?? 0;
    const y = pad.axes[1] ?? 0;
    let direction: Direction | null = null;
    for (const way of ['up', 'down', 'left', 'right'] as const) {
      if (this.down.has(DPAD[way])) direction = way;
    }
    if (!direction && Math.max(Math.abs(x), Math.abs(y)) > 0.5) {
      if (Math.abs(x) > Math.abs(y)) direction = x < 0 ? 'left' : 'right';
      else direction = y < 0 ? 'up' : 'down';
    }
    if (direction !== this.direction) {
      this.direction = direction;
      this.directionStale = false;
      this.moved = direction;
      this.repeatAt = now + PAD_REPEAT_FIRST;
    } else if (direction && !this.directionStale && now >= this.repeatAt) {
      this.moved = direction;
      this.repeatAt = now + PAD_REPEAT_NEXT;
    }
  }
}

/** A thump in the hands, 0..1. Most pads can, not every browser lets them. */
export function rumble(pad: Gamepad | null | undefined, strength: number): void {
  const force = Math.min(1, Math.max(0, strength));
  void pad?.vibrationActuator
    ?.playEffect?.('dual-rumble', { duration: 90 + force * 260, strongMagnitude: force, weakMagnitude: force * 0.6 })
    .catch(() => {});
}
