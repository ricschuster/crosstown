import { compose } from './compose';
import type { Track } from './score';

/** Writes the music off the page, where a second of arithmetic is nobody's dropped frame. */
const scope = self as unknown as {
  onmessage: ((e: MessageEvent<Track>) => void) | null;
  postMessage(message: unknown, transfer: Transferable[]): void;
};

scope.onmessage = ({ data: track }) => {
  const piece = compose(track);
  scope.postMessage({ track, ...piece }, [piece.left.buffer, piece.right.buffer]);
};
