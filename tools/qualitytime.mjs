// What each quality level costs (alpha, E): draw calls, triangles and time.
//
// A report: it asserts nothing. Draw calls and triangles are exact and carry
// over to any machine. The times are this machine's, so read them as ratios.
// `frame` is one render including the wait for the GPU; `gpu` is the GPU timer,
// which also counts the time it waits for the CPU to send work. `low` is timed
// between two redraws of its held shadow map, not on one.
//
// Usage:
//   node tools/qualitytime.mjs                    # downtown, terrace, woods, suburb
//   node tools/qualitytime.mjs downtown,haze      # shots by name (lookshots.mjs)
//   SOFT=1 SIZE=1024x640 node tools/qualitytime.mjs downtown   # CPU renderer
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { SHOTS, place } from './lookshots.mjs';

const soft = Boolean(process.env.SOFT);
const [width, height] = (process.env.SIZE ?? '1600x1000').split('x').map(Number);
const names = (process.argv[2] ?? 'downtown,terrace,woods,suburb').split(',');

const server = await createServer({ server: { port: 0, hmr: false }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({
  channel: 'chromium',
  args: ['--no-sandbox', '--ignore-gpu-blocklist',
    ...(soft ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--enable-gpu', '--use-gl=angle', '--use-angle=gl-egl'])],
});
const page = await browser.newPage({ viewport: { width, height } });
page.on('pageerror', (err) => console.error(`  page error: ${err.message}`));
await page.goto(`http://localhost:${server.httpServer.address().port}/?debug`);
await page.waitForFunction(() => globalThis.crosstown?.view?.director?.mode === 'chase', undefined, { timeout: 120000 });

console.log('shot       level     calls   Mtri   frame ms   gpu ms');
for (const name of names) {
  await page.evaluate(place, SHOTS.find((s) => s.name === name));
  await page.waitForTimeout(soft ? 8000 : 2500);
  const rows = await page.evaluate(async (soft) => {
    const { view } = globalThis.crosstown;
    const { renderer } = view;
    const gl = renderer.getContext();
    const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    const median = (list) => list.sort((a, b) => a - b)[list.length >> 1];
    const draw = () => renderer.render(view.scene, view.camera);
    const real = Object.getPrototypeOf(view).frame;
    view.frame = () => {};
    renderer.info.autoReset = false;
    const out = [];
    for (const level of ['high', 'medium', 'low']) {
      view.setQuality(level);
      for (let i = 0; i < 3; i++) real.call(view);
      await new Promise((r) => setTimeout(r, 300));
      renderer.info.reset();
      draw();
      const { calls, triangles } = renderer.info.render;
      const each = soft ? 1 : 12;
      const frames = [];
      for (let i = 0; i < (soft ? 3 : 8); i++) {
        const from = performance.now();
        for (let k = 0; k < each; k++) draw();
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
        frames.push((performance.now() - from) / each);
      }
      const gpu = [];
      for (let i = 0; timer && i < 9; i++) {
        const query = gl.createQuery();
        gl.beginQuery(timer.TIME_ELAPSED_EXT, query);
        draw();
        gl.endQuery(timer.TIME_ELAPSED_EXT);
        gl.flush();
        while (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) await new Promise((r) => setTimeout(r, 1));
        gpu.push(gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6);
      }
      out.push([level, calls, triangles / 1e6, median(frames), timer ? median(gpu) : NaN]);
    }
    view.setQuality('high');
    delete view.frame;
    return out;
  }, soft);
  for (const [level, calls, mtri, frame, gpu] of rows) {
    console.log(name.padEnd(10), level.padEnd(8), String(calls).padStart(6), mtri.toFixed(2).padStart(6), frame.toFixed(1).padStart(10), gpu.toFixed(1).padStart(8));
  }
}
await browser.close();
await server.close();
