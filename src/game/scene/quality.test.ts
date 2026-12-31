import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Governor, guessQuality, QUALITY } from './quality';
import { InstanceCuller } from './instanceculler';

const run = (g: Governor, fps: number, seconds: number) => {
  for (let i = 0; i < fps * seconds; i++) g.frame(1 / fps);
  return g.level;
};

describe('the automatic quality level', () => {
  it('guesses from the name of the chip', () => {
    expect(guessQuality('ANGLE (NVIDIA, NVIDIA GeForce RTX 3090/PCIe/SSE2, OpenGL 4.5.0)')).toBe('high');
    expect(guessQuality('ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11)')).toBe('low');
    expect(guessQuality('ANGLE (AMD, AMD Radeon(TM) Graphics Direct3D11)')).toBe('low');
    expect(guessQuality('ANGLE (AMD, AMD Radeon RX 6700 XT Direct3D11)')).toBe('high');
    expect(guessQuality('Google SwiftShader')).toBe('low');
    expect(guessQuality('')).toBe('medium');
  });

  it('keeps a level that runs well and steps down one that does not', () => {
    expect(run(new Governor('high'), 60, 60)).toBe('high');
    expect(run(new Governor('high'), 25, 10)).toBe('medium');
    expect(run(new Governor('high'), 25, 60)).toBe('low');
  });

  it('is not fooled by loading or by a hidden tab', () => {
    const g = new Governor('high');
    expect(run(g, 20, 3)).toBe('high');
    run(g, 60, 5);
    for (let i = 0; i < 20; i++) g.frame(3);
    expect(run(g, 60, 10)).toBe('high');
  });

  it('leaves the signed-off look whole at high', () => {
    expect(QUALITY.high).toMatchObject({ pixelRatio: 2, samples: 4, shadowMap: 4096, ao: true, bloom: true, fogFar: 2000, reach: Infinity });
  });
});

describe('the instance culler', () => {
  const row = () => {
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), 10);
    for (let i = 0; i < 10; i++) mesh.setMatrixAt(i, new THREE.Matrix4().makeTranslation(i * 100, 0, 0));
    return mesh;
  };
  const at = (mesh: THREE.InstancedMesh) =>
    Array.from({ length: mesh.count }, (_, i) => mesh.instanceMatrix.array[i * 16 + 12]).sort((a, b) => a - b);
  const shadow = (x: number) => ({
    centre: new THREE.Vector3(x, 0, 0), right: new THREE.Vector3(1, 0, 0), up: new THREE.Vector3(0, 0, 1), reach: 150,
  });

  it('draws every instance at an infinite reach, and casts only near ones', () => {
    const mesh = row();
    const culler = new InstanceCuller(mesh);
    culler.update({ x: 0, z: 0, reach: Infinity, shadow: shadow(500) });
    expect(at(mesh)).toEqual([0, 100, 200, 300, 400, 500, 600, 700, 800, 900]);
    expect(culler.casters).toBe(3);
    expect(Array.from({ length: 3 }, (_, i) => mesh.instanceMatrix.array[i * 16 + 12])).toEqual([400, 500, 600]);
  });

  it('follows the view, and gets back what it dropped', () => {
    const mesh = row();
    const culler = new InstanceCuller(mesh);
    culler.update({ x: 0, z: 0, reach: 210, shadow: shadow(0) });
    expect(at(mesh)).toEqual([0, 100, 200]);
    culler.update({ x: 900, z: 0, reach: 210, shadow: shadow(0) });
    expect(at(mesh)).toEqual([700, 800, 900]);
    expect(mesh.castShadow).toBe(false);
    culler.update({ x: 5000, z: 0, reach: 210, shadow: shadow(0) });
    expect(mesh.visible).toBe(false);
    culler.update({ x: 0, z: 0, reach: Infinity, shadow: shadow(0) });
    expect(mesh.count).toBe(10);
    expect(mesh.visible).toBe(true);
  });
});
