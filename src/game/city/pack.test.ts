import { describe, expect, it } from 'vitest';
import { kestrelBay } from './index';
import { packCity, unpackCity } from './pack';
import type { City } from './types';

/** Every number, word and key in order, so nothing can be equal and different. */
function sameTree(a: unknown, b: unknown, path = 'city'): string | null {
  if (typeof a !== 'object' || a === null || typeof b !== 'object' || b === null) {
    return Object.is(a, b) ? null : `${path}: ${String(a)} became ${String(b)}`;
  }
  if (Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return `${path} changed type`;
  if (a instanceof Float32Array && b instanceof Float32Array) {
    if (a.length !== b.length) return `${path} changed length`;
    const at = a.findIndex((v, i) => !Object.is(v, b[i]));
    return at < 0 ? null : `${path}[${at}] changed`;
  }
  const keys = Object.keys(a);
  if (keys.join() !== Object.keys(b).join()) return `${path} changed keys`;
  for (const key of keys) {
    const found = sameTree((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key], `${path}.${key}`);
    if (found) return found;
  }
  return null;
}

describe('the city as it is shipped (ADR-0014)', () => {
  it('comes back exactly as it was generated', () => {
    const city = kestrelBay();
    expect(sameTree(city, unpackCity(packCity(city)))).toBeNull();
  }, 30_000);

  it('keeps an absent key and an undefined one apart, and empty lists empty', () => {
    const odd = { terrain: { cols: 2, cells: new Float32Array([1, -2.5, 0, 1e-9]) }, list: [{ a: 1, b: undefined }, { a: 0.1 }, null, 'x', true, []] };
    expect(sameTree(odd, unpackCity(packCity(odd as unknown as City)))).toBeNull();
  });

  it('refuses what it would lose', () => {
    const holding = (value: unknown) => () => packCity({ terrain: { cols: 1 }, value } as unknown as City);
    expect(holding(NaN)).toThrow();
    expect(holding(-0)).toThrow();
    expect(holding(new Map())).toThrow();
  });
});
