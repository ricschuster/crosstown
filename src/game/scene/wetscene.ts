import * as THREE from 'three';
import { underground } from '../citypolice';
import type { CityWorld } from '../cityworld';
import { UNITS_PER_METRE } from '../constants';
import type { QualityLevel } from './quality';
import { Rain, Spray, type Rolling } from './rain';
import { CAR_LIGHTS, WetLights, lampStreaks } from './wetlights';
import { WET } from './wetroad';

const M = UNITS_PER_METRE;
/** Metres past which a car's spray and its lights on the road are not worth drawing. */
const NEAR = 90;

/**
 * Everything the weather puts in the picture except the sky (#585), which is
 * `overcast` in `daylight.ts`. Draws from `CityWorld.weather` and changes
 * nothing in it. On `low` it is the darker road and a few drops, no more.
 */
export class WetScene {
  private readonly rain = new Rain();
  private readonly spray = new Spray();
  private readonly lamps: WetLights;
  private readonly cars = new WetLights(CAR_LIGHTS);
  private readonly near: Rolling[] = [];
  private readonly pale = new THREE.Color();

  /** Built before anything is culled: the lamps are read off the city's own meshes. */
  constructor(scene: THREE.Scene, city: THREE.Object3D) {
    this.lamps = lampStreaks(city.getObjectByName('lamp-glow') as THREE.InstancedMesh | undefined);
    scene.add(this.rain.lines, this.spray.points, this.lamps.mesh, this.cars.mesh);
  }

  /** `lit` is how far the street lamps are on; `tall` the drawing buffer's height. */
  update(dt: number, world: CityWorld, camera: THREE.Vector3, haze: THREE.Color, lit: number, level: QualityLevel, tall: number): void {
    const { wet, rain } = world.weather;
    const low = level === 'low';
    WET.uWet.value = wet;
    WET.uWetShine.value = low ? 0 : 1;
    const covered = (wet > 0 || rain > 0) && underground(world.city, world, world.onRoad);
    const outside = covered ? 0 : 1;

    // Water is only ever as bright as the sky behind it, plus what the lamps give.
    this.pale.copy(haze).lerp(WHITE, 0.25).multiplyScalar(1 - 0.35 * lit);
    this.rain.update(dt, camera, rain * outside, this.pale, low);

    const shine = low ? 0 : wet * lit * outside;
    this.near.length = 0;
    if (!low && wet > 0 && !covered) this.gather(world);
    this.spray.update(dt, this.near, low ? 0 : wet * outside, this.pale, tall);
    // By day the lamps are on under cloud, and a grey sky all but drowns them.
    this.lamps.show(shine * (0.2 + 0.55 * lit), world.y);
    this.cars.show(shine * (0.2 + 0.6 * lit), world.y);
    if (shine > 0.01) this.carLights(world, camera);
  }

  private gather(world: CityWorld): void {
    this.near.push(world);
    for (const list of [world.traffic.cars, world.police.cops, world.race.state === 'idle' ? [] : world.race.field]) {
      for (const car of list) {
        if (Math.hypot(car.x - world.x, car.z - world.z) < NEAR * M && Math.abs(car.y - world.y) < 6 * M) this.near.push(car);
      }
    }
  }

  /** Red behind a car, white ahead of it: whichever end the camera can see. */
  private carLights(world: CityWorld, camera: THREE.Vector3): void {
    const cars = this.cars;
    cars.begin();
    for (const car of this.near) {
      const fx = Math.sin(car.heading);
      const fz = Math.cos(car.heading);
      const ahead = (camera.x - car.x) * fx + (camera.z - car.z) * fz > 0;
      const end = (ahead ? 2.1 : -2.1) * M;
      for (const side of [-0.6 * M, 0.6 * M]) {
        const x = car.x + fx * end + fz * side;
        const z = car.z + fz * end - fx * side;
        if (ahead) cars.add(x, car.y, z, 0.65 * M, 1, 0.92, 0.75);
        else cars.add(x, car.y, z, 0.75 * M, 0.4, 0.025, 0.015);
      }
    }
    if (world.police.state !== 'clear') {
      const blue = Math.floor(world.hour * 9000) % 2 === 0;
      for (const cop of world.police.cops) {
        cars.add(cop.x, cop.y, cop.z, 1.5 * M, blue ? 0.1 : 1.2, 0.08, blue ? 1.4 : 0.06);
      }
    }
    cars.end();
  }

  dispose(): void {
    this.rain.dispose();
    this.spray.dispose();
    this.lamps.dispose();
    this.cars.dispose();
  }
}

const WHITE = new THREE.Color(1, 1, 1);
