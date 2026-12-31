import { describe, expect, it } from 'vitest';
import css from '../../style.css?raw';
import hud from './hud.ts?raw';
import { COLOUR, FACE, SIZE } from './hudstyle';

// The menus' copy of the design values, which nothing else would notice drifting.

describe('one design for the HUD and the menus', () => {
  it.each(Object.entries(COLOUR))('%s is the same in style.css', (name, value) => {
    expect(css).toContain(`--${name}: ${value};`);
  });

  it('uses one typeface, and nothing too small to read', () => {
    expect(css).toContain(`--face: ${FACE};`);
    expect(Math.min(...Object.values(SIZE))).toBeGreaterThanOrEqual(12);
  });
});

describe('the HUD draws only with the shared type', () => {
  it('has no font or size of its own', () => {
    expect(hud).not.toMatch(/px (system-ui|ui-monospace)/);
    for (const [, size] of hud.matchAll(/\btype\((\d+)/g)) expect(Number(size)).toBeGreaterThanOrEqual(12);
  });
});
