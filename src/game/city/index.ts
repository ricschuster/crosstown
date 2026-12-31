import { CITY_SEED } from '../constants';
import { generateCity } from './generate';
import { unpackCity } from './pack';
import type { City } from './types';

export { generateCity } from './generate';
export { Rng } from './rng';
export type * from './types';

let pinned: City | null = null;

/**
 * The city, generated once from the pinned seed and shared from then on.
 *
 * Everything that asks wants the same one: the sim, the renderer and the map
 * tool have to agree on where a street is, or a car ends up in a building.
 *
 * Generating it takes seconds, so the game people download does not
 * (ADR-0014): there it has to have been loaded first, and the condition below
 * is what lets the bundler leave the generator out.
 */
export function kestrelBay(): City {
  if (!pinned) {
    if (import.meta.env.PROD) throw new Error('Kestrel Bay has not been loaded');
    pinned = generateCity(CITY_SEED);
  }
  return pinned;
}

/**
 * Fetch the city the build generated, and make it the one `kestrelBay` hands
 * out. `heard` is told what share of it has arrived, from 0 to 1.
 */
export async function loadKestrelBay(url: string, size: number, heard: (share: number) => void): Promise<City> {
  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error(`Kestrel Bay did not arrive (${response.status})`);
  let got = 0;
  const counted = response.body.pipeThrough(
    new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
      transform(chunk, out) {
        got += chunk.length;
        heard(Math.min(1, got / size));
        out.enqueue(chunk);
      },
    }),
  );
  // Unzipped here rather than by the server: a static host decides for itself
  // which files to compress, and one it has never heard of is not among them.
  const bytes = await new Response(counted.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  pinned = unpackCity(new Uint8Array(bytes));
  return pinned;
}
