import * as THREE from 'three';
import { UNITS_PER_METRE } from '../constants';

const M = UNITS_PER_METRE;
const DROPS = 1400;
const DROPS_LOW = 350;
/** Half the box the drops fall in, in metres. */
const REACH = 16;
/** Metres a second, down and with the wind. */
const FALL = new THREE.Vector3(1.2, -11, 0.7);
/** How long the eye holds a drop, in seconds: what makes it a streak. */
const EXPOSURE = 1 / 45;
const PUFFS = 420;
/** Seconds a puff of spray lasts. */
const PUFF_LIFE = 0.7;

const LOG_DEPTH = '#include <common>\n#include <logdepthbuf_pars_vertex>';

/**
 * Falling rain (#585): short lines in a box about the camera, wrapped the way
 * `airdust.ts` wraps its motes but in the vertex shader, so a frame of it costs
 * the processor three numbers. A streak is drawn along the drop's path *as the
 * camera sees it*, which is why rain leans back harder the faster you drive.
 */
export class Rain {
  readonly lines: THREE.LineSegments;
  private readonly geometry = new THREE.BufferGeometry();
  private readonly material: THREE.ShaderMaterial;
  private readonly was = new THREE.Vector3();
  private readonly moved = new THREE.Vector3();
  private readonly slid = new THREE.Vector3();
  private started = false;

  constructor() {
    let a = 0x51ed270b;
    const next = () => {
      a = (Math.imul(a, 1664525) + 1013904223) >>> 0;
      return a / 4294967296;
    };
    const position = new Float32Array(DROPS * 6);
    const end = new Float32Array(DROPS * 2);
    for (let i = 0; i < DROPS; i++) {
      const seed = [next(), next(), next()];
      position.set([...seed, ...seed], i * 6);
      end[i * 2 + 1] = 0.7 + 0.6 * next();
    }
    this.geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    this.geometry.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uShift: { value: this.slid },
        uStreak: { value: new THREE.Vector3() },
        uColour: { value: new THREE.Color() },
        uRain: { value: 0 },
      },
      vertexShader: /* glsl */ `
        ${LOG_DEPTH}
        attribute float aEnd;
        uniform vec3 uShift;
        uniform vec3 uStreak;
        varying float vNear;
        void main() {
          vec3 at = (fract(position + uShift) - 0.5) * ${(REACH * 2 * M).toFixed(1)};
          float far = length(at) / ${M.toFixed(1)};
          // Not on the lens, and gone before the edge of the box.
          vNear = smoothstep(1.5, 4.0, far) * (1.0 - smoothstep(${(REACH * 0.7).toFixed(1)}, ${REACH.toFixed(1)}, far));
          gl_Position = projectionMatrix * viewMatrix * vec4(cameraPosition + at + uStreak * aEnd, 1.0);
          #include <logdepthbuf_vertex>
        }`,
      fragmentShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_fragment>
        uniform vec3 uColour;
        uniform float uRain;
        varying float vNear;
        void main() {
          #include <logdepthbuf_fragment>
          gl_FragColor = vec4(uColour, uRain * vNear);
        }`,
    });
    this.lines = new THREE.LineSegments(this.geometry, this.material);
    this.lines.name = 'rain';
    this.lines.frustumCulled = false;
    this.lines.visible = false;
  }

  update(dt: number, camera: THREE.Vector3, amount: number, colour: THREE.Color, low: boolean): void {
    this.lines.visible = amount > 0.01;
    this.moved.copy(camera).sub(this.was);
    this.was.copy(camera);
    // A cut to another camera is not the camera moving.
    if (!this.started || this.moved.length() > 8 * M) this.moved.set(0, 0, 0);
    this.started = true;
    if (!this.lines.visible) return;
    const box = REACH * 2 * M;
    for (const k of ['x', 'y', 'z'] as const) {
      this.slid[k] = (((this.slid[k] + (FALL[k] * M * dt - this.moved[k]) / box) % 1) + 1) % 1;
    }
    const streak = this.material.uniforms.uStreak.value as THREE.Vector3;
    if (dt > 0) {
      streak.copy(FALL).multiplyScalar(M).addScaledVector(this.moved, -1 / dt).multiplyScalar(EXPOSURE);
      streak.clampLength(0, 1.1 * M);
    }
    (this.material.uniforms.uColour.value as THREE.Color).copy(colour);
    this.material.uniforms.uRain.value = amount * 0.45;
    this.geometry.setDrawRange(0, 2 * Math.round((low ? DROPS_LOW : DROPS) * (0.3 + 0.7 * amount)));
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}

/** Something on wheels, as far as the spray and the reflections care. */
export interface Rolling {
  x: number;
  y: number;
  z: number;
  heading: number;
  speed: number;
}

/**
 * Spray off the wheels of moving cars (#585).
 *
 * One pool of soft points. A puff is written once, when it leaves the tyre,
 * and the vertex shader ages it, so what is uploaded is only what is new.
 */
export class Spray {
  readonly points: THREE.Points;
  private readonly geometry = new THREE.BufferGeometry();
  private readonly material: THREE.ShaderMaterial;
  private readonly from: THREE.BufferAttribute;
  private readonly way: THREE.BufferAttribute;
  private next = 0;
  private clock = 0;
  private due = 0;

  constructor() {
    this.from = new THREE.BufferAttribute(new Float32Array(PUFFS * 4).fill(-99), 4);
    this.way = new THREE.BufferAttribute(new Float32Array(PUFFS * 3), 3);
    this.geometry.setAttribute('position', this.way);
    this.geometry.setAttribute('aFrom', this.from);
    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uClock: { value: 0 },
        uTall: { value: 800 },
        uColour: { value: new THREE.Color() },
        uWet: { value: 0 },
      },
      vertexShader: /* glsl */ `
        ${LOG_DEPTH}
        attribute vec4 aFrom;
        uniform float uClock;
        uniform float uTall;
        varying float vFade;
        void main() {
          float age = (uClock - aFrom.w) / ${PUFF_LIFE.toFixed(2)};
          vec3 at = aFrom.xyz + position * age * (1.0 - 0.4 * age);
          vec4 seen = viewMatrix * vec4(at, 1.0);
          gl_Position = projectionMatrix * seen;
          // The nearest ones would fill the screen, and be paid for by the pixel.
          float near = smoothstep(${(2 * M).toFixed(1)}, ${(5 * M).toFixed(1)}, -seen.z);
          vFade = (1.0 - age) * smoothstep(0.0, 0.12, age) * near;
          gl_PointSize = min((0.5 + 2.0 * age) * ${M.toFixed(1)} * projectionMatrix[1][1] * uTall * 0.5 / max(-seen.z, 1.0), 220.0);
          if (age >= 1.0 || age < 0.0 || near <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          #include <logdepthbuf_vertex>
        }`,
      fragmentShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_fragment>
        uniform vec3 uColour;
        uniform float uWet;
        varying float vFade;
        void main() {
          #include <logdepthbuf_fragment>
          float r = length(gl_PointCoord - 0.5) * 2.0;
          float soft = max(0.0, 1.0 - r);
          gl_FragColor = vec4(uColour, soft * soft * vFade * uWet * 0.17);
        }`,
    });
    this.points = new THREE.Points(this.geometry, this.material);
    this.points.name = 'spray';
    this.points.frustumCulled = false;
    this.points.visible = false;
  }

  /** The first of `cars` is the player's, and gets the most. `tall` is the drawing buffer's height in pixels, which is what a point's size is in. */
  update(dt: number, cars: Rolling[], wet: number, colour: THREE.Color, tall: number): void {
    this.points.visible = wet > 0.05;
    if (!this.points.visible) return;
    this.clock += dt;
    this.due += dt;
    const u = this.material.uniforms;
    u.uClock.value = this.clock;
    u.uTall.value = tall;
    u.uWet.value = wet;
    (u.uColour.value as THREE.Color).copy(colour);
    if (this.due < 1 / 30) return;
    this.due %= 1 / 30;
    let wrote = false;
    for (const car of cars) {
      const pace = Math.min(1, (Math.abs(car.speed) / M - 7) / 30);
      if (pace <= 0) continue;
      const fx = Math.sin(car.heading);
      const fz = Math.cos(car.heading);
      // A puff every metre or so of road, or it is a row of balls.
      const gap = Math.abs(car.speed) / 30;
      const count = Math.min(car === cars[0] ? 6 : 2, Math.ceil(gap / (0.8 * M)));
      for (let n = 0; n < count; n++) {
        const i = this.next;
        this.next = (i + 1) % PUFFS;
        const side = i % 2 ? 1 : -1;
        // Scattered by the slot, not by `Math.random`: see `smoke.ts`.
        const jitter = Math.sin(i * 2.39996);
        const out = side * (0.7 + 0.25 * jitter) * M;
        const back = 1.9 * M + ((n + 0.4 * jitter) / count) * gap;
        this.from.setXYZW(i, car.x - fx * back + fz * out, car.y + 0.25 * M, car.z - fz * back - fx * out, this.clock);
        // Dragged along behind the car, thrown up and a little out.
        const pull = car.speed * (0.45 + 0.12 * jitter);
        this.way.setXYZ(
          i,
          (fx * pull + fz * side * 0.8 * M) * PUFF_LIFE,
          (0.6 + 1.1 * pace + 0.6 * jitter) * M * PUFF_LIFE,
          (fz * pull - fx * side * 0.8 * M) * PUFF_LIFE,
        );
      }
      wrote = true;
    }
    if (wrote) {
      this.from.needsUpdate = true;
      this.way.needsUpdate = true;
    }
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
