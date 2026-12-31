/**
 * One design for the HUD and the menus (#586): the colours, the type, the one
 * panel shape and the spacing.
 *
 * The HUD is a canvas and the menus are elements, so the same values are needed
 * twice. They are written here and mirrored as custom properties at the top of
 * `style.css`; `hudstyle.test.ts` fails when the two part company.
 */
export const COLOUR = {
  /** Behind anything that has to be read: dark enough for a noon sky. */
  panel: 'rgba(7, 13, 21, 0.8)',
  /** Behind a list, or a page of words. */
  solid: 'rgba(7, 13, 21, 0.92)',
  /** Where you are, what is yours, and navigation. */
  accent: '#7fe3ff',
  good: '#5adc82',
  warn: '#ffd166',
  hot: '#ffa23a',
  bad: '#ff6b57',
  text: '#ffffff',
  /** Labels and second lines. No fainter than this on a panel. */
  soft: 'rgba(255, 255, 255, 0.76)',
  /** The empty part of a bar. */
  track: 'rgba(255, 255, 255, 0.2)',
} as const;

/** A system stack: nothing to download, nothing to license. */
export const FACE = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** The sizes there are, on the HUD's 1024 x 640. Nothing is smaller than 12. */
export const SIZE = { label: 12, body: 15, title: 22, number: 30, big: 54 } as const;

/** Between a panel and the edge of the screen, between two panels, and inside one. */
export const EDGE = 24;
export const GAP = 6;
export const PAD = 14;

/** How far a panel's cut corners come in. */
export const CUT = 12;

export function type(size: number, weight = 600): string {
  return `${weight} ${size}px ${FACE}`;
}

/**
 * The one shape: two opposite corners cut, so a tall panel looks machined and a
 * bar cut over its whole height is a slanted bar.
 */
export function angled(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  rise = Math.min(CUT, h),
): void {
  const cut = Math.min(CUT, h);
  ctx.beginPath();
  ctx.moveTo(x + cut, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + h - rise);
  ctx.lineTo(x + w - cut, y + h);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x, y + rise);
  ctx.closePath();
}

/**
 * A panel: the shape, a thin outline, and a lit edge along the top.
 *
 * The glow is a wide faint stroke under a narrow bright one rather than
 * `shadowBlur`, which costs a blur per panel per frame.
 */
export function panel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  edge: string = COLOUR.accent,
  fill: string = COLOUR.panel,
): void {
  const alpha = ctx.globalAlpha;
  angled(ctx, x, y, w, h);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = edge;
  ctx.lineWidth = 1;
  ctx.globalAlpha = alpha * 0.35;
  ctx.stroke();

  const cut = Math.min(CUT, h);
  ctx.beginPath();
  ctx.moveTo(x, y + cut);
  ctx.lineTo(x + cut, y);
  ctx.lineTo(x + w, y);
  ctx.lineWidth = 6;
  ctx.globalAlpha = alpha * 0.22;
  ctx.stroke();
  ctx.lineWidth = 2;
  ctx.globalAlpha = alpha;
  ctx.stroke();
}

/** A bar with something in it. */
export function meter(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  full: number,
  colour: string,
): void {
  ctx.fillStyle = COLOUR.track;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = colour;
  ctx.fillRect(x, y, w * Math.max(0, Math.min(1, full)), h);
}

/** Whether the player has asked their system for less movement. */
const still = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;

export function calm(): boolean {
  return still?.matches ?? false;
}
