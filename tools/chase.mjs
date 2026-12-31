// The second half of a ladder fight, on its own and many times over.
//
// `ladder` drives the whole game and meets each runner a handful of times, in
// an hour of machine time. This puts the car on a rival's finish line at race
// speed, in the best car a player would own by then, with the police the race
// brings, and lets them run. It says how many attempts a car takes at each
// rung and, for the ones that got away, what the driver was doing meanwhile:
// how long it was in reach, how often it touched them, and why it ended.
//
// Usage:
//   npm run chase                          # an expert (0.85), 6 fights a rival
//   npm run chase -- --skill 0.6 --fights 10 --seed 3
import { createServer } from 'vite';
import { worldFactory } from './freshworld.mjs';
import { runDown } from './chasedriver.mjs';

const flag = (name, or) => {
  const i = process.argv.indexOf(name);
  return i === -1 ? or : Number(process.argv[i + 1]);
};
const SKILL = flag('--skill', 0.85);
const SEED = flag('--seed', 1);
const FIGHTS = flag('--fights', 6);
const MOST = flag('--most', 12);
const ONLY = flag('--rank', 0);
const TRACE = process.argv.includes('--trace');
const VERBOSE = process.argv.includes('--each');

const server = await createServer({
  appType: 'custom',
  server: { middlewareMode: true, ws: false, hmr: false },
  logLevel: 'error',
});
const { freshWorld } = await worldFactory(server);
const K = await server.ssrLoadModule('/src/game/constants.ts');
const { RIVALS } = await server.ssrLoadModule('/src/game/rivals.ts');
const { CARS } = await server.ssrLoadModule('/src/game/cars.ts');
const { routeTo } = await server.ssrLoadModule('/src/game/city/navigate.ts');
const NONE = { left: false, right: false, up: false, down: false, confirm: false, nitro: false };
const M = K.UNITS_PER_METRE;

console.log(`THE CHASE - driver ${SKILL}, seed ${SEED}, ${FIGHTS} fights each\n`);
const head = ['rival', 'took it', 'attempts each', 'chase s', 'near %', 'touches', 'busted', 'far', 'clock'];
console.log('  ' + head.map((h) => h.padEnd(15)).join(''));
let seed = SEED * 1000;
for (const [i, rival] of RIVALS.entries()) {
  if (ONLY && rival.rank !== ONLY) continue;
  const tally = { won: 0, tries: [], s: 0, near: 0, steps: 0, touches: 0, busted: 0, far: 0, clock: 0 };
  for (let f = 0; f < FIGHTS; f++) {
    const world = freshWorld({ drift: false });
    world.beaten = i;
    world.rep.total = rival.rep;
    for (const r of RIVALS.slice(0, i)) world.finds.claim(r.carId);
    world.drive(CARS.filter((c) => world.finds.owned.has(c.id)).sort((a, b) => b.topSpeed - a.topSpeed)[0]);
    // Different traffic each fight, as it would be after a race.
    for (let k = 0; k < f * 97; k++) world.step(K.STEP, NONE);
    let tries = 0;
    let took = false;
    while (!took && tries < MOST) {
      tries++;
      const { x, z, heading } = finish(world.rivalRoute);
      Object.assign(world, { x, z, heading, speed: world.maxSpeed * 0.6, damage: 0, nitro: 0.5 });
      world.y = world.city.groundAt?.(x, z) ?? world.y;
      world.police.reset();
      world.step(K.STEP, NONE);
      if (rival.difficulty > 0) world.callRaceChase();
      world.startClaim(rival);
      let touching = false;
      let last = 0;
      let touches = 0;
      let near = 0;
      let steps = 0;
      const s = runDown(world, K, routeTo, {
        skill: SKILL, seed: seed++, none: NONE,
        watch(runner, note) {
          last = Math.hypot(runner.x - world.x, runner.z - world.z);
          steps++;
          if (TRACE && steps % 60 === 1) console.log(`      ${Math.round(steps / 60)}s gap ${Math.round(last / M)}m speed ${(world.speed / world.maxSpeed).toFixed(2)} theirs ${(runner.speed / world.maxSpeed).toFixed(2)} damage ${world.damage.toFixed(2)}/${runner.damage.toFixed(2)} cops ${world.police.cops.length} heat ${world.police.level} ${world.onRoad ? '' : 'off road'} y ${Math.round((runner.y - world.y) / M)} ${note ?? ''}`);
          if (last < 45 * M) near++;
          const now = last < K.CAR_RADIUS * 2.2;
          if (now && !touching) touches++;
          touching = now;
        },
      });
      took = world.claim.state === 'won';
      tally.s += s; tally.near += near; tally.steps += steps; tally.touches += touches;
      const how = took ? 'won' : world.busted ? 'busted' : last > K.CLAIM_LOSE_RANGE ? 'far' : 'clock';
      tally[how]++;
      if (VERBOSE) console.log(`    ${rival.name} fight ${f} go ${tries}: ${how} ${s.toFixed(0)}s near ${Math.round((near / steps) * 100)}% touches ${touches} last ${Math.round(last / M)}m`);
      for (let k = 0; k < 1200 && (world.busted || world.claim.state !== 'idle'); k++) world.step(K.STEP, NONE);
      world.claim.abandon();
    }
    if (took) tally.tries.push(tries);
  }
  const goes = tally.won + tally.busted + tally.far + tally.clock;
  const row = [`#${rival.rank} ${rival.name}`, `${tally.won}/${FIGHTS}`, tally.tries.join(' ') || '-', (tally.s / goes).toFixed(0),
    ((tally.near / tally.steps) * 100).toFixed(0), (tally.touches / goes).toFixed(1), tally.busted, tally.far, tally.clock];
  console.log('  ' + row.map((c) => String(c).padEnd(15)).join(''));
}
await server.close();

/** The finish line and the way the road runs through it. */
function finish(route) {
  const loop = route.kind !== 'sprint';
  const p = route.points;
  const at = loop ? p[0] : p[p.length - 1];
  const before = loop ? p[p.length - 1] : p[p.length - 2];
  return { x: at.x, z: at.z, heading: Math.atan2(at.x - before.x, at.z - before.z) };
}
