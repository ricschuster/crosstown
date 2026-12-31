import * as THREE from 'three';
import type { CarBody } from '../cars';
import { BODIES, REFERENCE_WIDTH } from './carbodies';
import type { BodySpec } from './carbodies';
import { Sheet, curve, wheelGeometry } from './carsurface';
import type { P3, Shade } from './carsurface';
import { lacquer } from './glbcar';

/**
 * The shape of a car (#11, #584).
 *
 * The chase camera sits behind this object for the entire game, so it is the
 * single most-looked-at thing in Kestrel Bay. Still generated, still no
 * imported asset: a body is a stack of cross-sections along the car's length,
 * with the wheel wells cut out of it and the ends bowed and leaned, and the
 * cabin is a second stack on top. Everything else (glass, lamps, grilles, shut
 * lines, stripes) is laid on those surfaces by the same functions that made
 * them, so a detail follows the panel it is on whatever the style.
 *
 * What differs between styles is data, in `carbodies.ts`. Nothing here knows
 * about the sim.
 *
 * A car is few meshes on purpose. All black trim is part of the painted shell,
 * as paint multiplied by almost nothing, and each wheel is one mesh: about a
 * third of the draw calls of the car this replaced, which is what pays for the
 * triangles. Geometry is made once per style and shared by every car of it.
 */

/**
 * Car paint (#580, behind `?look=pbr`): `CityView` sets this before any car
 * is built. A lacquered body is a different material, not a tweak of Lambert's,
 * and the callers only ever touch `.color`, which both have.
 */
export const CAR_PAINT = { clearcoat: false };

export interface CarParts {
  /** The painted shell, roof, pillars and black trim. Must stay a car's first child. */
  body: THREE.Mesh;
  glass: THREE.Mesh;
  wheels: THREE.Mesh[];
  /** What is neither paint nor glass: plate, stripes, seats, bright metal. */
  extras: THREE.Mesh[];
  /** The lenses, both sides in one mesh; unlit, so the caller picks the colour. */
  headlights: THREE.Mesh;
  tailLights: THREE.Mesh;
  /** The middle of the right-hand lamp at each end, and its width, for a glow. */
  lamps: { head: P3; tail: P3; size: number };
  /** Where a lightbar would sit, in local units, and how far back. */
  roof: number;
  roofAt: number;
  width: number;
  length: number;
  /** The body's own height and where its floor sits. */
  height: number;
  floor: number;
}

interface Shapes {
  body: THREE.BufferGeometry;
  glass: THREE.BufferGeometry;
  fittings: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  tail: THREE.BufferGeometry;
  wheels: { geometry: THREE.BufferGeometry; at: P3 }[];
  lamps: CarParts['lamps'];
}

const { lerp, clamp } = THREE.MathUtils;
/** A step from 0 to 1 that also runs downhill, when `a` is above `b`. */
const ease = (t: number, a: number, b: number) => {
  const s = clamp((t - a) / (b - a), 0, 1);
  return s * s * (3 - 2 * s);
};

const BLACK = 0.025;
const SEAM = 0.1;
/** White, held under the level the bloom starts at. */
const STRIPE = 0.6;
const UP: P3 = [0, 1, 0];

function cut(b: BodySpec, scale: number, cop: boolean): Shapes {
  const L = b.length;
  const HW = b.width / 2;
  const paint = new Sheet();
  const glass = new Sheet();
  const fit = new Sheet();
  const head = new Sheet();
  const tail = new Sheet();

  // ---- The body's surface ----
  const deckLine = curve(b.deck);
  const axles = [
    { z: b.axles.rear * L, flare: b.flare.rear, haunch: b.haunch.rear },
    { z: b.axles.front * L, flare: b.flare.front, haunch: b.haunch.front },
  ];
  const archR = b.tyre * 1.13;
  const arched = b.outrigger === 0;
  const near = (z: number, axle: { z: number }) => Math.exp(-(((z - axle.z) / 0.46) ** 2));
  const top = (z: number) => deckLine(z / L);
  const under = (z: number) => b.sill + 0.1 * ease(Math.abs(z / L), 0.38, 0.5) ** 1.5;
  const halfAt = (z: number) => {
    const t = z / L;
    const end = t > 0 ? b.nose : b.tail;
    const plan = 1 - end.plan * clamp((Math.abs(t) - 0.3) / 0.2, 0, 1) ** 2.2;
    let w = HW * plan;
    for (const axle of axles) w += (axle.flare - 0.02) * near(z, axle);
    return w;
  };
  const archTop = (z: number) => {
    if (!arched) return under(z);
    for (const axle of axles) {
      const d = Math.abs(z - axle.z);
      if (d < archR) return Math.min(b.tyre + Math.sqrt(archR * archR - d * d), top(z) + axle.haunch * near(z, axle) - 0.075);
    }
    return under(z);
  };
  const inWell = (z: number) => b.well !== null && z / L > b.well[0] && z / L < b.well[1];

  /** Half a cross-section, from the middle of the floor round to the crown. */
  const section = (z: number): [number, number][] => {
    const hw = halfAt(z);
    const y1 = top(z);
    const y0 = under(z);
    const wy = archTop(z);
    const cutOut = wy > y0 + 0.001;
    let hip = 0;
    for (const axle of axles) hip += axle.haunch * near(z, axle);
    // The flank is hollow between the wheels, under a crease that rises to the
    // tail: a light band over a dark one is what stops it being a slab.
    const between = ease(z, axles[0].z + 0.3, axles[0].z + 0.8) * ease(z, axles[1].z - 0.3, axles[1].z - 0.8);
    const span = y1 - y0;
    const creaseY = y0 + span * (0.66 - 0.08 * (z / L));
    const inner = Math.max(0.1, hw - b.tread - 0.1);
    const well = inWell(z) ? b.well![2] : 0;
    const crown = 0.03;
    const y4 = Math.max(y0 + span * 0.3, wy + 0.02);
    const y5 = Math.max(creaseY, y4 + 0.02);
    const y7 = Math.max(y1 - 0.035 + hip * 0.8, y5 + 0.02);
    return [
      [0, y0],
      [inner, y0],
      [inner, wy],
      [cutOut ? hw + 0.004 : hw * 0.965, wy],
      [hw - 0.045 * between, y4],
      [hw, y5],
      [hw * 0.985, lerp(y5, y7, 0.6)],
      [hw * 0.955, y7],
      [hw * 0.9, y1 + hip],
      well ? [hw * 0.86, well] : [hw * 0.74, y1 + crown * 0.5 + hip * 0.35],
      [hw * 0.4, well || y1 + crown * 0.9],
      [0, well || y1 + crown],
    ];
  };

  // The ends: bowed across and leaned back, eased in over the last stretch.
  const endOf = (sign: number) => {
    const e = sign > 0 ? b.nose : b.tail;
    const z = (sign * L) / 2;
    return { bow: e.bow, rake: e.rake, half: halfAt(z), low: under(z), high: top(z) - 0.03, sign };
  };
  const ends = { front: endOf(1), rear: endOf(-1) };
  const bend = ([x, y, z]: P3): P3 => {
    const e = z > 0 ? ends.front : ends.rear;
    const k = ease(Math.abs(z / L), 0.36, 0.5);
    return [x, y, z - e.sign * k * (e.bow * (x / e.half) ** 2 + e.rake * (y - e.low))];
  };

  const stations: number[] = [];
  const special: number[] = [-L / 2, -L / 2 + 0.05, L / 2 - 0.05, L / 2];
  if (arched) {
    for (const axle of axles) {
      for (const s of [-1, 1]) special.push(axle.z + s * (archR + 0.0005), axle.z + s * (archR - 0.0005));
      for (let i = 1; i < 12; i++) special.push(axle.z - archR * Math.cos((i / 12) * Math.PI));
    }
  }
  if (b.well) for (const t of [b.well[0], b.well[1]]) special.push(t * L - 0.001, t * L + 0.001);
  stations.push(...special);
  for (let i = 1; i < 30; i++) {
    const z = (i / 30 - 0.5) * L;
    if (special.every((s) => Math.abs(s - z) > 0.03)) stations.push(z);
  }
  stations.sort((p, q) => p - q);

  // Under a car it is dark, and the flank picks up less light the lower it is.
  const lit = (p: P3): number => 0.58 + 0.42 * ease(p[1], b.sill, b.sill + (top(p[2]) - b.sill) * 0.6);
  const rim = (z: number) => {
    const ring = section(z);
    if (Math.abs(Math.abs(z) - L / 2) > 0.001) return ring;
    // The lip where the deck and the flanks turn into the end panel.
    return ring.map(([x, y], j): [number, number] => [x * 0.975, j >= 7 ? y - 0.03 : y]);
  };
  for (let i = 0; i < stations.length - 1; i++) {
    const [z0, z1] = [stations[i], stations[i + 1]];
    const [r0, r1] = [rim(z0), rim(z1)];
    const mid = (z0 + z1) / 2;
    const open = inWell(mid);
    for (let j = 0; j < r0.length - 1; j++) {
      const dark = j <= 2 ? BLACK : open && j >= 8 ? (j === 8 ? 0.3 : 0.06) : b.cladding && j === 3 ? 0.05 : lit;
      for (const s of [-1, 1]) {
        const at = (r: [number, number][], k: number, z: number): P3 => bend([s * r[k][0], r[k][1], z]);
        const [p, q, r, t] = [at(r0, j, z0), at(r1, j, z1), at(r1, j + 1, z1), at(r0, j + 1, z0)];
        // Out of the section: the edge's own normal, turned away from the car.
        const ref = Math.abs(r0[j + 1][0] - r0[j][0]) + Math.abs(r0[j + 1][1] - r0[j][1]) > 0.002 ? r0 : r1;
        const [ex, ey] = [ref[j + 1][0] - ref[j][0], ref[j + 1][1] - ref[j][1]];
        paint.quad(p, q, r, t, [s * ey, -ex, 0.0001], dark);
      }
    }
    // The walls where a wheel well or a bed begins, which join two sections at one place.
  }
  // The end panels, as rows of the last section with the bow run across them.
  const facePoint = (e: typeof ends.front, x: number, y: number, proud = 0): P3 => {
    const p = bend([x, y, (e.sign * L) / 2]);
    return [p[0], p[1], p[2] + e.sign * proud];
  };
  for (const e of [ends.front, ends.rear]) {
    const ring = rim((e.sign * L) / 2);
    for (let j = 3; j < ring.length - 1; j++) {
      const at = (u: number, v: number): P3 => facePoint(e, (u * 2 - 1) * lerp(ring[j][0], ring[j + 1][0], v), lerp(ring[j][1], ring[j + 1][1], v));
      paint.patch(8, 1, at, [0, 0, e.sign], lit);
    }
  }

  // ---- Laying things on it ----
  const interp = (z: number, from: number, to: number, key: 0 | 1, value: number): number => {
    const ring = section(z);
    for (let j = from; j < to; j++) {
      const [p, q] = [ring[j], ring[j + 1]];
      const [lo, hi] = [p[key], q[key]];
      if ((value - lo) * (value - hi) <= 0 && lo !== hi) return lerp(p[1 - key], q[1 - key], (value - lo) / (hi - lo));
    }
    return ring[value < ring[from][key] === ring[from][key] < ring[to][key] ? from : to][1 - key];
  };
  const onFlank = (s: number, y: number, z: number, proud = 0.008): P3 => {
    const p = bend([interp(z, 3, 8, 1, y), y, z]);
    return [s * (p[0] + proud), p[1], p[2]];
  };
  const onDeck = (x: number, z: number, proud = 0.008): P3 => {
    const p = bend([x, interp(z, 8, 11, 0, Math.abs(x)), z]);
    return [p[0], p[1] + proud, p[2]];
  };
  const flankPatch = (sheet: Sheet, z: [number, number], y: (z: number, v: number) => number, shade: Shade, proud = 0.008, slant = 0, cols = 1, rows = 5) => {
    for (const s of [-1, 1]) {
      sheet.patch(cols, rows, (u, v) => {
        const zz = lerp(z[0], z[1], u) + slant * v;
        return onFlank(s, y(zz, v), zz, proud);
      }, [s, 0, 0], shade);
    }
  };
  const deckPatch = (sheet: Sheet, x: [number, number], z: [number, number], shade: Shade, proud = 0.008, cols = 1, rows = 8) => {
    sheet.patch(cols, rows, (u, v) => onDeck(lerp(x[0], x[1], u), lerp(z[0], z[1], v), proud), UP, shade);
  };

  // Something on an end panel, both sides: `x` as shares of the half width,
  // `v` of the panel's height, `lift` how much higher the outer edge is.
  const face = (
    sheet: Sheet, e: typeof ends.front, x: [number, number], v: [number, number], shade: Shade,
    { proud = 0.01, lift = 0, slim = 0, single = false } = {},
  ) => {
    const tall = e.high - e.low;
    for (const s of single ? [1] : [-1, 1]) {
      sheet.patch(single ? 10 : 5, 1, (u, w) => {
        const squeeze = slim * (single ? Math.abs(u * 2 - 1) : u) * (v[1] - v[0]) * 0.5;
        const yy = lerp(v[0] + squeeze, v[1] - squeeze, w) + lift * u;
        return facePoint(e, s * lerp(x[0], x[1], u) * e.half, e.low + yy * tall, proud);
      }, [0, 0, e.sign], shade);
    }
  };
  const disc = (sheet: Sheet, e: typeof ends.front, x: number, v: number, r: number, shade: Shade, proud: number) => {
    const y = e.low + v * (e.high - e.low);
    for (const s of [-1, 1]) {
      const at = (i: number): P3 => {
        const a = (i / 14) * Math.PI * 2;
        return facePoint(e, s * x * e.half + Math.cos(a) * r, y + Math.sin(a) * r, proud);
      };
      for (let i = 0; i < 14; i++) sheet.tri(facePoint(e, s * x * e.half, y, proud + r * 0.15), at(i), at(i + 1), [0, 0, e.sign], shade);
    }
  };

  // ---- The front ----
  const F = ends.front;
  const tallF = F.high - F.low;
  let headAt: [number, number] = [0.72, 0.7];
  const roundLamp = (x: number, v: number, r: number) => {
    disc(paint, F, x, v, r * 1.22, BLACK, 0.012);
    disc(head, F, x, v, r, 0.62, 0.02);
    disc(head, F, x, v, r * 0.55, 1, 0.03);
  };
  if (b.front === 'sport') {
    face(paint, F, [0.4, 0.95], [0.6, 0.93], BLACK, { lift: 0.06, slim: -0.25 });
    face(head, F, [0.44, 0.92], [0.66, 0.88], 0.55, { proud: 0.018, lift: 0.06, slim: -0.25 });
    disc(head, F, 0.6, 0.79, 0.05, 1, 0.026);
    disc(head, F, 0.79, 0.81, 0.05, 1, 0.026);
    face(paint, F, [-0.52, 0.52], [0.06, 0.42], BLACK, { single: true, slim: 0.25 });
    face(paint, F, [0.62, 0.92], [0.06, 0.4], BLACK, { lift: 0.05 });
    headAt = [0.7, 0.8];
  } else if (b.front === 'round') {
    roundLamp(0.76, 0.76, Math.min(0.105, tallF * 0.24));
    face(paint, F, [-0.46, 0.46], [0.14, 0.6], BLACK, { single: true, slim: 0.7 });
    face(fit, F, [-0.4, 0.4], [0.35, 0.39], 0.6, { single: true, proud: 0.016 });
    headAt = [0.76, 0.76];
  } else if (b.front === 'band') {
    face(paint, F, [-0.95, 0.95], [0.46, 0.9], BLACK, { single: true });
    roundLamp(0.81, 0.68, 0.085);
    if (b.scoop) roundLamp(0.58, 0.68, 0.075);
    for (const v of [0.6, 0.76]) face(fit, F, [-0.44, 0.44], [v, v + 0.02], 0.35, { single: true, proud: 0.016 });
    face(paint, F, [-0.7, 0.7], [0.05, 0.28], BLACK, { single: true, slim: 0.2 });
    face(fit, F, [-0.93, 0.93], [0.36, 0.41], b.scoop ? 0.6 : 0.12, { single: true, proud: 0.02 });
    headAt = [0.78, 0.68];
  } else if (b.front === 'box') {
    face(paint, F, [0.55, 0.97], [0.56, 0.9], BLACK, { lift: 0.02 });
    face(head, F, [0.6, 0.95], [0.6, 0.86], 0.6, { proud: 0.018, lift: 0.02 });
    disc(head, F, 0.72, 0.74, Math.min(0.06, tallF * 0.1), 1, 0.026);
    face(paint, F, [-0.5, 0.5], [0.5, 0.92], BLACK, { single: true, slim: 0.12 });
    for (const v of [0.6, 0.7, 0.8]) face(fit, F, [-0.44, 0.44], [v, v + 0.025], 0.5, { single: true, proud: 0.016 });
    face(paint, F, [-0.62, 0.62], [0.06, 0.32], BLACK, { single: true, slim: 0.15 });
    face(paint, F, [0.72, 0.92], [0.1, 0.32], BLACK);
    headAt = [0.77, 0.73];
  } else {
    face(paint, F, [0.42, 0.96], [0.66, 0.92], BLACK, { lift: 0.08 });
    face(head, F, [0.48, 0.94], [0.72, 0.86], 0.8, { proud: 0.018, lift: 0.08 });
    face(paint, F, [-0.36, 0.36], [0.08, 0.4], BLACK, { single: true, slim: 0.3 });
    face(paint, F, [0.46, 0.94], [0.06, 0.5], BLACK, { lift: 0.06, slim: -0.3 });
    headAt = [0.72, 0.82];
  }
  // A splitter: the dark lip that sets the nose down on the road.
  face(paint, F, [-0.93, 0.93], [-0.02, 0.06], BLACK, { single: true, proud: 0.03 });

  // ---- The tail ----
  const R = ends.rear;
  const tallR = R.high - R.low;
  let tailAt: [number, number] = [0.76, 0.7];
  const red = (x: [number, number], v: [number, number], bright: number, extra = {}) => face(tail, R, x, v, bright, { proud: 0.018, ...extra });
  const lampRound = (x: number, v: number, r: number) => {
    disc(paint, R, x, v, r * 1.2, BLACK, 0.012);
    disc(tail, R, x, v, r, 1, 0.02);
    disc(tail, R, x, v, r * 0.5, 0.45, 0.028);
  };
  if (b.rear === 'bar') {
    face(paint, R, [-0.95, 0.95], [0.56, 0.86], BLACK, { single: true });
    red([-0.92, 0.92], [0.7, 0.76], 0.8, { single: true });
    red([0.56, 0.93], [0.62, 0.82], 1);
  } else if (b.rear === 'block') {
    face(paint, R, [0.52, 0.97], [0.54, 0.88], BLACK);
    red([0.55, 0.95], [0.68, 0.85], 1);
    red([0.55, 0.95], [0.57, 0.65], 0.5);
  } else if (b.rear === 'tall') {
    face(paint, R, [0.76, 0.97], [0.44, 0.97], BLACK);
    red([0.79, 0.95], [0.66, 0.94], 1);
    red([0.79, 0.95], [0.47, 0.62], 0.5);
    tailAt = [0.87, 0.78];
  } else if (b.rear === 'wide') {
    face(paint, R, [-0.94, 0.94], [0.54, 0.86], BLACK, { single: true });
    red([0.24, 0.55], [0.6, 0.8], 0.75);
    red([0.59, 0.91], [0.6, 0.8], 1);
    tailAt = [0.6, 0.7];
  } else if (b.rear === 'triple') {
    face(paint, R, [-0.95, 0.95], [0.5, 0.9], BLACK, { single: true });
    for (const x of [0.48, 0.64, 0.8]) red([x, x + 0.12], [0.55, 0.86], x > 0.7 ? 1 : 0.8);
    tailAt = [0.7, 0.7];
  } else if (b.rear === 'quad') {
    lampRound(0.8, 0.72, 0.085);
    lampRound(0.56, 0.72, 0.085);
    tailAt = [0.68, 0.72];
  } else if (b.rear === 'round') {
    lampRound(arched ? 0.76 : 0.7, 0.7, arched ? 0.085 : 0.06);
  } else {
    face(paint, R, [0.4, 0.97], [0.58, 0.88], BLACK, { lift: 0.03 });
    red([0.43, 0.95], [0.74, 0.82], 1, { lift: 0.03 });
    red([0.68, 0.95], [0.63, 0.69], 0.7, { lift: 0.03 });
  }
  // The number plate, the dark lower half of the bumper and its exhausts.
  const plateV = b.rear === 'tall' ? 0.5 : 0.36;
  const plateHalf = 0.24 / R.half;
  face(paint, R, [-plateHalf * 1.15, plateHalf * 1.15], [plateV - 0.02, plateV + 0.13 / tallR], BLACK, { single: true, proud: 0.012 });
  face(fit, R, [-plateHalf, plateHalf], [plateV, plateV + 0.11 / tallR], [0.66, 0.65, 0.58], { single: true, proud: 0.02 });
  face(paint, R, [-0.9, 0.9], [-0.02, 0.26], BLACK, { single: true, slim: 0.2, proud: 0.014 });
  for (const x of b.exhausts) {
    const r = 0.05;
    for (const s of [-1, 1]) {
      const c = facePoint(R, s * x * R.half, R.low + 0.07);
      for (let i = 0; i < 10; i++) {
        const spin = (k: number, rr: number, z: number): P3 => [c[0] + Math.cos((k / 10) * Math.PI * 2) * rr, c[1] + Math.sin((k / 10) * Math.PI * 2) * rr, c[2] + z];
        const out: P3 = [Math.cos(((i + 0.5) / 10) * Math.PI * 2), Math.sin(((i + 0.5) / 10) * Math.PI * 2), 0];
        fit.quad(spin(i, r, 0.03), spin(i + 1, r, 0.03), spin(i + 1, r, -0.05), spin(i, r, -0.05), out, 0.5);
        fit.quad(spin(i, r, -0.05), spin(i + 1, r, -0.05), spin(i + 1, r * 0.75, -0.05), spin(i, r * 0.75, -0.05), [0, 0, -1], 0.6);
        fit.tri([c[0], c[1], c[2] - 0.03], spin(i, r * 0.76, -0.045), spin(i + 1, r * 0.76, -0.045), [0, 0, -1], 0.01);
      }
    }
  }

  // ---- The cabin ----
  const [zA, zB, zC, zD] = b.cabin.at.map((t) => t * L);
  const { roof, lean, taper } = b.cabin;
  const roofLine = curve([[zD, top(zD) - 0.01], [zC, roof - 0.03], [(zB + zC) / 2, roof], [zB, roof - 0.02], [zA, top(zA) - 0.01]]);
  const baseAt = (z: number) => b.cabin.base * (1 - taper * ease(z, zB, zD)) * (1 - 0.03 * ease(z, zB, zA));
  const sideAt = (y: number, z: number) => baseAt(z) - Math.max(0, y - top(z)) * lean;
  const sweep = ([x, y, z]: P3): P3 => {
    const k = 0.2 * ease(z, zB - 0.1, zA) - 0.1 * ease(z, zC, zD);
    return [x, y, z + k * (1 - (x / b.cabin.base) ** 2)];
  };
  /** Half the cabin's section: the belt, the side, the cant rail and the roof. */
  const hoop = (z: number): [number, number][] => {
    const y = Math.max(roofLine(z), top(z) - 0.01);
    const tall = y - top(z);
    // Tighter down the screen: this corner is the pillar, and a fat one is a helmet.
    const r = clamp(tall * 0.4, 0.002, 0.075) * (1 - 0.62 * ease(z, zB - 0.05, zB + 0.2));
    const crown = clamp(tall * 0.12, 0, 0.04);
    const x = sideAt(y - r, z);
    return [[baseAt(z), top(z) - 0.05], [x, y - r], [x - r * 0.45, y - r * 0.3], [x - r * 1.25, y], [(x - r * 1.25) * 0.5, y + crown * 0.75], [0, y + crown]];
  };
  const roofY = (x: number, z: number): number => {
    const h = hoop(z);
    for (let j = 3; j < 5; j++) if (Math.abs(x) >= h[j + 1][0]) return lerp(h[j + 1][1], h[j][1], (Math.abs(x) - h[j + 1][0]) / (h[j][0] - h[j + 1][0]));
    return h[5][1];
  };
  const screen = (from: number, to: number, forward: number) => {
    glass.patch(8, 8, (u, v) => {
      const z = lerp(from, to, v);
      const x = (u * 2 - 1) * (hoop(z)[3][0] - 0.008);
      const p = sweep([x, roofY(x, z), z]);
      return [p[0], p[1] + 0.012, p[2] + forward * 0.012];
    }, [0, 0.6, forward]);
  };

  if (!b.open) {
    const cuts = [zD, zC, zB, zA];
    for (let i = 1; i < 22; i++) {
      const z = lerp(zD, zA, i / 22);
      if (cuts.every((c) => Math.abs(c - z) > 0.03)) cuts.push(z);
    }
    cuts.sort((p, q) => p - q);
    for (let i = 0; i < cuts.length - 1; i++) {
      const [h0, h1] = [hoop(cuts[i]), hoop(cuts[i + 1])];
      for (let j = 0; j < 5; j++) {
        for (const s of [-1, 1]) {
          const at = (h: [number, number][], k: number, z: number): P3 => sweep([s * h[k][0], h[k][1], z]);
          paint.quad(at(h0, j, cuts[i]), at(h1, j, cuts[i + 1]), at(h1, j + 1, cuts[i + 1]), at(h0, j + 1, cuts[i]), [s * (j < 3 ? 1 : 0.01), j < 1 ? 0.1 : 1, 0]);
        }
      }
    }
    screen(zA - 0.03, zB + 0.03, 1);
    screen(zC - 0.04, lerp(zC, zD, b.backlight), -1);
    // The side glass, one sheet from the screen pillar to the rear quarter.
    const back = b.quarter < 0 ? lerp(zC, zB, -b.quarter) : lerp(zC, zD, b.quarter);
    const side = (sheet: Sheet, z0: number, z1: number, slant0: number, slant1: number, proud: number, cols: number, shade: Shade) => {
      for (const s of [-1, 1]) {
        sheet.patch(cols, 3, (u, v) => {
          const z = lerp(z0 + slant0 * v, z1 + slant1 * v, u);
          const low = top(z) + 0.045;
          const high = Math.max(low, hoop(z)[1][1] - 0.006);
          const y = lerp(low, high, v);
          const p = sweep([sideAt(y, z), y, z]);
          return [s * (p[0] + proud), p[1], p[2]];
        }, [s, 0.2, 0], shade);
      }
    };
    side(glass, back, zA - 0.04, -b.slant, 0, 0.012, 14, 1);
    for (const t of b.pillars) side(paint, t * L - 0.035, t * L + 0.035, 0, 0, 0.02, 1, BLACK);
    // The dark moulding along the foot of the glass.
    for (const s of [-1, 1]) {
      paint.patch(14, 1, (u, v) => {
        const z = lerp(back, zA - 0.06, u);
        const y = top(z) + 0.022 + v * 0.03;
        const p = sweep([sideAt(y, z), y, z]);
        return [s * (p[0] + 0.016), p[1], p[2]];
      }, [s, 0, 0], BLACK);
    }
    if (b.cladding && b.pillars.length > 0) {
      // Roof rails, on the tall one that has a roof long enough for them.
      for (const s of [-1, 1]) paint.box([s * (hoop(zC)[3][0] - 0.03), roof + 0.035, (zB + zC) / 2], [0.04, 0.035, (zB - zC) * 0.92], 0.04);
    }
  } else {
    // A screen in a dark frame, two seats with a hoop behind each, and a wheel.
    const wide = b.cabin.base * (arched ? 0.94 : 0.9);
    const lean2 = zA - zB;
    const pane = (u: number, v: number, inset: number): P3 => {
      const x = (u * 2 - 1) * (wide - v * (roof - top(zA)) * lean - inset);
      return [x, lerp(top(zA) + 0.01, roof, v), zA - v * lean2 + 0.16 * (1 - (x / wide) ** 2) - 0.05];
    };
    glass.patch(8, 2, (u, v) => pane(u, v, 0), [0, 0.5, 1]);
    glass.patch(8, 2, (u, v) => { const p = pane(u, v, 0); return [p[0], p[1], p[2] - 0.012]; }, [0, -0.5, -1]);
    for (let i = 0; i < 8; i++) {
      const [p, q] = [pane(i / 8, 1, 0), pane((i + 1) / 8, 1, 0)];
      paint.box([(p[0] + q[0]) / 2, roof + 0.01, (p[2] + q[2]) / 2], [Math.abs(q[0] - p[0]) + 0.01, 0.035, 0.05], BLACK);
    }
    const floor = b.well![2];
    const hide: Shade = [0.16, 0.09, 0.055];
    const seatZ = b.well![0] * L + 0.32;
    for (const s of arched ? [-1, 1] : [-1, 1]) {
      const x = s * b.cabin.base * 0.47;
      const broad = b.cabin.base * 0.66;
      fit.box([x, floor + 0.1, seatZ + 0.2], [broad, 0.18, 0.44], hide);
      fit.box([x, floor + (roof - floor) * 0.42, seatZ - 0.08], [broad, (roof - floor) * 0.72, 0.15], hide, 0.86);
      fit.box([x, roof - 0.06, seatZ - 0.1], [broad * 0.5, 0.15, 0.1], hide, 0.8);
      fit.box([x, roof + 0.01, seatZ - 0.24], [broad * 0.8, 0.035, 0.05], 0.3);
      for (const k of [-1, 1]) fit.box([x + k * broad * 0.38, (floor + roof) / 2, seatZ - 0.24], [0.04, roof - floor, 0.05], 0.3);
    }
    fit.box([0, top(zA) - 0.05, b.well![1] * L - 0.06], [b.cabin.base * 1.8, 0.14, 0.16], 0.03);
  }

  // ---- Shut lines, handles, mirrors ----
  const beltY = (z: number) => top(z) - 0.045;
  if (arched) {
    const thin = 0.011;
    const footY = (z: number) => Math.max(under(z) + 0.13, archTop(z) + 0.02);
    for (const t of b.doors) {
      const z = t * L;
      flankPatch(paint, [z - thin, z + thin], (zz, v) => lerp(footY(zz), beltY(zz), v), SEAM, 0.006, 0, 1, 7);
    }
    const [first, last] = [b.doors[0] * L, b.doors[b.doors.length - 1] * L];
    flankPatch(paint, [last, first], (zz, v) => footY(zz) + v * thin * 2, SEAM, 0.006, 0, 8, 1);
    // The handle, near the back edge of each door.
    for (const t of b.doors.slice(1)) {
      const z = t * L;
      flankPatch(paint, [z + 0.07, z + 0.25], (zz, v) => under(zz) + (top(zz) - under(zz)) * 0.78 + v * 0.035, 0.12, 0.022, 0, 1, 1);
    }
    // Sills: black, and deeper where there is cladding.
    const sillTop = b.cladding ? 0.14 : 0.075;
    flankPatch(paint, [axles[0].z + archR + 0.01, axles[1].z - archR - 0.01], (zz, v) => under(zz) + v * sillTop, BLACK, 0.012, 0, 8, 1);
    // An edge round each arch: a black lip, wide on the tall ones.
    const lip = b.cladding ? 0.075 : 0.022;
    for (const axle of axles) {
      for (const s of [-1, 1]) {
        paint.patch(16, 1, (u, v) => {
          const a = Math.PI * u;
          const r = archR - 0.004 + lip * v;
          const z = axle.z - Math.cos(a) * r;
          const y = Math.min(b.tyre + Math.sin(a) * r, top(z) + axle.haunch * near(z, axle) - 0.05);
          return onFlank(s, y, z, 0.012);
        }, [s, 0, 0], b.cladding ? 0.05 : BLACK);
      }
    }
    // Bonnet and boot lines.
    if (!b.open || b.front === 'round') {
      for (const s of [-1, 1]) {
        const x = halfAt(axles[1].z) * 0.76;
        deckPatch(paint, [s * x - thin, s * x + thin], [zA + 0.02, L * 0.465], SEAM, 0.006, 1, 10);
      }
      deckPatch(paint, [-halfAt(L * 0.465) * 0.76, halfAt(L * 0.465) * 0.76], [L * 0.465 - thin, L * 0.465 + thin], SEAM, 0.006, 10, 1);
    }
    const lid = Math.max(zD - 0.05, -L * 0.42);
    if (!b.well && zD > -L * 0.44) deckPatch(paint, [-HW * 0.7, HW * 0.7], [lid - thin, lid + thin], SEAM, 0.006, 10, 1);
  }
  for (const s of [-1, 1]) {
    const z = zA - (b.open ? 0.02 : 0.24);
    const x = b.cabin.base + (arched ? 0.09 : 0.06);
    const y = top(z) + 0.09;
    const big = b.cladding ? 1.35 : 1;
    paint.box([s * (x - 0.06), y - 0.045, z + 0.01], [0.16, 0.03, 0.06], BLACK);
    paint.box([s * (x + 0.05), y, z], [0.19 * big, 0.12 * big, 0.1], 1, 0.8);
    fit.box([s * (x + 0.05), y, z - 0.052], [0.15 * big, 0.085 * big, 0.006], [0.3, 0.34, 0.4]);
  }

  // ---- What only some have ----
  if (b.stripe && !cop) {
    const back = zD - 0.02;
    for (const s of [-1, 1]) {
      const x: [number, number] = [s * 0.075, s * 0.27];
      deckPatch(fit, x, [zA + 0.02, L * 0.49], STRIPE, 0.012, 2, 14);
      if (!b.open || back > -L * 0.4) deckPatch(fit, x, [-L * 0.49, Math.min(back, b.well ? b.well[0] * L - 0.03 : back)], STRIPE, 0.012, 2, 6);
      if (!b.open) {
        fit.patch(2, 6, (u, v) => {
          const z = lerp(zC, zB, v);
          const xx = lerp(x[0], x[1], u);
          return [xx, roofY(xx, z) + 0.01, sweep([xx, 0, z])[2]];
        }, UP, STRIPE);
      }
    }
  }
  if (b.scoop) {
    const z = lerp(zA, L * 0.5, 0.42);
    paint.box([0, top(z) + 0.05, z], [0.5, 0.09, 0.5], 1, 0.86);
    paint.box([0, top(z) + 0.055, z + 0.235], [0.4, 0.045, 0.03], BLACK);
  }
  if (b.gill === 'vent') {
    const z = axles[1].z - archR - 0.13;
    for (const k of [0, 1]) flankPatch(paint, [z - 0.045 - k * 0.12, z + 0.02 - k * 0.12], (zz, v) => lerp(under(zz) + 0.24, beltY(zz) - 0.12, v), BLACK, 0.01, -0.06, 1, 4);
  } else if (b.gill === 'intake') {
    const z = axles[0].z + archR + 0.12;
    flankPatch(paint, [z, z + 0.3], (zz, v) => {
      const open = clamp(1.15 - (zz - z) / 0.42, 0.2, 1);
      const [lo, hi] = [under(zz) + 0.18, beltY(zz) - 0.08];
      const mid = (lo + hi) / 2;
      return mid + (v - 0.5) * (hi - lo) * open;
    }, BLACK, 0.012, 0.1, 4, 4);
  }
  if (b.wing) {
    const [up, chord, across] = b.wing;
    const z = -L * 0.455;
    const y = top(z) + up;
    const w = HW * 2 * across;
    paint.box([0, y, z], [w, 0.035, chord], 1, 0.94);
    for (const s of [-1, 1]) {
      paint.box([s * w * 0.5, y - 0.02, z], [0.03, 0.13, chord * 1.1], BLACK);
      paint.box([s * w * 0.32, y - up / 2, z + 0.02], [0.035, up, chord * 0.5], BLACK);
    }
  }
  if (b.exhausts.length === 0 && b.open) {
    // Side pipes.
    for (const s of [-1, 1]) fit.box([s * (HW - 0.01), b.sill + 0.06, 0.0], [0.1, 0.1, L * 0.3], 0.55, 0.7);
  }
  if (b.well && !b.open) {
    // The lip round a bed, in black, and a tailgate handle.
    flankPatch(paint, [b.well[0] * L, b.well[1] * L], (zz, v) => top(zz) - 0.05 + v * 0.03, BLACK, 0.012, 0, 6, 1);
    face(paint, R, [-0.14, 0.14], [0.82, 0.88], BLACK, { single: true });
    face(paint, R, [-0.72, 0.72], [0.44, 0.45], SEAM, { single: true });
  } else if (b.rear === 'tall') {
    face(paint, R, [-0.7, 0.7], [0.9, 0.915], SEAM, { single: true });
  }
  if (!arched) {
    for (const axle of axles) {
      const inX = halfAt(axle.z) * 0.8;
      for (const s of [-1, 1]) {
        // Two arms to each wheel, and a guard over it that is the paint's.
        for (const [y, dz] of [[b.tyre * 0.75, 0.14], [b.tyre * 0.75, -0.14], [b.tyre * 1.35, 0]]) {
          const mid = (inX + b.outrigger) / 2;
          paint.box([s * mid, y, axle.z + dz], [b.outrigger - inX, 0.035, 0.045], 0.12);
        }
        const half = b.tread * 0.56;
        paint.patch(12, 1, (u, v) => {
          const a = lerp(0.12, 0.88, u) * Math.PI;
          const r = b.tyre * 1.16;
          return [s * (b.outrigger + 0.02) + (v * 2 - 1) * half, b.tyre + Math.sin(a) * r, axle.z + Math.cos(a) * r];
        }, [0, 1, 0]);
        paint.patch(12, 1, (u, v) => {
          const a = lerp(0.12, 0.88, u) * Math.PI;
          const r = b.tyre * (1.16 - 0.09 * v);
          return [s * (b.outrigger + 0.02 + half), b.tyre + Math.sin(a) * r, axle.z + Math.cos(a) * r];
        }, [s, 0, 0], 0.7);
      }
    }
  }

  // ---- What the police add ----
  if (cop) {
    const [first, last] = [(b.doors[0] ?? 0.1) * L, (b.doors[b.doors.length - 1] ?? -0.1) * L];
    flankPatch(fit, [last + 0.02, first - 0.02], (zz, v) => lerp(under(zz) + 0.16, beltY(zz), v), 0.62, 0.01, 0, 6, 7);
    flankPatch(fit, [last + 0.05, first - 0.05], (zz, v) => under(zz) + (top(zz) - under(zz)) * (0.46 + 0.07 * v), [0.02, 0.07, 0.3], 0.018, 0, 6, 1);
    // A push bar on the nose, and the foot the lightbar stands on.
    const z = L / 2 - b.nose.rake * tallF * 0.5 + 0.07;
    for (const s of [-1, 1]) fit.box([s * 0.27, F.low + tallF * 0.48, z], [0.06, tallF * 0.95, 0.07], 0.03);
    for (const v of [0.3, 0.72]) fit.box([0, F.low + tallF * v, z + 0.01], [0.78, 0.055, 0.05], 0.03);
    fit.box([0, roof + 0.055, (zB + zC) / 2], [1.02, 0.05, 0.2], 0.03);
  }

  const wheels: Shapes['wheels'] = [];
  for (const side of [-1, 1]) {
    const geometry = wheelGeometry(b.tyre, b.tread, b.rim, side, scale);
    for (const axle of axles) {
      const x = arched ? halfAt(axle.z) - b.tread / 2 - 0.008 : b.outrigger;
      wheels.push({ geometry, at: [side * x * scale, b.tyre * scale, axle.z * scale] });
    }
  }
  const spot = (e: typeof ends.front, [x, v]: [number, number]): P3 =>
    facePoint(e, x * e.half, e.low + v * (e.high - e.low), 0.05).map((k) => k * scale) as P3;
  return {
    body: paint.build(scale),
    glass: glass.build(scale, 0.9),
    fittings: fit.build(scale),
    head: head.build(scale),
    tail: tail.build(scale),
    wheels,
    lamps: { head: spot(F, headAt), tail: spot(R, tailAt), size: 0.42 * scale },
  };
}

const made = new Map<string, Shapes>();

/** The materials every car shares; only paint and lamps change car by car. */
const finish = new Map<string, THREE.Material>();
function shared(kind: 'glass' | 'fittings' | 'wheel'): THREE.Material {
  const key = `${kind}${CAR_PAINT.clearcoat}`;
  let m = finish.get(key);
  if (!m) {
    if (kind !== 'glass') m = new THREE.MeshLambertMaterial({ vertexColors: true });
    else if (CAR_PAINT.clearcoat) {
      // Dark, and a mirror for the sky: physical because `CityView.flagMeshes`
      // gives those the city's environment map. Not so smooth that the sun
      // comes off it as a white-hot patch, which is what bloom made of it.
      m = new THREE.MeshPhysicalMaterial({ color: '#0b1119', roughness: 0.16, metalness: 0.45, envMapIntensity: 1 });
    } else m = new THREE.MeshPhongMaterial({ color: '#141a26', shininess: 60, specular: '#56657a' });
    finish.set(key, m);
  }
  return m;
}

/**
 * Build one car's meshes, sized off `width`, sitting on y = 0.
 *
 * Returned as parts rather than a group so the caller decides what goes in and
 * in what order: the pool leans on the body being a car's first child.
 */
export function carParts(width: number, style: CarBody = 'coupe', cop = false): CarParts {
  const b = BODIES[style];
  const scale = width / REFERENCE_WIDTH;
  const key = `${style}:${width}:${cop}`;
  let shapes = made.get(key);
  if (!shapes) {
    shapes = cut(b, scale, cop);
    made.set(key, shapes);
  }
  const bodyMaterial = CAR_PAINT.clearcoat ? lacquer() : new THREE.MeshLambertMaterial({ vertexColors: true });
  const wheels = shapes.wheels.map(({ geometry, at }) => {
    const wheel = new THREE.Mesh(geometry, shared('wheel'));
    wheel.position.set(...at);
    // The view finds them by this to steer and spin them (carmotion.ts).
    wheel.userData.wheel = true;
    wheel.userData.tyreRadius = b.tyre * scale;
    return wheel;
  });
  const extras = [new THREE.Mesh(shapes.fittings, shared('fittings'))];
  const lens = (geometry: THREE.BufferGeometry) => new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true }));
  const belt = Math.max(...b.deck.map(([, y]) => y));
  return {
    body: new THREE.Mesh(shapes.body, bodyMaterial),
    glass: new THREE.Mesh(shapes.glass, shared('glass')),
    wheels,
    extras,
    headlights: lens(shapes.head),
    tailLights: lens(shapes.tail),
    lamps: shapes.lamps,
    roof: b.cabin.roof * scale,
    roofAt: ((b.cabin.at[1] + b.cabin.at[2]) / 2) * b.length * scale,
    width,
    length: b.length * scale,
    height: (belt - b.sill) * scale,
    floor: b.sill * scale,
  };
}
