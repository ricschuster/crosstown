import { EVERY_SOUND, soundNamed, type Samples } from './synth';

/**
 * Makes the effects off the page, as `composer.ts` does the music. On the page
 * they were a quarter of a second of nothing on the first key press, and then
 * a dropped frame each for the crashes and the rest. The loops go first,
 * because those are what the car is waiting for.
 */
const scope = self as unknown as {
  onmessage: ((e: MessageEvent<number>) => void) | null;
  postMessage(message: Made, transfer: Transferable[]): void;
};

export interface Made {
  name: string;
  samples: Samples;
}

scope.onmessage = ({ data: rate }) => {
  for (const name of EVERY_SOUND) {
    const samples = soundNamed(rate, name);
    scope.postMessage({ name, samples }, [samples.buffer]);
  }
};
