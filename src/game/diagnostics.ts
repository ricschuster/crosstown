import { VERSION } from './version';

/** Where a tester says what went wrong. */
export const ISSUES_URL = 'https://github.com/ricschuster/crosstown/issues';

/**
 * What a bug report needs and a tester would not think to say.
 *
 * It is shown in full before it is copied, and it holds nothing about the
 * person: which build, which browser and graphics card, how the game is set,
 * and where in Kestrel Bay the car is. Nothing is ever sent; the player pastes
 * it if they want to.
 */
export interface Diagnosis {
  browser: string;
  graphics: string;
  /** Drawing size in pixels. */
  size: string;
  quality: string;
  /** Whether saves survive the tab. */
  saves: boolean;
  /** Where the game had got to; absent when it never started. */
  game?: { car: string; x: number; z: number; hour: number; rep: number; beaten: number; doing: string };
  error?: string;
}

export function diagnosticText(d: Diagnosis): string {
  const lines = [
    `Crosstown ${VERSION}`,
    `Browser: ${d.browser}`,
    `Graphics: ${d.graphics}`,
    `Size: ${d.size}, quality ${d.quality}`,
    `Saves kept: ${d.saves ? 'yes' : 'no'}`,
  ];
  if (d.game) {
    const { car, x, z, hour, rep, beaten, doing } = d.game;
    lines.push(
      `Game: ${doing}, ${car} at ${Math.round(x)}, ${Math.round(z)}, hour ${hour.toFixed(1)}`,
      `Progress: ${rep} Rep, ${beaten} rivals beaten`,
    );
  }
  if (d.error) lines.push(`Error: ${d.error}`);
  return lines.join('\n');
}

/** The graphics card, as far as the browser will say. */
export function graphicsName(gl: WebGLRenderingContext | WebGL2RenderingContext | null): string {
  if (!gl) return 'no WebGL';
  const named = gl.getExtension('WEBGL_debug_renderer_info');
  return String(gl.getParameter(named ? named.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? 'unknown');
}
