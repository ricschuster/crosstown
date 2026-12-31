import type * as THREE from 'three';
import { Pass } from 'three/examples/jsm/postprocessing/Pass.js';

/**
 * Changes the scene's multisampling while the game runs.
 *
 * three.js fixes it when the renderer is built and keeps the target it draws
 * the scene into to itself, but hands that target to the first effect. So this
 * goes first, draws nothing, and remembers it. The change is made before a
 * frame and not here, because later effects still have to read this one.
 */
export class SceneSamples extends Pass {
  override needsSwap = false;
  private target: THREE.WebGLRenderTarget | null = null;

  override render(_renderer: THREE.WebGLRenderer, _write: THREE.WebGLRenderTarget, scene: THREE.WebGLRenderTarget): void {
    this.target = scene;
  }

  /** Call before each frame; does nothing unless the number changed. */
  want(samples: number): void {
    if (!this.target || this.target.samples === samples) return;
    this.target.samples = samples;
    // Rebuilt by the renderer, at the new count, when it is next drawn into.
    this.target.dispose();
  }
}
