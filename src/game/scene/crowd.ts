/**
 * What the picture does about cars that are very close.
 *
 * Both halves were found by watching a pursuit live. The sim lets a cruiser
 * end up in the same place as the car it is stopping, so a bust was two cars
 * drawn through each other; and a chase camera sits exactly where the police
 * do, so at speed it rode inside a cruiser and the road could not be seen.
 *
 * Plain numbers and no three.js, and nothing here is read back by the sim.
 */
export interface Placed {
  x: number;
  z: number;
  heading: number;
}

export interface Point {
  x: number;
  y: number;
  z: number;
}

/**
 * Where to draw `car` so that it stands beside `other` instead of in it.
 *
 * `other` is an ellipse on the road, `side` and `end` from its middle: a car
 * inside it comes out along the line between the two, so the answer moves
 * smoothly as they do and a car outside it is not moved at all.
 */
export function besides(car: Placed, other: Placed, side: number, end: number): { x: number; z: number } {
  const dx = car.x - other.x;
  const dz = car.z - other.z;
  const sin = Math.sin(other.heading);
  const cos = Math.cos(other.heading);
  const along = dx * sin + dz * cos;
  const across = dx * cos - dz * sin;
  const depth = Math.hypot(along / end, across / side);
  if (depth >= 1) return { x: car.x, z: car.z };
  // Dead centre has no direction to leave by: out behind it.
  if (depth < 1e-3) return { x: other.x - sin * end, z: other.z - cos * end };
  return { x: other.x + dx / depth, z: other.z + dz / depth };
}

/**
 * How solid to draw `car`, 0..1, given that the camera at `eye` is looking at
 * `at`: 1 clear of the view, falling to 0 as the car fills it.
 *
 * The car is an ellipsoid, and the number is how near the line of sight passes
 * to its middle. The last part of the line is left out: a car touching the
 * player's own is something to see, not something in the way.
 */
export function solidity(car: Placed & { y: number }, eye: Point, at: Point, side: number, up: number, end: number): number {
  const sin = Math.sin(car.heading);
  const cos = Math.cos(car.heading);
  const local = (p: Point): [number, number, number] => {
    const dx = p.x - car.x;
    const dz = p.z - car.z;
    return [(dx * cos - dz * sin) / side, (p.y - car.y - up * 0.8) / up, (dx * sin + dz * cos) / end];
  };
  const a = local(eye);
  const b = local(at);
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const length2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2;
  const t = length2 === 0 ? 0 : Math.max(0, Math.min(SIGHT_REACH, -(a[0] * d[0] + a[1] * d[1] + a[2] * d[2]) / length2));
  const near = Math.hypot(a[0] + d[0] * t, a[1] + d[1] * t, a[2] + d[2] * t);
  return Math.max(0, Math.min(1, (near - 0.9) / 0.35));
}

/** How much of the line from the camera to the player counts as the view. */
const SIGHT_REACH = 0.72;

/** Units per second lost per second before a car is showing its brakes. */
const BRAKING = 4 * 135;
/** Seconds the lamps stay on, so a car easing off and on does not flicker. */
const BRAKE_HOLD = 0.3;

/**
 * Who is braking. The sim's other cars have a speed and no pedal, so it is
 * read off the speed falling. Keyed by the sim's own car, because the meshes
 * change hands every time one of them leaves.
 */
export class Brakes {
  private readonly was = new WeakMap<object, { speed: number; hold: number }>();

  read(car: { speed: number }, dt: number): boolean {
    const last = this.was.get(car);
    if (!last) {
      this.was.set(car, { speed: car.speed, hold: 0 });
      return false;
    }
    if (dt <= 0) return last.hold > 0;
    last.hold = (last.speed - car.speed) / dt > BRAKING ? BRAKE_HOLD : last.hold - dt;
    last.speed = car.speed;
    return last.hold > 0;
  }
}
