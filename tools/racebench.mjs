// The first half of a ladder fight, on its own and many times over.
//
// `ladder` drives the whole game and meets each rival a handful of times.
// `citylap` races all ten with no police and a field that cannot be hit. This
// is the race as a player gets it: the rival's own start line, a solid field,
// traffic and the police the race calls, in the fastest car that would be owned by then. It
// says how often a driver of a given skill wins at each rung, and with
// `--trace` what they hit on the way.
//
// Usage:
//   npm run racebench                          # an expert (0.85), 8 races a rival
//   npm run racebench -- --skill 0.6 --fights 16 --rank 10
//   npm run racebench -- --nopolice            # what the police cost
//   npm run racebench -- --ghost               # a field that cannot be hit
//   npm run racebench -- --rank 4 --car wideboy --trace
//
// Reads `P3 57%`: third, at 57% of the reference car's top speed; `B` is a bust.
import { createServer } from 'vite';
import { worldFactory } from './freshworld.mjs';
import { driveRoute } from './citydriver.mjs';

const flag = (name, or) => {
  const i = process.argv.indexOf(name);
  return i === -1 ? or : Number(process.argv[i + 1]);
};
const has = (name) => process.argv.includes(name);
const SKILL = flag('--skill', 0.85);
const FIGHTS = flag('--fights', 8);
const ONLY = flag('--rank', 0);
const CAR = has('--car') ? process.argv[process.argv.indexOf('--car') + 1] : null;
let seed = flag('--seed', 1) * 1000;

const server = await createServer({
  appType: 'custom',
  server: { middlewareMode: true, ws: false, hmr: false },
  logLevel: 'error',
});
const { freshWorld } = await worldFactory(server);
const K = await server.ssrLoadModule('/src/game/constants.ts');
const { RIVALS } = await server.ssrLoadModule('/src/game/rivals.ts');
const { CARS } = await server.ssrLoadModule('/src/game/cars.ts');
const NONE = { left: false, right: false, up: false, down: false, confirm: false, nitro: false };
const M = K.UNITS_PER_METRE;

/** Everything within 12 m of the car, for the trace: how far ahead, how far left, how fast. */
function near(world, cars) {
  const sin = Math.sin(world.heading);
  const cos = Math.cos(world.heading);
  return cars
    .map((c) => ({ c, dx: (c.x - world.x) / M, dz: (c.z - world.z) / M }))
    .filter(({ dx, dz }) => Math.hypot(dx, dz) < 12)
    .map(({ c, dx, dz }) =>
      `${c.role ?? ''}[${(dx * sin + dz * cos).toFixed(0)}, ${(dx * cos - dz * sin).toFixed(0)}] at ${(c.speed / world.maxSpeed).toFixed(2)}`)
    .join(' ') || '-';
}

/** The race against `rival`, from the grid. `wait` moves the city's clock on, so no two are the same. */
function race(rival, index, wait) {
  const world = freshWorld({ drift: false, police: !has('--nopolice'), fieldBodies: !has('--ghost') });
  world.beaten = index;
  world.rep.total = rival.rep;
  for (const won of RIVALS.slice(0, index)) world.finds.claim(won.carId);
  const owned = CARS.filter((c) => world.finds.owned.has(c.id)).sort((a, b) => b.topSpeed - a.topSpeed);
  world.drive(CAR ? CARS.find((c) => c.id === CAR) : owned[0]);
  for (let i = 0; i < wait; i++) world.step(K.STEP, NONE);

  const [a, b] = world.rivalRoute.points;
  Object.assign(world, { x: a.x, z: a.z, heading: Math.atan2(b.x - a.x, b.z - a.z), speed: 0 });
  for (let i = 0; i < 4 && world.race.state === 'idle'; i++) world.step(K.STEP, { ...NONE, confirm: i % 2 === 0 });
  if (world.race.challenger?.rank !== rival.rank) throw new Error(`the race against ${rival.name} did not start`);
  while (world.race.state === 'countdown') world.step(K.STEP, NONE);

  let steps = 0;
  let chased = 0;
  let blocks = 0;
  let was = 0;
  let hurt = world.damage;
  while (world.race.state === 'racing' && steps < 900 / K.STEP) {
    driveRoute(world, world.race.route, K, {
      seconds: 300, none: NONE, skill: SKILL, seed: seed++, place: false,
      hold: (w, intent) => {
        steps++;
        if (w.police.state === 'pursuit') chased++;
        if (w.police.roadblocks.length > was) blocks++;
        was = w.police.roadblocks.length;
        if (has('--trace') && w.damage > hurt) {
          console.log(`  ${(steps * K.STEP).toFixed(1)}s P${w.race.position} hit ${(w.damage - hurt).toFixed(2)}` +
            `  cops ${near(w, w.police.cops)}  field ${near(w, w.race.field)}  traffic ${near(w, w.traffic.cars)}`);
        }
        hurt = w.damage;
        return { nitro: intent !== null && intent.up && w.nitro > 0.35 && w.speed > w.maxSpeed * 0.5 };
      },
      until: (w) => w.race.state !== 'racing',
    });
  }
  return { won: world.race.won, text: `${world.busted ? 'B' : `P${world.race.position}`} ${Math.round(world.race.average * 100)}%`, car: world.car.id, chased: chased / steps, blocks };
}

for (const [i, rival] of RIVALS.entries()) {
  if (ONLY && rival.rank !== ONLY) continue;
  const all = Array.from({ length: FIGHTS }, (_, f) => race(rival, i, f * 97));
  const won = all.filter((r) => r.won).length;
  const mean = (of) => all.reduce((sum, r) => sum + of(r), 0) / FIGHTS;
  const police = `chased ${Math.round(mean((r) => r.chased) * 100)}%, ${mean((r) => r.blocks).toFixed(1)} roadblocks`;
  console.log(`#${rival.rank} ${rival.name} in ${all[0].car}`.padEnd(24), `won ${won}/${FIGHTS}`.padEnd(12), police.padEnd(28), all.map((r) => r.text).join('  '));
}
await server.close();
