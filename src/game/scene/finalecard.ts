import { HEIGHT, WIDTH } from '../constants';
import { controlName } from '../controls';
import { leftToDo } from '../finale';
import type { CityWorld } from '../cityworld';
import { COLOUR, PAD, SIZE, panel, type } from './hudstyle';

const W = 620;
const H = 372;

/** The card at the end of the ladder. It has the screen to itself: nothing is moving under it. */
export function drawFinale(ctx: CanvasRenderingContext2D, world: CityWorld): void {
  const totals = world.finaleTotals;
  const x = (WIDTH - W) / 2;
  const y = (HEIGHT - H) / 2 - 30;
  const mid = WIDTH / 2;
  const say = (text: string, at: number, down: number, size: number, weight: number, colour: string) => {
    ctx.font = type(size, weight);
    ctx.fillStyle = colour;
    ctx.fillText(text, at, down);
  };

  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.globalAlpha = Math.min(1, world.finale.shown * 4);
  panel(ctx, x, y, W, H, COLOUR.warn, COLOUR.solid);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  say('LADDER CLEARED', mid, y + 42, SIZE.body, 700, COLOUR.warn);
  say('THE BAY IS YOURS', mid, y + 98, SIZE.big, 800, COLOUR.text);
  say(`All ${totals.rivals} rivals beaten, and every one of their cars taken.`, mid, y + 130, SIZE.body, 600, COLOUR.soft);

  const of = ([have, all]: [number, number]) => `${have.toLocaleString('en-US')} / ${all.toLocaleString('en-US')}`;
  const cells: [string, string][] = [
    ['REP', totals.rep.toLocaleString('en-US')],
    ['CARS', of(totals.cars)],
    ['BOARDS', of(totals.boards)],
    ['CAMERAS', of(totals.cameras)],
    ['EVENTS WON', of(totals.events)],
  ];
  const cell = (W - PAD * 2) / cells.length;
  cells.forEach(([label, value], i) => {
    const at = x + PAD + cell * (i + 0.5);
    say(value, at, y + 192, SIZE.title, 700, COLOUR.text);
    say(label, at, y + 214, SIZE.label, 600, COLOUR.soft);
  });

  say('The city stays open.', mid, y + 262, SIZE.body, 700, COLOUR.accent);
  // Two lines at most: broken at the comma nearest the middle when it is long.
  const left = leftToDo(totals);
  ctx.font = type(SIZE.body);
  if (ctx.measureText(left).width <= W - PAD * 2) say(left, mid, y + 286, SIZE.body, 600, COLOUR.text);
  else {
    const cut = left.lastIndexOf(', ') + 1;
    say(left.slice(0, cut), mid, y + 286, SIZE.body, 600, COLOUR.text);
    say(left.slice(cut + 1), mid, y + 308, SIZE.body, 600, COLOUR.text);
  }
  say(`${controlName('confirm')}  -  keep driving`, mid, y + H - 24, SIZE.body, 700, COLOUR.text);
  ctx.globalAlpha = 1;
}
