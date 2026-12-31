import * as THREE from 'three';

/**
 * The fill light lights surfaces; it does not reflect in them (#653).
 *
 * Until 0.188 a hemisphere light reached a physical material as diffuse light
 * only. 0.188 also reflects it, as if it were a sky, in every `Standard` and
 * `Physical` material. That is truer for a light that stands for a sky, but
 * ours does not: its strength was set by eye as pure fill, and the sky's real
 * reflection is the environment map `cityview.ts` cuts for the lacquered
 * paint. With both, brick went pale pink, tyre marks faded into the tarmac and
 * the cars were lit by the sky twice.
 *
 * So the indirect specular light is cleared after the ambient and hemisphere
 * lights have written to it and before the environment map adds to it: the
 * start of `lights_fragment_maps` is exactly that point. One switch for the
 * whole city, rather than a retune of every colour in it. What is left against
 * the old look is about one level in 255 on a street, from 0.188's energy
 * conservation, and that is kept.
 *
 * three.js has no public setting for this. A bump that moves either variable
 * breaks `lightmodel.test.ts`, not the picture.
 */
const CLEARED = '#if defined( RE_IndirectSpecular )\n\tradiance = vec3( 0.0 );\n\tclearcoatRadiance = vec3( 0.0 );\n#endif\n';

/** Safe to call twice; call it before anything is compiled. */
export function fillWithoutReflections(): void {
  const chunk = THREE.ShaderChunk.lights_fragment_maps;
  if (!chunk.startsWith(CLEARED)) THREE.ShaderChunk.lights_fragment_maps = CLEARED + chunk;
}
