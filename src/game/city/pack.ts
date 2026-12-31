import type { City } from './types';

/**
 * A finished city as bytes, and back again (ADR-0014).
 *
 * Generating Kestrel Bay takes seconds, and every visitor was waiting for the
 * same answer. The production build works it out once and ships it; this is the
 * format it travels in. `generate.ts` stays the only place a city comes from:
 * nothing packed is ever checked in, so there is no copy to go stale.
 *
 * The format knows nothing about cities. It takes any tree of plain values,
 * which is why a new field on `City` needs no change here, and it gives back
 * the same tree to the last bit: the same key order, the same `undefined`s,
 * the same doubles. Two things are not carried, and both are checked for
 * rather than lost: a number JSON cannot write (NaN, infinity, minus zero),
 * and a class. One object used in two places comes back as two equal ones.
 *
 * Stored by column rather than by object - every x of every pillar together,
 * then every z - because like next to like is what makes it small, and because
 * a city is mostly long lists of the same few shapes.
 */
type Column =
  | { n: number[] }
  | { s: string[]; at: number[] }
  | { b: number[] }
  /** Values with nothing in them, `undefined` or `null`, and how many. */
  | { u: number }
  | { z: number }
  /** Arrays: how long each is, then everything in them end to end. */
  | { a: number[]; of: Column }
  /** Objects that all have these keys, in this order. */
  | { k: string[]; of: Column[] }
  /** A height field, kept out of the JSON: its length and its row length. */
  | { f: { length: number; row: number }[] }
  /** A mix: which of the columns each value comes from. */
  | { m: number[]; of: Column[] };

/** The packed form, before compression. */
export function packCity(city: City): Uint8Array<ArrayBuffer> {
  const fields: Float32Array[] = [];
  const json = new TextEncoder().encode(JSON.stringify(toColumn([city], fields, city.terrain.cols)));
  const bulk = fields.reduce((sum, field) => sum + field.length * 4, 0);
  const out = new Uint8Array(4 + json.length + bulk);
  new DataView(out.buffer).setUint32(0, json.length, true);
  out.set(json, 4);
  let at = 4 + json.length;
  for (const field of fields) {
    out.set(squeeze(field, city.terrain.cols), at);
    at += field.length * 4;
  }
  return out;
}

export function unpackCity(bytes: Uint8Array<ArrayBuffer>): City {
  const size = new DataView(bytes.buffer, bytes.byteOffset).getUint32(0, true);
  const column = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + size))) as Column;
  const bulk = { bytes, at: 4 + size };
  return fromColumn(column, bulk)[0] as City;
}

function kindOf(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (value instanceof Float32Array) return 'field';
  if (typeof value !== 'object') return typeof value;
  if (Object.getPrototypeOf(value) !== Object.prototype) throw new Error('A city holds plain data only');
  return `{${Object.keys(value).join()}`;
}

function toColumn(values: unknown[], fields: Float32Array[], row: number): Column {
  const kinds = values.map(kindOf);
  const found = [...new Set(kinds)];
  if (found.length > 1) {
    const which = new Map(found.map((kind, i) => [kind, i]));
    return {
      m: kinds.map((kind) => which.get(kind) as number),
      of: found.map((kind) => toColumn(values.filter((_, i) => kinds[i] === kind), fields, row)),
    };
  }
  switch (found[0]) {
    case undefined: // an array of nothing
    case 'undefined':
      return { u: values.length };
    case 'null':
      return { z: values.length };
    case 'number': {
      const bad = (values as number[]).find((v) => !Number.isFinite(v) || Object.is(v, -0));
      if (bad !== undefined) throw new Error(`A city cannot be packed with ${bad} in it`);
      return { n: values as number[] };
    }
    case 'boolean':
      return { b: values.map(Number) };
    case 'string': {
      const words = [...new Set(values as string[])];
      const which = new Map(words.map((word, i) => [word, i]));
      return { s: words, at: (values as string[]).map((word) => which.get(word) as number) };
    }
    case 'array':
      return { a: (values as unknown[][]).map((v) => v.length), of: toColumn((values as unknown[][]).flat(), fields, row) };
    case 'field':
      fields.push(...(values as Float32Array[]));
      return { f: (values as Float32Array[]).map((v) => ({ length: v.length, row })) };
    default: {
      if (!found[0].startsWith('{')) throw new Error(`A city cannot be packed with a ${found[0]} in it`);
      const objects = values as Record<string, unknown>[];
      const keys = Object.keys(objects[0]);
      return { k: keys, of: keys.map((key) => toColumn(objects.map((o) => o[key]), fields, row)) };
    }
  }
}

function fromColumn(column: Column, bulk: { bytes: Uint8Array; at: number }): unknown[] {
  if ('n' in column) return column.n;
  if ('b' in column) return column.b.map((v) => v === 1);
  if ('u' in column) return new Array<unknown>(column.u).fill(undefined);
  if ('z' in column) return new Array<unknown>(column.z).fill(null);
  if ('s' in column) return column.at.map((i) => column.s[i]);
  if ('a' in column) {
    const all = fromColumn(column.of, bulk);
    let at = 0;
    return column.a.map((length) => all.slice(at, (at += length)));
  }
  if ('f' in column) {
    return column.f.map(({ length, row }) => {
      const field = unsqueeze(bulk.bytes, bulk.at, length, row);
      bulk.at += length * 4;
      return field;
    });
  }
  const parts = column.of.map((part) => fromColumn(part, bulk));
  if ('m' in column) {
    const next = parts.map(() => 0);
    return column.m.map((i) => parts[i][next[i]++]);
  }
  const { k } = column;
  return Array.from({ length: parts[0]?.length ?? 0 }, (_, i) => {
    const object: Record<string, unknown> = {};
    for (let j = 0; j < k.length; j++) object[k[j]] = parts[j][i];
    return object;
  });
}

/**
 * A height field, made easy to compress without losing a bit of it.
 *
 * Each height is guessed from the three before it - left, above, and the one
 * between - as if the ground were a flat slope, and what is kept is how far off
 * the guess was, counted in float steps. Ground is smooth, so that is a small
 * number, and its four bytes are filed apart so the empty ones sit together.
 */
function squeeze(field: Float32Array, row: number): Uint8Array {
  const bits = new Int32Array(field.buffer, field.byteOffset, field.length);
  const out = new Uint8Array(field.length * 4);
  const guess = guesser(field, row);
  const n = field.length;
  for (let i = 0; i < n; i++) {
    const off = (bits[i] - guess(i)) | 0;
    const folded = (off << 1) ^ (off >> 31); // sign last, so -1 is as small as 1
    for (let p = 0; p < 4; p++) out[p * n + i] = folded >>> (p * 8);
  }
  return out;
}

function unsqueeze(bytes: Uint8Array, at: number, n: number, row: number): Float32Array {
  const field = new Float32Array(n);
  const bits = new Int32Array(field.buffer);
  const guess = guesser(field, row);
  for (let i = 0; i < n; i++) {
    const folded =
      bytes[at + i] | (bytes[at + n + i] << 8) | (bytes[at + 2 * n + i] << 16) | (bytes[at + 3 * n + i] << 24);
    bits[i] = (guess(i) + ((folded >>> 1) ^ -(folded & 1))) | 0;
  }
  return field;
}

/** The bits of the float this place would hold if the ground went on as it was. */
function guesser(field: Float32Array, row: number): (i: number) => number {
  const float = new Float32Array(1);
  const bits = new Int32Array(float.buffer);
  return (i) => {
    const left = i % row > 0 ? field[i - 1] : 0;
    const above = i >= row ? field[i - row] : 0;
    const between = i % row > 0 && i >= row ? field[i - row - 1] : 0;
    float[0] = left + above - between;
    return bits[0];
  };
}
