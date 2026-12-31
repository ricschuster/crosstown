import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { markPane } from './nightglass';

describe('markPane', () => {
  const paneOf = (g: THREE.BufferGeometry) => [...new Set(g.getAttribute('pane').array)];

  it('gives a window one number, so it is lit or dark as a whole', () => {
    expect(paneOf(markPane(new THREE.BoxGeometry(1.4, 1.6, 0.1), 7))).toEqual([7]);
  });

  it('marks a wall of glass to be cut into bays and floors', () => {
    expect(paneOf(markPane(new THREE.BoxGeometry(20, 60, 20), 7))).toEqual([-1]);
  });
});
