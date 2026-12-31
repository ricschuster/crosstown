import * as THREE from 'three';
import { LAMP_HEIGHT, UNITS_PER_METRE } from '../constants';
import { WET_NOISE } from './wetroad';

const M = UNITS_PER_METRE;
/** The most lights on cars that are mirrored at once. */
export const CAR_LIGHTS = 96;

/**
 * Lights mirrored in a wet road (#585).
 *
 * A lamp over a wet street throws a long broken streak along the ground from
 * its foot towards whoever is looking. Mirroring the scene to get that would
 * mean drawing it twice, so this draws only the streaks: one quad per light,
 * laid on the road by the vertex shader at the place the reflection falls,
 * which is `height / (height + eye)` of the way from the light to the eye.
 * They are depth-tested like anything on the road, so a car stands in front
 * of the streak it covers.
 */
export class WetLights {
  readonly mesh: THREE.Mesh;
  readonly uniforms = {
    uStrength: { value: 0 },
    /** Height of the road under the eye: the streak follows a hill between the two. */
    uGround: { value: 0 },
  };
  private readonly geometry = new THREE.InstancedBufferGeometry();
  private readonly material: THREE.ShaderMaterial;
  private readonly at: THREE.InstancedBufferAttribute;
  private readonly tint: THREE.InstancedBufferAttribute;
  private used = 0;

  constructor(private readonly most: number) {
    // x across the streak, y along it from the light (0) to the eye (1).
    this.geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
    this.geometry.setIndex([0, 1, 2, 0, 2, 3]);
    this.at = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4);
    this.tint = new THREE.InstancedBufferAttribute(new Float32Array(most * 3), 3);
    this.geometry.setAttribute('aAt', this.at);
    this.geometry.setAttribute('aTint', this.tint);
    this.geometry.instanceCount = 0;
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        attribute vec4 aAt;
        attribute vec3 aTint;
        uniform float uGround;
        varying vec2 vAcross;
        varying vec2 vOn;
        varying vec3 vTint;
        void main() {
          vec2 toEye = cameraPosition.xz - aAt.xz;
          float far = length(toEye);
          float fade = 1.0 - smoothstep(${(80 * M).toFixed(1)}, ${(140 * M).toFixed(1)}, far);
          vec2 way = toEye / max(far, 1.0);
          float eye = max(cameraPosition.y - uGround, ${(0.5 * M).toFixed(1)});
          // The mirror point, and a tail either side of it: rough water smears
          // a reflection far more along the line of sight than across it.
          float spot = far * aAt.w / (aAt.w + eye);
          float from = spot * 0.35;
          // A light near the ground has a short one, right under it.
          float to = spot + (far - spot) * 0.55 * smoothstep(0.0, ${(4 * M).toFixed(1)}, aAt.w);
          float along = mix(from, to, position.y);
          float wide = ${(0.32 * M).toFixed(1)} + far * 0.009;
          vec2 at = aAt.xz + way * along + vec2(-way.y, way.x) * position.x * wide;
          float y = mix(aAt.y, uGround, along / max(far, 1.0)) + ${(0.14 * M).toFixed(1)};
          vAcross = vec2(position.x, position.y);
          vOn = at / ${M.toFixed(1)};
          vTint = aTint * fade;
          gl_Position = projectionMatrix * viewMatrix * vec4(at.x, y, at.y, 1.0);
          if (fade <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          #include <logdepthbuf_vertex>
        }`,
      fragmentShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_fragment>
        uniform float uStrength;
        varying vec2 vAcross;
        varying vec2 vOn;
        varying vec3 vTint;
        ${WET_NOISE}
        void main() {
          #include <logdepthbuf_fragment>
          float side = 1.0 - vAcross.x * vAcross.x;
          float body = smoothstep(0.0, 0.45, vAcross.y) * (1.0 - smoothstep(0.5, 1.0, vAcross.y));
          float broken = 0.12 + 1.1 * wetNoise(vOn * 2.6) * (0.4 + wetNoise(vOn * 0.5));
          gl_FragColor = vec4(vTint * (side * side * body * broken * uStrength), 1.0);
        }`,
    });
    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.name = 'wet-lights';
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    // Over the lamp pools and the car beams, which are decals on the same road.
    this.mesh.renderOrder = 2;
  }

  begin(): void {
    this.used = 0;
  }

  /** A light `height` above the ground at x, y, z. */
  add(x: number, y: number, z: number, height: number, r: number, g: number, b: number): void {
    if (this.used >= this.most) return;
    this.at.setXYZW(this.used, x, y, z, height);
    this.tint.setXYZ(this.used, r, g, b);
    this.used++;
  }

  end(): void {
    this.geometry.instanceCount = this.used;
    this.at.needsUpdate = true;
    this.tint.needsUpdate = true;
  }

  show(strength: number, ground: number): void {
    this.uniforms.uStrength.value = strength;
    this.uniforms.uGround.value = ground;
    this.mesh.visible = strength > 0.01;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}

/** One streak per street lamp, taken from where `furniture.ts` put its pools of light. */
export function lampStreaks(pools: THREE.InstancedMesh | undefined): WetLights {
  const lights = new WetLights(Math.max(1, pools?.count ?? 0));
  const matrix = new THREE.Matrix4();
  const at = new THREE.Vector3();
  lights.begin();
  for (let i = 0; pools && i < pools.count; i++) {
    pools.getMatrixAt(i, matrix);
    at.setFromMatrixPosition(matrix);
    lights.add(at.x, at.y - 0.12 * M, at.z, LAMP_HEIGHT, 1, 0.82, 0.55);
  }
  lights.end();
  return lights;
}
