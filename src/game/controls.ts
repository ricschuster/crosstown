/**
 * The controls, in words. One list, because the map and the menus both print
 * it and two lists of the same keys drift apart: the page used to say Q opened
 * the Quick Menu for months after it had moved to L.
 */
export const CONTROLS: readonly (readonly [string, string])[] = [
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
