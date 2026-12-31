import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { daylightAt, overcast } from './daylight';
import { WET, wettable } from './wetroad';

describe('a wet road', () => {
  // String replacement against three.js's own chunks: see `worlduv.ts`.
  it.each([THREE.ShaderLib.lambert, THREE.ShaderLib.standard])('finds every place it patches', (lib) => {
    const material = new THREE.MeshLambertMaterial();
    wettable(material, { dark: 0.5, shine: 1, roofed: true });
    const shader = { uniforms: {} as Record<string, unknown>, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader };
    material.onBeforeCompile(shader as never, null as never);
    expect(shader.vertexShader).toContain('vWetUp = normal.y');
    expect(shader.fragmentShader).toContain('diffuseColor.rgb *= mix(1.0, 0.50, wetHere)');
    expect(shader.fragmentShader).toContain('wetMirror * wetHere');
    expect(shader.uniforms.uWet).toBe(WET.uWet);
  });

  it('keeps the patch that was there first', () => {
    const material = new THREE.MeshLambertMaterial();
    let ran = false;
    material.onBeforeCompile = () => { ran = true; };
    wettable(material, { dark: 0.5, shine: 1 });
    material.onBeforeCompile({ uniforms: {}, vertexShader: '', fragmentShader: '' } as never, null as never);
    expect(ran).toBe(true);
  });

  it('leaves a clear sky exactly as it was, and never puts a lamp out', () => {
    for (let hour = 0; hour < 24; hour++) {
      const light = daylightAt(hour);
      expect(overcast(light, 0)).toBe(light);
      expect(overcast(light, 1).lamps).toBeGreaterThanOrEqual(light.lamps);
      expect(overcast(light, 1).sunStrength).toBeLessThan(light.sunStrength);
    }
  });
});
