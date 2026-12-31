import * as THREE from 'three';

/**
 * Lit windows on the set pieces (#585).
 *
 * The generator's boxes have had a lit-window texture since #180, but the city
 * is drawn from set pieces now, and their glass is a flat colour: at night
 * every street was two rows of black walls. This lights panes in the shader,
 * from where the pane is, so it costs no draw call and no texture, and whether
 * a room is lit is the same on every run.
 *
 * A small window is one pane, lit or dark as a whole; its number is baked into
 * the `pane` attribute before the parts are merged. Anything bigger is a glass
 * wall and is cut into bays and floors. The ground floor is mostly lit: shops
 * are what lights a pavement.
 */
const night = { value: 0 };

/** 0 by day, 1 at night. One number for every pane in the city. */
export function setGlassNight(amount: number): void {
  night.value = amount;
}

/** Glass wider or taller than this, in metres, is a wall of it. */
const ONE_PANE = 4.5;

/** Number a glass part, so its panes can be told apart once it is merged. */
export function markPane(geometry: THREE.BufferGeometry, index: number): THREE.BufferGeometry {
  geometry.computeBoundingBox();
  const size = geometry.boundingBox!.getSize(new THREE.Vector3());
  const wall = Math.max(size.x, size.y, size.z) > ONE_PANE;
  const count = geometry.getAttribute('position').count;
  geometry.setAttribute('pane', new THREE.BufferAttribute(new Float32Array(count).fill(wall ? -1 : index), 1));
  return geometry;
}

/** Let `material` light up at night. For instanced meshes built in metres. */
export function litGlass(material: THREE.MeshLambertMaterial): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uNight = night;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float pane;
        varying vec3 vPaneAt;
        varying vec3 vPaneN;
        varying float vPane;
        varying float vHouse;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vPaneAt = position;
        vPaneN = normal;
        vPane = pane;
        #ifdef USE_INSTANCING
          vHouse = fract(dot(instanceMatrix[3].xz, vec2(0.0131, 0.0177)));
        #else
          vHouse = 0.0;
        #endif`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uNight;
        varying vec3 vPaneAt;
        varying vec3 vPaneN;
        varying float vPane;
        varying float vHouse;
        float paneHash(vec3 p) {
          p = fract(p * vec3(0.1031, 0.1130, 0.0973));
          p += dot(p, p.yzx + 33.33);
          return fract((p.x + p.y) * p.z);
        }`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        if (uNight > 0.01 && abs(vPaneN.y) < 0.5) {
          vec3 cell = vec3(floor(vPane + 0.5), 7.0, 3.0);
          float frame = 1.0;
          if (vPane < -0.5) {
            bool side = abs(vPaneN.x) > abs(vPaneN.z);
            vec2 p = vec2(side ? vPaneAt.z : vPaneAt.x, vPaneAt.y) / vec2(3.2, 3.5);
            cell = vec3(floor(p) + 200.0, side ? sign(vPaneN.x) + 5.0 : sign(vPaneN.z) + 11.0);
            // The spandrel and the bay's edge stay dark, so it reads as floors.
            vec2 q = fract(p);
            float soft = fwidth(p.y) + 0.02;
            frame = smoothstep(0.24, 0.24 + soft, q.y) * smoothstep(0.03, 0.03 + soft, min(q.x, 1.0 - q.x));
          }
          cell.z += floor(vHouse * 977.0);
          float h = paneHash(cell);
          bool shop = vPaneAt.y < 4.5;
          float on = step(h, shop ? 0.72 : 0.36);
          float tone = paneHash(cell.zxy + 17.0);
          vec3 room = tone < 0.62 ? vec3(1.0, 0.72, 0.4) : tone < 0.88 ? vec3(1.0, 0.88, 0.68) : vec3(0.62, 0.8, 1.0);
          totalEmissiveRadiance += room * on * frame * uNight * (0.22 + 0.3 * paneHash(cell.yzx + 5.0));
        }`,
      );
  };
  material.customProgramCacheKey = () => 'nightglass';
}
