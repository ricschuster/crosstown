/**
 * The controls, in words. One list per device, because the map and the menus
 * both print them and two lists of the same keys drift apart: the page used to
 * say Q opened the Quick Menu for months after it had moved to L.
 */
export type Device = 'keys' | 'touch' | 'pad';

/**
 * What was last played with, which is what the words should talk about.
 * `padId` is what the browser calls the pad, for the letters on its buttons.
 */
export const using: { device: Device; padId: string } = { device: 'keys', padId: '' };

/** The controls a line of help names. */
type Named = 'confirm' | 'map' | 'pause' | 'quick' | 'quickRow' | 'quickBack' | 'nitro' | 'skip' | 'look';

const KEYS: Record<Named, string> = {
  confirm: 'ENTER',
  map: 'TAB',
  pause: 'ESC',
  quick: 'L',
  quickRow: 'I / K',
  quickBack: 'J',
  nitro: 'SHIFT',
  skip: 'H',
  look: 'B',
};

const TOUCH: Record<Named, string> = {
  ...KEYS,
  confirm: 'MIDDLE BUTTON',
  map: 'MAP',
  pause: 'II',
  quick: 'MENU',
  nitro: 'N2O',
};

const LETTERS: Record<Named, string> = {
  confirm: 'X',
  map: 'Y',
  pause: 'START',
  quick: 'D-PAD RIGHT',
  quickRow: 'UP / DOWN',
  quickBack: 'LEFT',
  nitro: 'A',
  skip: 'RIGHT STICK CLICK',
  look: 'B',
};

const SHAPES: Record<Named, string> = {
  ...LETTERS,
  confirm: 'SQUARE',
  map: 'TRIANGLE',
  pause: 'OPTIONS',
  nitro: 'CROSS',
  look: 'CIRCLE',
};

/** The maker whose buttons have shapes on them, by the number USB knows it by. */
const shaped = () => /054c/i.test(using.padId);

/** What to call a control, on what is being played with. */
export function controlName(id: Named): string {
  if (using.device === 'pad') return (shaped() ? SHAPES : LETTERS)[id];
  return (using.device === 'touch' ? TOUCH : KEYS)[id];
}

const KEY_ROWS: readonly (readonly [string, string])[] = [
  ['ARROWS / WASD', 'drive'],
  ['SHIFT', 'nitrous'],
  ['ENTER', 'start what you are parked on'],
  ['UP + DOWN', 'burnout: starts it too'],
  ['I J K L', 'Quick Menu: L opens and selects'],
  ['TAB', 'hold for the map'],
  ['B', 'look back'],
  ['ESC / P', 'pause'],
  ['M', 'sound on or off'],
  ['F', 'fullscreen'],
];

/** The whole list, as a control and what it does. */
export function controlRows(): readonly (readonly [string, string])[] {
  if (using.device !== 'pad') return KEY_ROWS;
  const [go, stop, boost] = shaped() ? ['R2', 'L2', 'R1'] : ['RT', 'LT', 'RB'];
  return [
    ['LEFT STICK', 'steer'],
    [`${go} / ${stop}`, 'go / brake and reverse'],
    [`${controlName('nitro')} / ${boost}`, 'nitrous'],
    [controlName('confirm'), 'start what you are parked on'],
    [`${stop} + ${go}`, 'burnout: starts it too'],
    ['D-PAD', 'Quick Menu: right selects'],
    [controlName('map'), 'hold for the map'],
    [controlName('look'), 'look back'],
    [controlName('pause'), 'pause'],
  ];
}
