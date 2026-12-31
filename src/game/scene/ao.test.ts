import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
// @ts-expect-error - three ships this file but no types for it
import { WebGLOutput } from 'three/src/renderers/webgl/WebGLOutput.js';
import { AoPass } from './ao';

/** Enough of a renderer to count what gets drawn, since there is no GL here. */
function fakeRenderer() {
  const draws: (THREE.WebGLRenderTarget | null)[] = [];
  let target: THREE.WebGLRenderTarget | null = null;
  const renderer = {
    setRenderTarget: vi.fn((t: THREE.WebGLRenderTarget | null) => {
      target = t;
    }),
    render: vi.fn(() => {
      draws.push(target);
    }),
  };
  return { draws, renderer: renderer as unknown as THREE.WebGLRenderer };
}

const targets = () => [new THREE.WebGLRenderTarget(8, 8), new THREE.WebGLRenderTarget(8, 8)] as const;

describe('ambient occlusion pass', () => {
  // three 0.186 stopped keeping the scene's depth unless a pass asks for it.
  // This one did not ask, drew nothing, and the city was gone from the screen
  // for months with every test passing. So this goes through three's own
  // output code rather than a copy of what it is thought to do.
  it('is given the scene depth by three, and draws the frame on', () => {
    const pass = new AoPass(new THREE.PerspectiveCamera());
    const output = new WebGLOutput(THREE.HalfFloatType, 8, 8, true, true, false);
    output.setEffects([pass]);

    const { draws, renderer } = fakeRenderer();
    const [write, read] = targets();
    pass.render(renderer, write, read);

    expect(draws.at(-1)).toBe(write);
    expect(pass.needsSwap).toBe(true);
  });

  it('leaves the frame alone when there is no depth to read', () => {
    const pass = new AoPass(new THREE.PerspectiveCamera());
    const { draws, renderer } = fakeRenderer();
    const [write, read] = targets();
    pass.render(renderer, write, read);

    expect(draws).toEqual([]);
    expect(pass.needsSwap).toBe(false);
  });
});
