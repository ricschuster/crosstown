import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { carParts } from './carshape';
import { makeCar } from './cars';

const WIDTH = 650;

/** The world-space box of a mesh, with its own position applied. */
function boxOf(mesh: THREE.Mesh): THREE.Box3 {
  mesh.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(mesh);
}

const ALL = ['coupe', 'hatch', 'saloon', 'roadster', 'frame', 'wedge', 'suv', 'pickup', 'fastback', 'muscle', 'gt', 'hyper', 'speedster', 'brute', 'pony', 'longnose'] as const;

describe('the shape of a car', () => {
  it('stands on its wheels', () => {
    const { body, wheels } = carParts(WIDTH);
    for (const wheel of wheels) {
      const box = boxOf(wheel);
      // Touching the road, not floating over it and not sunk into it.
      expect(box.min.y).toBeGreaterThan(-1);
      expect(box.min.y).toBeLessThan(WIDTH * 0.02);
    }
    // And the body is clear of the road, which is the difference between a
    // car and a box with wheels drawn beside it.
    expect(boxOf(body).min.y).toBeGreaterThan(0);
  });

  it('keeps its wheels under its body', () => {
    const { body, wheels } = carParts(WIDTH);
    const half = boxOf(body).max.x;
    for (const wheel of wheels) {
      const box = boxOf(wheel);
      // A little proud of the flank is a stance; a lot is an off-roader.
      expect(box.max.x).toBeLessThan(half * 1.2);
      expect(Math.abs(box.max.z)).toBeLessThan(boxOf(body).max.z);
    }
  });

  it('is a wedge, nose down', () => {
    const { body, length } = carParts(WIDTH);
    const pos = body.geometry.attributes.position as THREE.BufferAttribute;
    let nose = -Infinity;
    let tail = -Infinity;
    const v = new THREE.Vector3();
    // The ends only: the roof stands over the middle and is higher than both.
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      if (v.z > length * 0.45) nose = Math.max(nose, v.y);
      else if (v.z < -length * 0.45) tail = Math.max(tail, v.y);
    }
    expect(nose).toBeLessThan(tail);
  });

  it('puts the glass above the body and inside it', () => {
    const { body, glass, floor, height } = carParts(WIDTH);
    const b = boxOf(body);
    const g = boxOf(glass);
    expect(g.max.y).toBeGreaterThan(floor + height);
    expect(g.max.x).toBeLessThan(b.max.x);
    // The painted roof covers the glass's top, so the car's highest point is paint.
    expect(b.max.y).toBeGreaterThanOrEqual(g.max.y);
  });

  it('is solid: every shape has faces pointing out of it', () => {
    for (const style of ALL) {
      // A ray only stops at a face turned towards it, so each of these lands on
      // the near side of the car or the shell is inside out (or has a hole).
      const { body, length, width, height, floor } = carParts(WIDTH, style);
      const far = length * 2;
      const y = floor + height * 0.5;
      const hit = (from: [number, number, number], along: [number, number, number]) =>
        new THREE.Raycaster(new THREE.Vector3(...from), new THREE.Vector3(...along)).intersectObject(body)[0];
      expect(hit([5, y, far], [0, 0, -1])?.point.z, `${style} front`).toBeGreaterThan(length * 0.3);
      expect(hit([5, y, -far], [0, 0, 1])?.point.z, `${style} rear`).toBeLessThan(-length * 0.3);
      expect(hit([far, y, 0], [-1, 0, 0])?.point.x, `${style} right`).toBeGreaterThan(width * 0.15);
      expect(hit([-far, y, 0], [1, 0, 0])?.point.x, `${style} left`).toBeLessThan(-width * 0.15);
      expect(hit([5, far, length * 0.38], [0, -1, 0])?.point.y, `${style} bonnet`).toBeGreaterThan(floor);
    }
  });

  it('cuts no two bodies the same', () => {
    const sizes = new Set<string>();
    for (const style of ALL) {
      const box = boxOf(carParts(WIDTH, style).body);
      sizes.add([box.max.x, box.max.y, box.max.z].map((v) => v.toFixed(1)).join());
    }
    expect(sizes.size).toBe(ALL.length);
  });

  it('keeps every tyre under its own bodywork', () => {
    // A low shape with a big wheel is a tyre standing out of the bonnet.
    for (const style of ['coupe', 'hatch', 'saloon', 'roadster', 'speedster', 'wedge', 'suv', 'pickup', 'fastback', 'muscle', 'gt', 'hyper', 'speedster', 'brute', 'pony', 'longnose'] as const) {
      const { wheels, floor, height } = carParts(WIDTH, style);
      for (const wheel of wheels) expect(boxOf(wheel).max.y, style).toBeLessThan(floor + height * 0.8);
    }
  });

  it('keeps every extra on the car', () => {
    const { body, extras, length, width } = carParts(WIDTH);
    const car = boxOf(body);
    for (const extra of extras) {
      const box = boxOf(extra);
      expect(box.max.z).toBeLessThan(length * 0.56);
      expect(box.min.z).toBeGreaterThan(-length * 0.56);
      expect(Math.abs(box.max.x)).toBeLessThan(width * 0.6);
      expect(box.min.y).toBeGreaterThan(-1);
      expect(box.max.y).toBeLessThan(car.max.y * 1.2);
    }
  });

  it('scales entirely off its width', () => {
    const small = carParts(100);
    const big = carParts(400);
    expect(big.length / small.length).toBeCloseTo(4, 6);
    expect(boxOf(big.body).max.y / boxOf(small.body).max.y).toBeCloseTo(4, 6);
  });
});

describe('an assembled car', () => {
  // `CarPool.place` repaints `children[0]` for every car on screen every
  // frame, so the body being first is load-bearing rather than incidental.
  it('has its body first, so the pool can repaint it', () => {
    const car = makeCar('#ff0000');
    const body = car.children[0] as THREE.Mesh;
    expect(body.isMesh).toBe(true);
    expect(
      (body.material as THREE.MeshLambertMaterial).color.getHexString(),
    ).toBe('ff0000');
  });

  it('gives a cop a lightbar, on the roof it actually has', () => {
    const car = makeCar('#223344', true);
    const bar = car.getObjectByName('lightbar');
    expect(bar).toBeDefined();
    const glass = car.children[1] as THREE.Mesh;
    expect(bar!.position.y).toBeGreaterThan(boxOf(glass).min.y);
  });
});
