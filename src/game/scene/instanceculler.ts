import * as THREE from 'three';

/** What one refresh is asked to keep: distances in world units. */
export interface CullView {
  /** Where the camera is. */
  x: number;
  z: number;
  /** Nothing further than this is drawn; `Infinity` draws the whole city. */
  reach: number;
  /** The sun's shadow frustum, as a square seen along the light. */
  shadow: { centre: THREE.Vector3; right: THREE.Vector3; up: THREE.Vector3; reach: number };
}

/**
 * Draws only the instances of a city-wide mesh that can be seen (alpha, E).
 *
 * There is one `InstancedMesh` per kind of building or prop for the whole
 * city, so three.js could only keep or drop all of them at once: a street
 * downtown drew every tree on the map, and drew them again into the shadow
 * map. Measured, that was more than half the frame.
 *
 * The matrices are kept in a master copy and packed into the instance buffer
 * in three runs: casters first, then the rest that is drawn, then nothing.
 * The mesh draws the first two, and the shadow pass draws the first alone.
 * With `reach` at `Infinity` the picture is the same as drawing everything.
 */
export class InstanceCuller {
  private readonly master: Float32Array;
  private readonly spheres: Float32Array;
  private readonly order: Uint32Array;
  private readonly total: number;
  /** How many of the packed instances are shadow casters. */
  casters: number;

  constructor(readonly mesh: THREE.InstancedMesh) {
    this.total = mesh.count;
    this.casters = mesh.count;
    this.master = (mesh.instanceMatrix.array as Float32Array).slice();
    this.order = new Uint32Array(this.total).map((_, i) => i);
    this.spheres = new Float32Array(this.total * 4);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    const geometry = mesh.geometry;
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    const matrix = new THREE.Matrix4();
    const sphere = new THREE.Sphere();
    for (let i = 0; i < this.total; i++) {
      sphere.copy(geometry.boundingSphere!).applyMatrix4(matrix.fromArray(this.master, i * 16));
      this.spheres.set([sphere.center.x, sphere.center.y, sphere.center.z, sphere.radius], i * 4);
    }

    let drawn = 0;
    mesh.onBeforeShadow = () => {
      drawn = mesh.count;
      mesh.count = this.casters;
    };
    mesh.onAfterShadow = () => {
      mesh.count = drawn;
    };
  }

  /** Repack for a view. Uploads only when the set or its order changed. */
  update(view: CullView): void {
    const { spheres, order, total } = this;
    const casting: number[] = [];
    const plain: number[] = [];
    for (let i = 0; i < total; i++) {
      const x = spheres[i * 4];
      const y = spheres[i * 4 + 1];
      const z = spheres[i * 4 + 2];
      const r = spheres[i * 4 + 3];
      if (view.reach !== Infinity && Math.hypot(x - view.x, z - view.z) - r > view.reach) continue;
      (this.casts(view.shadow, x, y, z, r) ? casting : plain).push(i);
    }
    this.casters = casting.length;
    const drawn = casting.length + plain.length;
    let changed = false;
    for (let slot = 0; slot < drawn; slot++) {
      const from = slot < casting.length ? casting[slot] : plain[slot - casting.length];
      if (order[slot] === from) continue;
      order[slot] = from;
      changed = true;
      const array = this.mesh.instanceMatrix.array as Float32Array;
      for (let k = 0; k < 16; k++) array[slot * 16 + k] = this.master[from * 16 + k];
    }
    if (changed) this.mesh.instanceMatrix.needsUpdate = true;
    if (changed || this.mesh.count !== drawn) {
      this.mesh.count = drawn;
      this.bound(drawn);
    }
    this.mesh.visible = drawn > 0;
    this.mesh.castShadow = this.casters > 0;
  }

  /** Inside the frustum seen along the sun, however far up-sun it stands. */
  private casts(shadow: CullView['shadow'], x: number, y: number, z: number, r: number): boolean {
    const { centre, right, up, reach } = shadow;
    const dx = x - centre.x;
    const dy = y - centre.y;
    const dz = z - centre.z;
    return (
      Math.abs(dx * right.x + dy * right.y + dz * right.z) - r < reach &&
      Math.abs(dx * up.x + dy * up.y + dz * up.z) - r < reach
    );
  }

  /** A sphere round what is drawn, so the whole mesh can still be dropped. */
  private bound(drawn: number): void {
    const box = new THREE.Box3();
    const at = new THREE.Vector3();
    let r = 0;
    for (let slot = 0; slot < drawn; slot++) {
      const i = this.order[slot] * 4;
      box.expandByPoint(at.set(this.spheres[i], this.spheres[i + 1], this.spheres[i + 2]));
      r = Math.max(r, this.spheres[i + 3]);
    }
    const sphere = (this.mesh.boundingSphere ??= new THREE.Sphere());
    box.getBoundingSphere(sphere);
    sphere.radius += r;
  }
}
