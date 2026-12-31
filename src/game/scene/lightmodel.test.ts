import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { fillWithoutReflections } from './lightmodel';

describe('the fill light does not reflect (#653)', () => {
  it('still has the seam in three.js that the patch relies on', () => {
    const begin = THREE.ShaderChunk.lights_fragment_begin;
    expect(begin).toMatch(/vec3 radiance = getIndirectLightRadiance\(/);
    expect(begin).toMatch(/clearcoatRadiance \+= getIndirectLightRadiance\(/);
    // The environment map must add to what was cleared, not have gone before it.
    expect(THREE.ShaderChunk.lights_fragment_maps).toMatch(/\bradiance \+= /);
    const physical = THREE.ShaderLib.physical.fragmentShader;
    const at = (name: string) => physical.indexOf(`#include <${name}>`);
    expect(at('lights_fragment_begin')).toBeGreaterThan(-1);
    expect(at('lights_fragment_maps')).toBeGreaterThan(at('lights_fragment_begin'));
    expect(at('lights_fragment_end')).toBeGreaterThan(at('lights_fragment_maps'));
  });

  it('clears once, however often it is called', () => {
    fillWithoutReflections();
    const once = THREE.ShaderChunk.lights_fragment_maps;
    fillWithoutReflections();
    expect(THREE.ShaderChunk.lights_fragment_maps).toBe(once);
    expect(once.indexOf('radiance = vec3( 0.0 )')).toBeLessThan(once.indexOf('radiance += '));
  });
});
