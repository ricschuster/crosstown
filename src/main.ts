import './style.css';
import { WIDTH, HEIGHT } from './game/constants';
import { showFailure } from './failure';
import { Loading, painted } from './loading';
import { onSettings } from './game/settings';

const found = document.getElementById('game');
if (!(found instanceof HTMLCanvasElement)) {
  throw new Error('#game canvas element not found');
}
// bind the narrowed type explicitly; the guard above does not narrow inside boot()
const canvas: HTMLCanvasElement = found;

canvas.width = WIDTH;
canvas.height = HEIGHT;

/**
 * Boot Kestrel Bay (ADR-0004, ADR-0006).
 *
 * There is one game now and it is the city, so `/` is it, behind a title
 * screen, and there is no query string to know about. Any query string goes
 * straight in, because every one of them is for a tool. `?renderer=city` is the one thing that survives
 * the switch: it flies a free camera over the map with no car in it, which is
 * how the generator gets looked at rather than played. `&view=...` picks one
 * of the named viewpoints the screenshot tool uses. `?debug` is for tools, not
 * for playing: it turns on the telemetry recorder in a built game.
 *
 * The WebGL canvas is inserted *behind* the 2D one, which stays as the HUD
 * layer and as the surface the touch controls are hit-tested against (#89).
 */
async function boot(stage: HTMLElement): Promise<void> {
  const loading = new Loading(stage);
  const params = new URLSearchParams(location.search);
  const free = params.get('renderer') === 'city';

  // Asked on a canvas of its own: a context, once made, fixes what the
  // canvas is, and the renderer wants to choose its own settings.
  if (!document.createElement('canvas').getContext('webgl2')) {
    showFailure(stage, 'no-webgl');
    return;
  }

  // The city is data in a built game and generated in dev (ADR-0014). Asked for
  // together with the code, so neither waits for the other.
  const shipped = document.querySelector<HTMLLinkElement>('link#city');
  loading.say('Fetching the city', 0);
  const [{ CityView }, city, { parseLook }] = await Promise.all([
    import('./game/scene/cityview'),
    import('./game/city/index').then(({ kestrelBay, loadKestrelBay }) =>
      shipped
        ? loadKestrelBay(shipped.href, Number(shipped.dataset.size), (share) => loading.say('Fetching the city', share * FETCHED))
        : kestrelBay(),
    ),
    import('./game/scene/look'),
  ]);

  // Building the scene holds the page still, so the words have to be on
  // screen before it starts.
  loading.say('Building the streets', FETCHED);
  await painted();

  const gl = document.createElement('canvas');
  gl.id = 'game3d';
  stage.insertBefore(gl, canvas);
  canvas.style.background = 'transparent';

  const view = new CityView(gl, city, parseLook(params.get('look')));
  view.onCrash = (error) => showFailure(stage, 'crash', error);
  gl.addEventListener('webglcontextlost', () => {
    view.setMode('paused');
    showFailure(stage, 'context-lost');
  });

  if (free) {
    canvas.style.display = 'none'; // nothing to overlay on the free camera
  } else {
    const [{ CityWorld }, { Hud }, { FrontDoor, hasFrontDoor }] = await Promise.all([
      import('./game/cityworld'),
      import('./game/scene/hud'),
      import('./game/frontdoor'),
    ]);
    const hud = new Hud(canvas.getContext('2d') as CanvasRenderingContext2D);
    const world = new CityWorld(city, { weather: true });
    onSettings((settings) => {
      world.difficulty = settings.difficulty;
    });
    // The HUD canvas doubles as the touch layer: it is where the on-screen
    // controls are drawn, and hit-testing has to happen in the same
    // coordinates as the drawing (#89).
    view.drive(world, hud, canvas);
    if (hasFrontDoor(params)) new FrontDoor(stage, view, world, gl).showTitle();
    // A handle on the running sim, so the screenshot tools can set up a shot
    // that would otherwise have to be driven into by luck - a takedown, a
    // roadblock, a wreck. Dev only: this is scaffolding for looking at
    // things, not an API, and it is not in the built bundle.
    if (import.meta.env.DEV) {
      (globalThis as Record<string, unknown>).crosstown = { world, view, city };
    }
    // The telemetry recorder (#347): F9 to start and stop. Always there in dev,
    // and in a built game behind `?debug`, so a recording can be made of the
    // build people actually play. Loaded only when asked for, so nobody else
    // downloads it.
    if (import.meta.env.DEV || params.has('debug')) {
      const { recordOnF9 } = await import('./game/telemetryrecorder');
      recordOnF9(world, view, stage);
    }
  }

  const named = params.get('view');
  const views = ['aerial', 'downtown', 'bridge', 'street', 'overpass'] as const;
  const picked = views.find((v) => v === named);
  if (picked) view.look(picked);

  /**
   * Match both canvases to whatever size the stage came out.
   *
   * The 3D renderer takes the size directly. The HUD is drawn in a fixed
   * 1024x640 space - every position in `hud.ts` and every touch region in
   * `touch.ts` is written in it - so rather than teach all of that about a
   * variable size, the *backing store* grows and a transform maps the fixed
   * space onto it. The drawing code does not know anything happened and the
   * HUD is crisp instead of a 1024-wide image stretched over a 2560-wide
   * monitor.
   *
   * `.stage` holds the aspect ratio at 1024/640, so the two scales are equal
   * and nothing is distorted. Setting `width` or `height` on a canvas resets
   * its 2D state, transform included, which is why the transform is applied
   * after and on every resize rather than once at boot.
   */
  const fit = () => {
    const width = stage.clientWidth || WIDTH;
    const height = stage.clientHeight || HEIGHT;
    view.resize(width, height);
    if (free) return;
    const dpr = Math.min(devicePixelRatio, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    const ctx = canvas.getContext('2d');
    if (ctx) ctx.setTransform(canvas.width / WIDTH, 0, 0, canvas.height / HEIGHT, 0, 0);
  };
  fit();
  addEventListener('resize', fit);

  // F for fullscreen. Not routed through the game's own input handling: this
  // is the page, not the car, and `requestFullscreen` has to be called from a
  // user gesture or the browser refuses it.
  addEventListener('keydown', (e) => {
    if (e.key !== 'f' && e.key !== 'F') return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    const host = stage.parentElement ?? stage;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void host.requestFullscreen?.().catch(() => {});
  });
  // Leaving fullscreen does not always fire `resize` on its own.
  document.addEventListener('fullscreenchange', fit);

  loading.say('Turning the lights on', BUILT);
  await painted();
  view.start();
  // The first frame is the slow one, and it is drawn before this comes back.
  await painted();
  loading.done();
}

/** How far along the bar each part ends: roughly its share of the wait. */
const FETCHED = 0.6;
const BUILT = 0.85;

/**
 * Register the service worker (#98).
 *
 * Production only: in dev the worker would sit in front of Vite's module
 * graph and serve yesterday's code back to you, which is a debugging session
 * nobody enjoys. It is deliberately fire-and-forget - a browser that refuses
 * it, or a page served over plain HTTP, gets the game without the offline part
 * rather than an error.
 */
function installWorker(): void {
  if (import.meta.env.DEV) return;
  if (!('serviceWorker' in navigator)) return;
  addEventListener('load', () => {
    // Relative, so it registers under whatever subpath the site is served
    // from and its scope covers the game rather than the whole origin.
    void navigator.serviceWorker.register('./sw.js').catch(() => {
      // Offline is a bonus, not a requirement.
    });
  });
}

installWorker();
const stage = canvas.parentElement;
if (!stage) throw new Error('#game has no stage to draw into');
boot(stage).catch((error: unknown) => {
  showFailure(stage, 'boot', error);
  throw error; // and into the console, stack and all
});
