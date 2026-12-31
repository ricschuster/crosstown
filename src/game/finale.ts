import { FINALE_HOLD } from './constants';

/**
 * The end of the ladder: a card that says it is finished, once.
 *
 * Catching the last rival used to end in the same two words as catching the
 * first, and a caption. The city stays open afterwards, so this is not credits
 * and it takes nothing away: it stops the world, says what was done and what
 * is still out there, and hands the car back.
 *
 * It waits for a quiet moment, because the last claim usually ends with the
 * police still on you. Between the claim and that moment it is only owed, and
 * so it is across a reload: what is saved is that it has been *read*
 * (`FINALE_SEEN`), so a page closed with the card up shows it again.
 */
export class Finale {
  state: 'none' | 'owed' | 'up' = 'none';
  /** Seconds the card has been up. */
  shown = 0;

  owe(): void {
    if (this.state === 'none') this.state = 'owed';
  }

  /** One step. True while the card has the world stopped. */
  update(dt: number, quiet: boolean, confirm: boolean): boolean {
    if (this.state === 'owed' && quiet) {
      this.state = 'up';
      this.shown = 0;
      return true;
    }
    if (this.state !== 'up') return false;
    this.shown += dt;
    // Not on the first press it sees: somebody was still holding the button
    // for whatever they were doing when it came up.
    if (confirm && this.shown >= FINALE_HOLD) {
      this.state = 'none';
      return false;
    }
    return true;
  }
}

/** How a save says the card has been read, among the story's moments. */
export const FINALE_SEEN = 'finale';

export interface FinaleTotals {
  rivals: number;
  rep: number;
  cars: [number, number];
  boards: [number, number];
  cameras: [number, number];
  /** Car events won: the player's best place in each, against how many there are. */
  events: [number, number];
}

/** What is left to do, in words, or that there is nothing. */
export function leftToDo(totals: FinaleTotals): string {
  const left = ([have, of]: [number, number], one: string, many: string) =>
    of - have <= 0 ? null : `${of - have} ${of - have === 1 ? one : many}`;
  const parts = [
    left(totals.cars, 'car to find', 'cars to find'),
    left(totals.boards, 'board to smash', 'boards to smash'),
    left(totals.cameras, 'speed camera to set off', 'speed cameras to set off'),
    left(totals.events, 'event to win', 'events to win'),
  ].filter((part): part is string => part !== null);
  if (parts.length === 0) return 'There is nothing left to find or win. Drive it anyway.';
  const last = parts.pop()!;
  return `Still out there: ${parts.length > 0 ? `${parts.join(', ')} and ` : ''}${last}.`;
}
