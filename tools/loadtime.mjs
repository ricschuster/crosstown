// How long the built game takes to appear (alpha, E).
//
// A report: it asserts nothing. Serves `dist/`, opens it cold in a fresh
// browser, and says when the loading screen was painted, when each of its steps
// began, and when the title was up over a drawn city. Once as this machine is,
// once at 20 Mbit/s with the processor slowed four times. Needs a GPU: on a CPU
// renderer the first frame swamps the rest.
//
// Usage:
//   npm run build && node tools/loadtime.mjs        # medians of three
//   DIST=path/to/dist RUNS=1 SHOTS=dir node tools/loadtime.mjs
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { chromium } from 'playwright';

const dist = process.env.DIST ?? 'dist';
const runs = Number(process.env.RUNS ?? 3);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg' };

const server = createServer(async (req, res) => {
  const path = decodeURIComponent((req.url ?? '/').split('?')[0]);
  const file = join(dist, normalize(path === '/' ? '/index.html' : path));
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404).end('not found');
  }
});
await new Promise((done) => server.listen(0, done));
const url = `http://localhost:${server.address().port}/`;

const browser = await chromium.launch({
  channel: 'chromium',
  args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu', '--use-gl=angle', '--use-angle=gl-egl'],
});

async function once(slow, shot) {
  // No service worker: it would precache the whole build down the same line.
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  const page = await context.newPage();
  page.on('pageerror', (error) => console.error(`  page error: ${error.message}`));
  await page.addInitScript(() => {
    const steps = (globalThis.steps = []);
    let last = '';
    new MutationObserver(() => {
      const words = document.querySelector('.loading [role=status]')?.textContent ?? '';
      if (words && words !== last) steps.push([(last = words), performance.now()]);
      const title = document.querySelector('.menu.title:not(.loading) button');
      if (title && !document.querySelector('.loading') && !globalThis.up) {
        requestAnimationFrame(() => setTimeout(() => (globalThis.up ??= performance.now())));
      }
    }).observe(document, { subtree: true, childList: true, characterData: true });
  });
  if (slow) {
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false, latency: 40, downloadThroughput: 20e6 / 8, uploadThroughput: 5e6 / 8,
    });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  }
  await page.goto(url, { waitUntil: 'commit' });
  if (shot) {
    await page.waitForSelector('.loading');
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(shot, 'loading.png') }).catch(() => {});
  }
  await page.waitForFunction(() => globalThis.up, null, { timeout: 120000 });
  const result = await page.evaluate(() => ({
    painted: performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? NaN,
    steps: globalThis.steps,
    up: globalThis.up,
  }));
  if (shot) {
    await page.waitForTimeout(2500);
    await page.screenshot({ path: join(shot, 'title.png') });
  }
  await context.close();
  return result;
}

const s = (ms) => `${(ms / 1000).toFixed(2)} s`;
for (const slow of [false, true]) {
  const all = [];
  for (let i = 0; i < runs; i++) all.push(await once(slow, !shotTaken(slow, i) && process.env.SHOTS));
  const mid = all.sort((a, b) => a.up - b.up)[Math.floor(all.length / 2)];
  console.log(slow ? '20 Mbit/s, processor slowed 4x' : 'as it is');
  console.log(`  first paint   ${s(mid.painted)}`);
  for (const [words, at] of mid.steps) console.log(`  ${s(at)}  ${words}`);
  console.log(`  title up      ${s(mid.up)}   (all: ${all.map((r) => s(r.up)).join(', ')})`);
}

function shotTaken(slow, i) {
  return !slow || i > 0;
}

await browser.close();
server.close();
