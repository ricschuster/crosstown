import * as THREE from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * The tools a car body is cut with (#584): coloured triangles collected into
 * one list, and grids laid over a surface.
 *
 * A car used to be a mesh per part, close to forty draw calls each. Colour is
 * carried per corner here so that everything sharing a material can be one
 * mesh: black trim is paint multiplied by almost nothing.
 */
export type P3 = [number, number, number];
export type Shade = number | readonly [number, number, number];

const X = new THREE.Vector3();
const Y = new THREE.Vector3();

export class Sheet {
  private readonly at: number[] = [];
  private readonly tint: number[] = [];

  /** One triangle, turned if need be so that it faces along `out`. */
  tri(a: P3, b: P3, c: P3, out: P3, shade: Shade | ((p: P3) => Shade) = 1): void {
    X.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    Y.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
    X.cross(Y);
    if (X.lengthSq() < 1e-14) return;
    const flip = X.x * out[0] + X.y * out[1] + X.z * out[2] < 0;
    for (const p of flip ? [a, c, b] : [a, b, c]) {
      this.at.push(...p);
      const s = typeof shade === 'function' ? shade(p) : shade;
      if (typeof s === 'number') this.tint.push(s, s, s);
      else this.tint.push(s[0], s[1], s[2]);
    }
  }

  quad(a: P3, b: P3, c: P3, d: P3, out: P3, shade: Shade | ((p: P3) => Shade) = 1): void {
    this.tri(a, b, c, out, shade);
    this.tri(a, c, d, out, shade);
  }

  /** A grid of points `at(u, v)`, u and v from 0 to 1, faced along `out`. */
  patch(cols: number, rows: number, at: (u: number, v: number) => P3, out: P3, shade: Shade | ((p: P3) => Shade) = 1): void {
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) {
        this.quad(
          at(i / cols, j / rows), at((i + 1) / cols, j / rows),
          at((i + 1) / cols, (j + 1) / rows), at(i / cols, (j + 1) / rows), out, shade,
        );
      }
    }
  }

  /** A box by its middle and size, with the top scaled in by `top`. */
  box(c: P3, size: P3, shade: Shade = 1, top = 1): void {
    const [hx, hy, hz] = [size[0] / 2, size[1] / 2, size[2] / 2];
    const at = (x: number, y: number, z: number): P3 => {
      const k = y > 0 ? top : 1;
      return [c[0] + x * hx * k, c[1] + y * hy, c[2] + z * hz * k];
    };
    for (const s of [-1, 1]) {
      this.quad(at(s, -1, -1), at(s, -1, 1), at(s, 1, 1), at(s, 1, -1), [s, 0, 0], shade);
      this.quad(at(-1, s, -1), at(1, s, -1), at(1, s, 1), at(-1, s, 1), [0, s, 0], shade);
      this.quad(at(-1, -1, s), at(1, -1, s), at(1, 1, s), at(-1, 1, s), [0, 0, s], shade);
    }
  }

  /**
   * The mesh, scaled up from metres. `crease` is the angle in radians past
   * which an edge is a fold rather than a curve.
   */
  build(scale: number, crease = 0.6): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.at, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.tint, 3));
    const smooth = toCreasedNormals(g, crease);
    smooth.scale(scale, scale, scale);
    return smooth;
  }
}

/**
 * A smooth curve through `[t, value]` keys that never overshoots them, held
 * flat past both ends. Overshoot is what makes a drawn roofline look melted.
 */
export function curve(keys: readonly (readonly [number, number])[]): (t: number) => number {
  const n = keys.length;
  const slope: number[] = [];
  for (let i = 0; i < n - 1; i++) slope.push((keys[i + 1][1] - keys[i][1]) / (keys[i + 1][0] - keys[i][0]));
  const m = keys.map((_, i) => {
    if (i === 0) return slope[0];
    if (i === n - 1) return slope[n - 2];
    const [a, b] = [slope[i - 1], slope[i]];
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  return (t) => {
    if (t <= keys[0][0]) return keys[0][1];
    if (t >= keys[n - 1][0]) return keys[n - 1][1];
    let i = 0;
    while (t > keys[i + 1][0]) i++;
    const h = keys[i + 1][0] - keys[i][0];
    const s = (t - keys[i][0]) / h;
    const [s2, s3] = [s * s, s * s * s];
    return (2 * s3 - 3 * s2 + 1) * keys[i][1] + (s3 - 2 * s2 + s) * h * m[i]
      + (3 * s2 - 2 * s3) * keys[i + 1][1] + (s3 - s2) * h * m[i + 1];
  };
}

/** What a wheel looks like: how many spokes, how wide each is, and its metal. */
export interface Rim {
  spokes: number;
  /** Width of a spoke at the hub and at the rim, as shares of the radius. */
  wide: [number, number];
  metal: Shade;
  /** The rim's radius as a share of the tyre's: a low-profile tyre is about 0.74. */
  size: number;
}

/**
 * One wheel about the x axis, its face towards +x: a tyre with rounded
 * shoulders, a rim lip, spokes over a dark dish and a brake disc. One mesh, so
 * a wheel is one draw call.
 */
export function wheelGeometry(radius: number, width: number, rim: Rim, side: number, scale: number): THREE.BufferGeometry {
  const s = new Sheet();
  const seg = 20;
  const r = radius;
  const h = width / 2;
  const f = r * rim.size;
  const ring = (i: number, rr: number, x: number): P3 => {
    const a = (i / seg) * Math.PI * 2;
    return [side * x, Math.sin(a) * rr, Math.cos(a) * rr];
  };
  const band = (r0: number, x0: number, r1: number, x1: number, shade: Shade, face: 'out' | 'tread' | 'in') => {
    for (let i = 0; i < seg; i++) {
      const mid = ring(i + 0.5, 1, 0);
      const out: P3 = face === 'tread' ? mid : face === 'out' ? [side, mid[1] * 0.2, mid[2] * 0.2] : [side * 0.05, -mid[1], -mid[2]];
      s.quad(ring(i, r0, x0), ring(i + 1, r0, x0), ring(i + 1, r1, x1), ring(i, r1, x1), out, shade);
    }
  };
  const rubber = 0.035;
  band(r * 0.95, -h, r, -h * 0.75, rubber, 'tread');
  band(r, -h * 0.75, r, h * 0.7, rubber, 'tread');
  band(r, h * 0.7, r * 0.94, h * 0.97, rubber, 'tread');
  band(r * 0.94, h * 0.97, f * 1.02, h, 0.05, 'out');
  // The lip, then down the barrel to the dish.
  band(f * 1.02, h, f * 0.92, h * 0.98, rim.metal, 'out');
  band(f * 0.92, h * 0.98, f * 0.88, h * 0.3, 0.08, 'in');
  for (let i = 0; i < seg; i++) s.tri([side * h * 0.3, 0, 0], ring(i, f * 0.9, h * 0.3), ring(i + 1, f * 0.9, h * 0.3), [side, 0, 0], 0.03);
  for (let i = 0; i < seg; i++) s.tri([side * h * 0.36, 0, 0], ring(i, f * 0.66, h * 0.36), ring(i + 1, f * 0.66, h * 0.36), [side, 0, 0], 0.22);
  for (let k = 0; k < rim.spokes; k++) {
    const a = (k / rim.spokes) * Math.PI * 2;
    const spoke = (along: number, across: number, x: number): P3 => [
      side * x,
      Math.sin(a) * along + Math.cos(a) * across,
      Math.cos(a) * along - Math.sin(a) * across,
    ];
    const [w0, w1] = [(rim.wide[0] * f) / 2, (rim.wide[1] * f) / 2];
    const a0 = spoke(f * 0.12, -w0, h * 0.86);
    const a1 = spoke(f * 0.12, w0, h * 0.86);
    const b0 = spoke(f * 0.94, -w1, h * 0.95);
    const b1 = spoke(f * 0.94, w1, h * 0.95);
    s.quad(a0, b0, b1, a1, [side, 0, 0], rim.metal);
    const back = (p: P3): P3 => [p[0] - side * h * 0.3, p[1], p[2]];
    const across = spoke(0, 1, 0);
    s.quad(a1, b1, back(b1), back(a1), across, 0.12);
    s.quad(a0, b0, back(b0), back(a0), [-across[0], -across[1], -across[2]], 0.12);
  }
  for (let i = 0; i < seg; i += 2) s.tri([side * h * 0.92, 0, 0], ring(i, f * 0.2, h * 0.87), ring(i + 2, f * 0.2, h * 0.87), [side, 0, 0], 0.4);
  return s.build(scale, 0.7);
}

