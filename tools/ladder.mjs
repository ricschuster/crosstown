// Play a new save from nothing to the tenth rival.
//
// `playthrough` drives every part of the game once, each from a save made for
// the purpose. Nothing answered the question a player asks: can this be
// finished? This does, with one save, one car park and one clock. The Rep is
// earned, the car is driven to every start line and every repair shop, the
// race is won or lost on the road and the runner is wrecked by hitting it.
// Nothing is written into the world except input, the marker and which owned
// car is being driven, which are the three things the Quick Menu can do.
//
// What it cannot do honestly: it does not go looking for parked cars,
// billboards or jumps, so it owns only the starter, what it happens to pass
// and what it takes off a rival. Its Rep is a floor and its hours a ceiling.
//
// The race field is solid, as it is for a player: the driver takes the middle
// of the road, which the field gives up as you come up behind it. `--ghost`
// drives through it instead, to tell a pack that cannot be passed from a race
// that cannot be won.
//
// Usage:
//   npm run ladder                       # an expert (0.85), seed 1
//   npm run ladder -- --skill 0.6 --seed 3 --hours 12 --tries 8
//   npm run ladder -- --skill 0.6 --difficulty relaxed   # or normal, hard
import { createServer } from 'vite';
import { worldFactory } from './freshworld.mjs';
import { driveRoute } from './citydriver.mjs';
import { runDown } from './chasedriver.mjs';

const flag = (name, or) => {
  const i = process.argv.indexOf(name);
  return i === -1 ? or : Number(process.argv[i + 1]);
};
const SKILL = flag('--skill', 0.85);
const SEED = flag('--seed', 1);
const HOURS = flag('--hours', 12);
/** Goes at one rival before calling them unbeatable for this driver. */
const TRIES = flag('--tries', 8);

const named = process.argv.indexOf('--difficulty');
const DIFFICULTY = named === -1 ? 'normal' : process.argv[named + 1];
if (!['relaxed', 'normal', 'hard'].includes(DIFFICULTY)) throw new Error(`no difficulty called ${DIFFICULTY}`);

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
const world = freshWorld({ drift: false, difficulty: DIFFICULTY, fieldBodies: !process.argv.includes('--ghost') });
let clock = 0;
let busts = 0;
let cards = 0;
let seed = SEED * 100;
{
  // Count the time and the busts where every leg passes through.
  const step = world.step.bind(world);
  world.step = (dt, input) => {
    const was = world.busted;
    step(dt, input);
    clock += dt;
    if (world.busted && !was) busts++;
    // Read the end card the way a player does, or nothing moves again.
    if (world.finale.state === 'up') {
      cards++;
      for (let i = 0; world.finale.state === 'up' && i < 600; i++) step(dt, { ...NONE, confirm: i === 120 });
    }
  };
}
const gap = (p) => Math.hypot(p.x - world.x, p.z - world.z);
const stamp = () => `${Math.floor(clock / 3600)}h${String(Math.floor((clock % 3600) / 60)).padStart(2, '0')}`;
const boost = (w, intent) => ({
  nitro: intent !== null && intent.up && w.nitro > 0.35 && w.speed > w.maxSpeed * 0.5,
});

/** Drive there by the roads the map would draw. */
function driveTo(at, near, limit = 600) {
  const until = clock + limit;
  while (gap(at) > near && clock < until) {
    const path = [{ x: world.x, z: world.z }, ...routeTo(world.city, world, at), { x: at.x, z: at.z }].filter(
      (p, i, all) => i === 0 || Math.hypot(p.x - all[i - 1].x, p.z - all[i - 1].z) > 1,
    );
    if (path.length < 2) return false;
    const before = clock;
    driveRoute(world, { name: 'to', kind: 'sprint', points: path }, K, {
      seconds: 60, none: NONE, skill: SKILL, seed: seed++, place: false,
      until: () => gap(at) <= near,
    });
    if (clock === before) world.step(K.STEP, NONE);
  }
  // One more, so whatever is there has happened.
  world.step(K.STEP, NONE);
  return gap(at) <= near;
}

/** Stop on the line, press confirm, wait for the lights. */
function enter(line) {
  if (!driveTo(line, K.ROUTE_START_RANGE * 0.8)) return false;
  for (let i = 0; i < 40 && world.race.state === 'idle'; i++) {
    world.step(K.STEP, { ...NONE, confirm: i % 20 === 10 });
  }
  for (let t = 0; t < 6 && world.race.state === 'countdown'; t += K.STEP) world.step(K.STEP, NONE);
  return world.race.state === 'racing';
}

function race(route) {
  const from = clock;
  while (world.race.state === 'racing' && clock - from < 900) {
    driveRoute(world, route, K, {
      seconds: 300, none: NONE, skill: SKILL, seed: seed++, place: false, hold: boost,
      until: (w) => w.race.state !== 'racing',
    });
  }
  return clock - from;
}

const chase = () => runDown(world, K, routeTo, { skill: SKILL, seed: seed++, none: NONE });

/** Between events: serve a bust, shake the police, fix the car, take the best one owned. */
function settle() {
  while (world.busted || world.race.state !== 'idle' || world.claim.state !== 'idle') world.step(K.STEP, NONE);
  const best = CARS.filter((c) => world.finds.owned.has(c.id)).sort((a, b) => b.topSpeed - a.topSpeed)[0];
  if (best && best.id !== world.car.id) world.drive(best);
  // And the parts this car has earned, the best of each slot first.
  const slots = new Set();
  for (const part of ['turbo', 'block', 'track-tyres', 'reinflatables', 'short-gears', 'long-gears', 'splitter', 'low-drag']) {
    const have = world.finds.unlocked(world.car.id);
    const mod = have.find((m) => m.id === part);
    if (!mod || slots.has(mod.slot)) continue;
    slots.add(mod.slot);
    if (!world.finds.isFitted(world.car.id, part)) world.finds.toggle(world.car.id, part);
  }
  if (slots.size) world.drive(world.car);
  if (world.damage < 0.3 && world.police.state === 'clear') return;
  const shop = [...world.city.repairs].sort((a, b) => gap(a.at) - gap(b.at))[0];
  driveTo(shop.at, K.REPAIR_RANGE * 0.8, 240);
  while (world.busted) world.step(K.STEP, NONE);
}

console.log(`THE LADDER, FROM NOTHING - driver ${SKILL}, seed ${SEED}, ${DIFFICULTY}\n`);
const rows = [];
let blocked = null;
let grind = 0;
let tries = { race: 0, claim: 0, void: 0 };
let last = { clock: 0, busts: 0 };
while (world.beaten < RIVALS.length && clock < HOURS * 3600 && !blocked) {
  settle();
  const rival = world.currentRival;
  if (!world.challengeReady) {
    // Not enough Rep: an ordinary race, taking the circuits and runs in turn.
    const route = [...world.city.routes].sort((a, b) => gap(a.start) - gap(b.start))[grind % 3];
    grind++;
    if (enter(route.start)) race(world.race.route);
    continue;
  }
  const line = world.rivalRoute;
  world.aimAt({ x: line.start.x, z: line.start.z, label: rival.name });
  if (!enter(line.start) || !world.race.challenger) {
    if (++tries.void >= TRIES) blocked = `could not start the race against ${rival.name}`;
    continue;
  }
  const was = world.beaten;
  tries.race++;
  const took = race(world.race.route);
  let ran = 0;
  const won = world.race.won;
  const behind = world.race.position;
  const held = Math.round(world.race.average * 100);
  if (world.claim.state === 'running') {
    tries.claim++;
    ran = chase();
  }
  const how = world.beaten > was ? 'CLAIMED' : won ? `won, got away (${world.claim.state})` : `lost (P${behind}${world.busted ? ', busted' : ''})`;
  console.log(`  ${stamp()}  #${rival.rank} ${rival.name} in ${world.car.id}: race ${took.toFixed(0)}s at ${held}%, chase ${ran.toFixed(0)}s - ${how}`);
  if (world.beaten > was) {
    rows.push([rival.rank, rival.name, ((clock - last.clock) / 60).toFixed(0), grind, tries.race, tries.claim, busts - last.busts, Math.round(world.rep.total)]);
    tries = { race: 0, claim: 0, void: 0 };
    grind = 0;
    last = { clock, busts };
  } else if (tries.race >= TRIES) blocked = `${TRIES} goes at #${rival.rank} ${rival.name} and no car`;
}

console.log('');
for (const r of [['rank', 'rival', 'minutes', 'other races', 'goes', 'chases', 'busts', 'Rep'], ...rows]) {
  console.log('  ' + r.map((c) => String(c).padEnd(12)).join(''));
}
if (world.beaten === RIVALS.length) {
  // The ending is only an ending if the city is still there afterwards.
  settle();
  // Tried again after a bust: arriving with the police behind you is not the
  // race refusing to start.
  let open = false;
  for (let i = 0; i < 3 && !open; i++) {
    settle();
    open = enter(world.city.routes[0].start);
  }
  console.log(`\nLADDER CLEARED in ${stamp()}; story told: ${world.story.seen.has('top')}; end card shown and read: ${cards === 1 && world.story.seen.has('finale')}; an ordinary race still starts: ${open}`);
  if (!open || cards !== 1) process.exitCode = 1;
} else {
  console.log(`\nNOT CLEARED: ${world.beaten} of ${RIVALS.length} after ${stamp()}, Rep ${Math.round(world.rep.total)} - ${blocked ?? 'out of time'}`);
  process.exitCode = 1;
}
await server.close();
