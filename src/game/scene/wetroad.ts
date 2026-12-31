import * as THREE from 'three';
import { UNITS_PER_METRE } from '../constants';

/**
 * A wet road, as a patch on whatever material the road already has (#585).
 *
 * Water does two things to tarmac: it darkens it, and it lies on it as a
 * mirror that is weak underfoot and strong at a glance. Both are arithmetic on
 * the view direction, so they need no reflection pass and no texture: the sky
 * is worked out from the same two colours the dome is painted with, and below
 * a rough skyline the mirror shows the dark of the street instead. Lamps are
 * `wetlights.ts`, because a lamp's reflection is a thing in a place.
 *
 * At `uWet` 0 nothing in here changes a pixel.
 */
export const WET = {
  /** How wet the open road is, 0..1. */
  uWet: { value: 0 },
  /** How much of the mirror to draw; 0 leaves the darkening alone (`low`). */
  uWetShine: { value: 1 },
  uWetTop: { value: new THREE.Color() },
  uWetHaze: { value: new THREE.Color() },
};

const METRE = UNITS_PER_METRE.toFixed(1);

/** Shared by the road and the lamps' streaks, so both break up in the same places. */
export const WET_NOISE = /* glsl */ `
  float wetHash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float wetNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(wetHash(i), wetHash(i + vec2(1.0, 0.0)), f.x),
               mix(wetHash(i + vec2(0.0, 1.0)), wetHash(i + vec2(1.0, 1.0)), f.x), f.y);
  }`;

export interface WetOptions {
  /** How dark it goes: what is left of the colour when soaked. */
  dark: number;
  /** How much of a mirror it is. Paving drains; tarmac holds a film. */
  shine: number;
  /** Instances tinted dark are under a roof (the tunnel decks) and stay dry. */
  roofed?: boolean;
}

/** Make an instanced, upward-facing surface answer to `WET`. Call it after any other patch. */
export function wettable(material: THREE.Material, { dark, shine, roofed = false }: WetOptions): void {
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    Object.assign(shader.uniforms, WET);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWetAt;\nvarying float vWetUp;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vWetAt = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;
        vWetUp = normal.y;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uWet;
        uniform float uWetShine;
        uniform vec3 uWetTop;
        uniform vec3 uWetHaze;
        varying vec3 vWetAt;
        varying float vWetUp;
        ${WET_NOISE}
        float wetHere = 0.0;
        float wetPool = 0.0;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        if (uWet > 0.0) {
          wetHere = uWet * step(0.5, vWetUp);
          ${roofed ? '#ifdef USE_COLOR\n wetHere *= smoothstep(0.45, 0.9, vColor.r);\n#endif' : ''}
          // Where it lies: broad patches with a finer edge. A road that is
          // drying keeps these longest, so it goes dry in patches too.
          vec2 wetXz = vWetAt.xz / ${METRE};
          wetPool = smoothstep(0.42, 0.75, wetNoise(wetXz * 0.22) * 0.65 + wetNoise(wetXz * 0.9) * 0.35);
          wetHere *= mix(smoothstep(0.0, 0.7, uWet), 1.0, wetPool);
          diffuseColor.rgb *= mix(1.0, ${dark.toFixed(2)}, wetHere);
        }`,
      )
      .replace(
        '#include <opaque_fragment>',
        `if (wetHere * uWetShine > 0.0) {
          vec3 wetEye = normalize(cameraPosition - vWetAt);
          vec2 ripple = vec2(wetNoise(vWetAt.xz / ${METRE} * 3.1), wetNoise(vWetAt.zx / ${METRE} * 2.7)) - 0.5;
          vec3 wetN = normalize(vec3(ripple.x, 14.0, ripple.y));
          vec3 wetR = reflect(-wetEye, wetN);
          float wetRise = clamp(wetR.y, 0.0, 1.0);
          vec3 wetSky = mix(uWetHaze, uWetTop, pow(wetRise, 0.42));
          // Under the skyline it is the street that is reflected, not the sky.
          wetSky *= mix(0.42, 1.0, smoothstep(0.03, 0.3, wetRise + ripple.x * 0.06));
          float wetFace = 1.0 - clamp(dot(wetEye, wetN), 0.0, 1.0);
          float wetMirror = 0.04 + 0.7 * wetFace * wetFace * wetFace * wetFace;
          outgoingLight = mix(outgoingLight, wetSky,
            wetMirror * wetHere * uWetShine * ${shine.toFixed(2)} * mix(0.45, 1.0, wetPool));
        }
        #include <opaque_fragment>`,
      );
  };
  material.customProgramCacheKey = () => `${key}|wet:${dark}:${shine}:${roofed}`;
}
