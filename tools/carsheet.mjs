// Contact sheets of the car bodies (#584), drawn by the game itself: every
// shape is stood on a slab high over downtown, under the game's own sun, sky
// and grade, and photographed from the front three-quarter and from behind.
//
// It also prints what each body costs in draw calls and triangles.
//
// Usage:
//   node tools/carsheet.mjs OUT.png                      # all bodies, both sides, day
//   HOUR=21 node tools/carsheet.mjs OUT.png              # at night
//   NAMES=fastback,cop-suv ANGLES=side,rear node tools/carsheet.mjs OUT.png
//   ANGLES: front, rear, side, chase. LOOK=<switches> as the game's `?look=`.
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { place, SHOTS } from './lookshots.mjs';

const out = process.argv[2] ?? 'carsheet.png';
const hour = Number(process.env.HOUR ?? 13);
const ANGLES = {
  front: { turn: 0.65, up: 0.2, reach: 13.5 },
  rear: { turn: Math.PI - 0.6, up: 0.24, reach: 13.5 },
  side: { turn: Math.PI / 2, up: 0.08, reach: 13.5 },
  chase: { turn: Math.PI, up: 0.3, reach: 14 },
};
const angles = (process.env.ANGLES ?? 'front,rear').split(',');
const PAINT = {
  coupe: '#4a78b8', hatch: '#c8b23c', saloon: '#8d9299', roadster: '#2f8f6a', frame: '#e07a2a', wedge: '#7a3fb0', suv: '#5a6a3a',
  pickup: '#a03a2a', muscle: '#c23a2a', gt: '#24406a', fastback: '#d8442f', hyper: '#e8c020', speedster: '#2a4a9a', brute: '#e8e8ea', pony: '#d06a20', longnose: '#1f7a40',
};
const names = (process.env.NAMES ?? [...Object.keys(PAINT), 'cop-saloon', 'cop-suv', 'cop-muscle', 'cop-gt'].join(',')).split(',');
const cars = names.map((n) => (n.startsWith('cop-') ? { style: n.slice(4), cop: true, paint: '#15171d' } : { style: n, cop: false, paint: PAINT[n] }));

const server = await createServer({ server: { port: 0, hmr: false }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({
  channel: 'chromium',
  args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu', '--use-gl=angle', '--use-angle=gl-egl'],
});
const cell = { width: Number(process.env.CELL ?? 250), height: Math.round(Number(process.env.CELL ?? 250) * 0.64) };
const page = await browser.newPage({ viewport: { width: 1520, height: 920 } });
page.on('pageerror', (err) => console.error(`  page error: ${err.message}`));
await page.goto(`http://localhost:${server.httpServer.address().port}/?debug${process.env.LOOK ? `&look=${process.env.LOOK}` : ''}`);
await page.waitForFunction(() => globalThis.crosstown?.view?.director?.mode, undefined, { timeout: 120000 });
await page.evaluate(place, { ...SHOTS.find((s) => s.name === 'downtown'), hour });
await page.waitForTimeout(3000);
const cost = await page.evaluate(async ({ cars, night }) => {
  const { makeCar, setHalos } = await import('/src/game/scene/cars.ts');
  const { compensateForGrade } = await import('/src/game/scene/glbcar.ts');
  const { view } = globalThis.crosstown;
  const lift = 20000;
  const built = cars.map(({ style, cop, paint }) => {
    const car = makeCar(paint, cop, style);
    const colour = car.children[0].material.color;
    colour.set(paint);
    if (car.children[0].material.userData.wear) compensateForGrade(colour);
    car.position.set(0, lift, 0);
    car.visible = false;
    view.scene.add(car);
    let draws = 0;
    let tris = 0;
    car.traverse((o) => {
      if (!o.isMesh || !o.visible) return;
      draws++;
      tris += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3;
    });
    if (night) {
      setHalos(car, 1);
      for (const part of car.children) if (part.name === 'headlight') part.material.color.set('#fff2cf');
    }
    return { car, row: `${cop ? 'cop-' : ''}${style}: ${draws} draws, ${tris} triangles` };
  });
  globalThis.__sheet = built;
  globalThis.__pose = null;
  const THREE = await import('/node_modules/.vite/deps/three.js').catch(() => null);
  if (THREE) {
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(40000, 40000).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#55585c' }));
    floor.position.set(0, lift - 1, 0);
    view.scene.add(floor);
  }
  view.flagMeshes();
  const hud = document.querySelectorAll('canvas');
  for (const c of hud) if (c !== view.renderer.domElement) c.style.display = 'none';
  const plain = view.director.update.bind(view.director);
  view.director.update = (dt, w) => {
    const shot = plain(dt, w);
    const p = globalThis.__pose;
    if (!p) return shot;
    const r = p.reach * 135;
    shot.position.set(Math.sin(p.turn) * r * Math.cos(p.up), lift + 80 + r * Math.sin(p.up), Math.cos(p.turn) * r * Math.cos(p.up));
    shot.target.set(0, lift + 170, 0);
    shot.fov = 34;
    return shot;
  };
  return built.map((b) => b.row);
}, { cars, night: hour > 19 || hour < 6 });
if (!process.env.QUIET) console.log(cost.join('\n'));

const shots = [];
for (let i = 0; i < cars.length; i++) {
  for (const angle of angles) {
    await page.evaluate(({ i, pose }) => {
      globalThis.__sheet.forEach(({ car }, j) => { car.visible = j === i; });
      globalThis.__pose = pose;
    }, { i, pose: ANGLES[angle] });
    await page.waitForTimeout(250);
    shots.push({ label: `${names[i]} ${angle}`, png: (await page.screenshot({ type: 'png' })).toString('base64') });
  }
}
const cols = Number(process.env.COLS ?? 6);
const sheet = await browser.newPage({ viewport: { width: cols * cell.width, height: Math.ceil(shots.length / cols) * cell.height } });
await sheet.setContent(`<body style="margin:0;display:grid;grid-template-columns:repeat(${cols},${cell.width}px);font:14px sans-serif;color:#fff">${
  shots.map((s) => `<div style="position:relative;height:${cell.height}px;background:url(data:image/png;base64,${s.png}) center/cover"><b style="position:absolute;left:6px;top:4px;text-shadow:0 0 3px #000">${s.label}</b></div>`).join('')}</body>`);
await sheet.screenshot({ path: out });
await browser.close();
await server.close();
process.exit(0);
