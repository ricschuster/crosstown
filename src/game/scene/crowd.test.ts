import { describe, expect, it } from 'vitest';
import { besides, Brakes, solidity } from './crowd';

const player = { x: 100, y: 0, z: 100, heading: 0.7 };

describe('cars that are very close', () => {
  it('leaves a car that is clear of the other where it is', () => {
    const car = { x: 100, z: 2000, heading: 0 };
    expect(besides(car, player, 600, 1200)).toEqual({ x: car.x, z: car.z });
  });

  it('brings one out of the car it is in, and moves it smoothly', () => {
    for (const [dx, dz] of [[10, 0], [-300, 200], [0, 0]]) {
      const out = besides({ x: 100 + dx, z: 100 + dz, heading: 2 }, player, 600, 1200);
      expect(Math.hypot(out.x - 100, out.z - 100)).toBeGreaterThanOrEqual(599);
    }
    const edge = besides({ x: 100 + Math.sin(0.7) * 1199, z: 100 + Math.cos(0.7) * 1199, heading: 0 }, player, 600, 1200);
    expect(Math.hypot(edge.x - 100, edge.z - 100)).toBeCloseTo(1200, 3);
  });

  it('sees through a car the camera is inside, and not one alongside or ahead', () => {
    const at = { x: 0, y: 150, z: 0 };
    const eye = { x: 0, y: 420, z: -1700 };
    const on = (x: number, z: number) => solidity({ x, y: 0, z, heading: 0 }, eye, at, 330, 260, 620);
    expect(on(0, -1500)).toBe(0);
    expect(on(900, -900)).toBe(1);
    expect(on(0, 1300)).toBe(1);
  });

  it('shows the brakes of a car that is slowing, and holds them a moment', () => {
    const brakes = new Brakes();
    const car = { speed: 4000 };
    expect(brakes.read(car, 0.1)).toBe(false);
    expect(brakes.read(car, 0.1)).toBe(false);
    car.speed = 3500;
    expect(brakes.read(car, 0.1)).toBe(true);
    expect(brakes.read(car, 0.1)).toBe(true);
    expect(brakes.read(car, 0.3)).toBe(false);
  });
});
