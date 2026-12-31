import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { makeCar, CarPool, setBrakeLights, setHalos } from './cars';

/**
 * Headlights (#221).
 *
 * A playtest liked the run into night and then said the obvious thing about it:
 * "headlights would be good, currently very dark at night otherwise". Cars had
 * tail lights and nothing at the front, so an oncoming car after dark was a
 * dark shape and the road ahead was unlit.
 *
 * These are cheap structural checks rather than a judgement about how it looks -
 * that is what `HOUR=2 npm run cityshot -- --view hour` is for. What they catch
 * is the light going out: a rename, a reordered child list, or a pool that
 * stops being told what time it is.
 */
const lit = (car: THREE.Object3D) =>
  car.children.filter((part) => part.name === 'headlight') as THREE.Mesh[];

describe('a car', () => {
  it('has a light at each corner of the front', () => {
    const car = makeCar('#ff0000');
    // One mesh for the pair: it reaches both sides of the centreline and is at
    // the front.
    expect(lit(car)).toHaveLength(1);
    const box = new THREE.Box3().setFromObject(lit(car)[0]);
    expect(box.min.x).toBeLessThan(-100);
    expect(box.max.x).toBeGreaterThan(100);
    expect(box.min.z).toBeGreaterThan(0);
  });

  it('brakes on any body: the lenses brighten and the tail glows', () => {
    const car = makeCar('#ff0000', false, 'hatch');
    const tail = car.getObjectByName('tail_bar') as THREE.Mesh;
    const red = () => (tail.material as THREE.MeshBasicMaterial).color.g;
    const before = red();
    setBrakeLights(car, true);
    setHalos(car, 0);
    expect(red()).toBeGreaterThan(before);
    const glowing = car.children.filter((c) => c.name === 'halo' && c.visible);
    expect(glowing).toHaveLength(2);
    for (const halo of glowing) expect(halo.position.z).toBeLessThan(0);
  });

  it('is few draws, because a street holds dozens of them', () => {
    for (const cop of [false, true]) {
      let draws = 0;
      makeCar('#ff0000', cop, 'muscle').traverse((o) => { if (o.visible && (o as THREE.Mesh).isMesh) draws++; });
      expect(draws).toBeLessThanOrEqual(12);
    }
  });

  it('throws a beam that starts out', () => {
    const car = makeCar('#ff0000');
    const beam = car.getObjectByName('beam') as THREE.Mesh;
    expect(beam).toBeDefined();
    // Ahead of the car, not under it.
    expect(beam.position.z).toBeGreaterThan(0);
    // Off by day, and off is off rather than merely transparent: an additive
    // quad at zero opacity still costs a draw.
    expect(beam.visible).toBe(false);
  });

  it('is a police car with lights of its own, and still has headlights', () => {
    const cop = makeCar('#101010', true);
    expect(cop.getObjectByName('lightbar')).toBeDefined();
    expect(lit(cop)).toHaveLength(1);
  });
});

describe('a pool of cars at night', () => {
  const placed = () => {
    const scene = new THREE.Scene();
    const pool = new CarPool(scene);
    pool.begin();
    pool.place(0, 0, 0, '#ff0000');
    pool.place(100, 0, 0, '#00ff00');
    pool.end();
    return { pool, scene };
  };

  it('turns the lights on when the street lamps come on', () => {
    const { pool, scene } = placed();
    pool.setNight(1);
    const cars = scene.children.filter((c) => c.type === 'Group');
    expect(cars.length).toBeGreaterThan(0);
    for (const car of cars) {
      const beam = car.getObjectByName('beam') as THREE.Mesh;
      expect(beam.visible).toBe(true);
      expect((beam.material as THREE.MeshBasicMaterial).opacity).toBeGreaterThan(0);
    }
  });

  it('turns them off again by day', () => {
    const { pool, scene } = placed();
    pool.setNight(1);
    pool.setNight(0);
    for (const car of scene.children.filter((c) => c.type === 'Group')) {
      expect((car.getObjectByName('beam') as THREE.Mesh).visible).toBe(false);
    }
  });

  it('leaves cars it did not place this frame alone', () => {
    // The pool holds meshes for the busiest moment of a session and hides the
    // rest; lighting all of them would put beams on the road where no car is.
    const scene = new THREE.Scene();
    const pool = new CarPool(scene);
    pool.begin();
    pool.place(0, 0, 0, '#ff0000');
    pool.place(100, 0, 0, '#00ff00');
    pool.end();
    pool.begin();
    pool.place(0, 0, 0, '#ff0000');
    pool.end();
    pool.setNight(1);

    const cars = scene.children.filter((c) => c.type === 'Group');
    const beams = cars.map((c) => (c.getObjectByName('beam') as THREE.Mesh).visible);
    expect(beams.filter(Boolean)).toHaveLength(1);
  });
});

describe('brake lights', () => {
  // An authored car needs the .glb, so this stands in for one: a tail lens and its halo.
  const stand = () => {
    const car = new THREE.Group();
    const lens = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: '#b8301f' }));
    lens.name = 'lamp_tail_l';
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ opacity: 0 }));
    halo.name = 'halo';
    halo.userData.strength = 0.55;
    halo.userData.tail = true;
    car.add(lens, halo);
    return { car, lens, halo };
  };

  it('light the tail halo by day and put it out again', () => {
    const { car, halo } = stand();
    setBrakeLights(car, true);
    setHalos(car, 0);
    expect(halo.visible).toBe(true);
    expect(halo.material.opacity).toBeGreaterThan(0.5);
    setBrakeLights(car, false);
    setHalos(car, 0);
    expect(halo.visible).toBe(false);
  });

  it('brighten the lens', () => {
    const { car, lens } = stand();
    const before = (lens.material as THREE.MeshBasicMaterial).color.getHex();
    setBrakeLights(car, true);
    expect((lens.material as THREE.MeshBasicMaterial).color.getHex()).not.toBe(before);
  });
});
