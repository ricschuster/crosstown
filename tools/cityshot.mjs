// City shots: screenshot generated Kestrel Bay from a few fixed viewpoints, so
// a change to the geometry can be looked at instead of argued about.
//
// `npm run city` draws the layout from above and answers "is the map shaped
// right". This answers "does it look like a city", which is a different
// question and the one #84 is about.
//
// It starts its own dev server, so there is nothing to run in another terminal.
//
// Usage:
//   npm run cityshot                      # all viewpoints -> screenshots/city-*.png
//   npm run cityshot -- --view downtown   # just one
//   npm run cityshot -- --view at --at -926,-543,90   # the car anywhere: x,z in metres, heading in degrees
//
// `drive`, `pursuit`, `crash` and `takedown` are not viewpoints but modes: they
// put a car in the city and photograph what the player would be looking at.
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(name);
  return i === -1 ? null : (args[i + 1] ?? null);
};

const OUT = 'screenshots';
mkdirSync(OUT, { recursive: true });

const DRIVING = new Set([
  'drive', 'pursuit', 'crash', 'takedown', 'roadblock', 'enforcer', 'spikes',
  'billboard', 'collection', 'streetfind', 'newcar', 'race', 'speedrun',
  'ambush', 'repair', 'claim', 'wheel', 'touch', 'breaker', 'radio', 'stuck', 'patrol', 'busted', 'signage', 'hour',
  'unseen', 'banner', 'card', 'nitro', 'startline', 'burnout', 'flyover', 'rivalstart', 'bodies', 'guide', 'at',
]);
const VIEWS = flag('--view')
  ? [flag('--view')]
  : [
      'aerial', 'downtown', 'bridge', 'street', 'overpass',
      'drive', 'pursuit', 'crash', 'takedown', 'roadblock', 'enforcer', 'spikes',
      'billboard', 'collection', 'streetfind', 'newcar', 'race', 'speedrun',
      'ambush', 'repair', 'claim', 'wheel', 'touch', 'breaker', 'radio', 'stuck', 'patrol', 'busted', 'signage', 'hour',
      'unseen', 'banner', 'card', 'nitro', 'startline', 'burnout', 'flyover', 'rivalstart', 'bodies', 'guide',
    ];

const server = await createServer({ server: { port: 0 }, logLevel: 'error' });
await server.listen();

// What the scene actually costs, since "will it hold 60fps" is a question about
// draw calls and triangles rather than about how big the city looks.
{
  const { kestrelBay } = await server.ssrLoadModule('/src/game/city/index.ts');
  const city = kestrelBay();
  const kinds = new Set(city.buildings.map((b) => b.kind)).size;
  const tris = city.buildings.length * 12 + city.blocks.length * 12 + city.roads.filter((r) => r.bridge).length * 12;
  console.log(
    `scene: ${city.buildings.length} buildings in ${kinds} instanced meshes, ` +
      `${city.blocks.length} pavements, ~${(tris / 1000).toFixed(0)}k triangles before markings`,
  );
  const furniture = {};
  for (const prop of city.furniture) furniture[prop.kind] = (furniture[prop.kind] ?? 0) + 1;
  console.log(
    `furniture: ${Object.entries(furniture).map(([k, n]) => `${n} ${k}s`).join(', ')} ` +
      `(5 instanced meshes)`,
  );
  console.log(`draw calls: about ${kinds + 12} (sea, ground, carriageways, 2 water, pavements, markings, bridges, buildings, furniture)`);
}
const port = server.config.server.port ?? server.httpServer?.address()?.port;
const base = `http://localhost:${port}`;

// Headless Chromium has no GPU, so WebGL has to come from SwiftShader. Without
// these the page loads, the canvas stays black, and nothing says why.
const browser = await chromium.launch({
  args: [
    '--no-sandbox',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
  ],
});

const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.on('pageerror', (err) => console.error(`  page error: ${err.message}`));
page.on('console', (msg) => {
  if (msg.type() === 'error') console.error(`  console: ${msg.text()}`);
});

for (const view of VIEWS) {
  // `drive` is not a viewpoint but a mode: put a car in the city, hold the
  // throttle for a moment, and photograph what the player would be looking at.
  // LOOK=trees,clutter turns look switches on (#579); unset is the default look; LOOK=none is the plain city.
  // `?debug` goes straight to driving; a bare `/` stops at the title screen.
  const look = process.env.LOOK ? `look=${process.env.LOOK}` : '';
  const url = DRIVING.has(view) ? `${base}/?debug${look ? `&${look}` : ''}` : `${base}/?renderer=city&view=${view}${look ? `&${look}` : ''}`;
  await page.goto(url, { waitUntil: 'load' });
  // Generating the city and building its instanced meshes takes a moment, and
  // a screenshot taken before that is a picture of an empty sky.
  await page.waitForSelector('#game3d', { timeout: 90000 });
  await page.waitForTimeout(2500);

  if (view === 'drive') {
    // Long enough for traffic to reach the street the car is on: it spawns out
    // of sight, so a shot taken immediately is of an empty city.
    await page.keyboard.down('ArrowUp');
    await page.waitForTimeout(7000);
  }

  if (view === 'crash') {
    // Held into a turn, the car reaches a building within a few seconds. The
    // shot is taken straight after, while the crash camera is still running.
    await page.keyboard.down('ArrowUp');
    await page.keyboard.down('ArrowLeft');
    await page.waitForTimeout(6500);
    await page.keyboard.up('ArrowLeft');
    await page.waitForTimeout(400);
  }

  if (view === 'takedown') {
    // Driving into a cop hard enough to wreck one is a matter of luck, and a
    // shot that depends on luck cannot be compared between runs. The dev-only
    // handle on the sim sets the contact up exactly instead: a cruiser coming
    // the other way, met head on in its own lane at 60% of top speed.
    //
    // The two `step` calls are the point. Headless Chromium renders this scene
    // at a couple of frames a second, so a frame is fifteen physics steps and
    // the cars pass through each other between the ones that matter. Stepping
    // the sim by hand makes the ram exactly the one the playtests assert on.
    await page.keyboard.down('ArrowUp');
    await page.waitForTimeout(3000);
    await page.keyboard.up('ArrowUp');
    await page.evaluate(() => {
      const { world } = globalThis.crosstown;
      const none = { up: false, down: false, left: false, right: false, nitro: false, confirm: false };
      const metre = 135; // UNITS_PER_METRE; the sim does not export it to the page
      const road = world.onRoad;
      const a = world.city.nodes[road.a].pos;
      const b = world.city.nodes[road.b].pos;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len2 = Math.max(1, dx * dx + dz * dz);
      const px = world.x + Math.sin(world.heading) * 25 * metre;
      const pz = world.z + Math.cos(world.heading) * 25 * metre;
      const along = Math.max(0, Math.min(1, ((px - a.x) * dx + (pz - a.z) * dz) / len2));
      // Facing back down the road, so it closes rather than driving away.
      const forward = Math.sin(world.heading) * dx + Math.cos(world.heading) * dz < 0;
      world.police.cops.push({
        road,
        t: forward ? along : 1 - along,
        forward,
        speed: 0,
        damage: 0,
        x: px,
        z: pz,
        y: world.y,
        heading: world.heading + Math.PI,
        kind: 'cruiser',
      });

      // One step for the pursuit to settle the cop into its own lane, then
      // stand in that lane in front of it. Lining up on the line between the
      // two cars is not the same thing: a cop sits a lane off the centreline,
      // so it would arrive at an angle and only shunt.
      world.step(1 / 60, none);
      const cop = world.police.cops[0];
      if (!cop) return;
      world.x = cop.x + Math.sin(cop.heading) * 4 * metre;
      world.z = cop.z + Math.cos(cop.heading) * 4 * metre;
      world.y = cop.y;
      world.heading = cop.heading + Math.PI;
      world.speed = world.maxSpeed * 0.6;
      world.step(1 / 60, none);
    });
    // Inside the cut, which runs on the director's own clock.
    await page.waitForTimeout(1200);
  }

  if (view === 'unseen') {
    // The seconds between losing them and the search starting (#342): a
    // pursuit with no unit that can see the car, part-way through
    // LOSE_CONTACT_TIME, so the rim is blue with some of its arc drained. Set
    // rather than driven into, for the same reason the roadblock is: whether
    // the state happens is the playtest's job, and this is whether it reads.
    await page.keyboard.down('ArrowUp');
    await page.waitForTimeout(7000);
    await page.keyboard.up('ArrowUp');
    await page.waitForFunction(() => globalThis.crosstown?.view?.director?.mode === 'chase', undefined, {
      timeout: 60000,
    });
    await page.evaluate(() => {
      const { world } = globalThis.crosstown;
      world.police.cops.length = 0;
      world.police.state = 'pursuit';
      world.police.heat = 0.4;
      world.police.unseen = 1.6;
      world.crashFlash = 0;
    });
    await page.waitForTimeout(250);
  }

  if (view === 'banner') {
    // A pursuit banner (#356), put up rather than waited for: when one fires
    // is the playtest's to assert, and this is whether it reads over a street.
    await page.keyboard.down('ArrowUp');
    await page.waitForTimeout(7000);
    await page.keyboard.up('ArrowUp');
    await page.waitForFunction(() => globalThis.crosstown?.view?.director?.mode === 'chase', undefined, {
      timeout: 60000,
    });
    await page.evaluate(() => {
      const { world } = globalThis.crosstown;
      world.police.state = 'pursuit';
      world.police.heat = 0.4;
      world.crashFlash = 0;
      world.banners.current = { kind: 'heatUp', text: 'HEAT LEVEL 3', left: 30 };
    });
    await page.waitForTimeout(250);
  }

  if (view === 'card') {
    // The card after an escape (#354), with the banner that goes with it. Its
    // numbers are the playtest's to assert; this is whether it reads.
    await page.keyboard.down('ArrowUp');
    await page.waitForTimeout(7000);
    await page.keyboard.up('ArrowUp');
    await page.waitForFunction(() => globalThis.crosstown?.view?.director?.mode === 'chase', undefined, {
      timeout: 60000,
    });
    await page.evaluate(() => {
      const { world } = globalThis.crosstown;
      world.police.reset();
      world.crashFlash = 0;
      world.banners.current = { kind: 'escaped', text: 'PURSUIT EVADED', left: 30 };
      world.lastPursuit = { outcome: 'escaped', rep: 3050, seconds: 122.35, takedowns: 1, roadblocks: 2, peakLevel: 4 };
      world.cardLeft = 30;
    });
    await page.waitForTimeout(250);
  }

  if (view === 'nitro') {
    // The refill counters beside the speedometer (#351), put up rather than
    // driven for: which driving fills the bar is the playtests' to assert.
    await page.keyboard.down('ArrowUp');
    await page.waitForTimeout(7000);
    await page.keyboard.up('ArrowUp');
    await page.waitForFunction(() => globalThis.crosstown?.view?.director?.mode === 'chase', undefined, {
      timeout: 60000,
    });
    await page.evaluate(() => {
      const { world } = globalThis.crosstown;
      world.crashFlash = 0;
      world.nitro = 0.7;
      world.nitroCounters.add('oncoming', 2.4);
      world.nitroCounters.add('nearMiss', 3);
      world.nitroCounters.add('slipstream', 1.1);
      for (const c of world.nitroCounters.active) c.idle = -30;
    });
    await page.waitForTimeout(250);
  }

  if (view === 'roadblock') {
    // Drive first, so the car is out on a street with the chase camera settled
    // behind it - the director runs on real seconds and headless renders at a
    // couple of frames a second, so an earlier version of this shot was a
    // picture of the opening orbit with the barrier out of frame.
    await page.keyboard.down('ArrowUp');
    await page.waitForTimeout(7000);
    await page.keyboard.up('ArrowUp');
    await page.waitForFunction(() => globalThis.crosstown?.view?.director?.mode === 'chase', undefined, {
      timeout: 60000,
    });

    // The barrier is authored rather than placed by the pursuit, and that is
    // the honest trade: where one goes is asserted on in the playtests, and
    // what this picture is for is whether it reads as a wall with a way
    // through it from the driver's seat. Same shape, same renderer, same HUD.
    await page.evaluate(() => {
      const { world } = globalThis.crosstown;
      const metre = 135;
      const at = 25 * metre;
      const x = world.x + Math.sin(world.heading) * at;
      const z = world.z + Math.cos(world.heading) * at;
      // Across the way the car is pointing.
      const ax = Math.cos(world.heading);
      const az = -Math.sin(world.heading);
      const half = 10 * metre;
      const slot = 650 * 1.9;
      const gap = half * 0.45;

      const cars = [];
      const slots = Math.max(2, Math.round((half * 2) / slot));
      for (let i = 0; i < slots; i++) {
        const offset = -half + ((half * 2) / slots) * (i + 0.5);
        if (Math.abs(offset - gap) < 3.8 * metre) continue;
        cars.push({
          x: x + ax * offset,
          z: z + az * offset,
          y: world.y,
          heading: Math.atan2(ax, az),
          kind: 'state',
        });
      }
      // A pursuit has to be running or the block is swept up on the next
      // step: the police do not leave cruisers parked across a road they have
      // stopped chasing anyone on.
      world.police.state = 'pursuit';
      world.police.roadblocks.push({ road: world.onRoad, x, z, y: world.y, ax, az, half, gap, cars });
      world.police.heat = 0.6;
      world.speed = 0;
      world.crashFlash = 0;
    });
    await page.waitForFunction(() => globalThis.crosstown?.view?.director?.mode === 'chase', undefined, {
      timeout: 60000,
    });
    await page.waitForTimeout(1200);
  }

  if (view === 'enforcer') {
    // Same shape as the roadblock shot: drive out onto a street, wait for the
    // chase camera, then put the thing being photographed in front of the car.
    await page.keyboard.down('ArrowUp');
    await page.waitForTimeout(7000);
    await page.keyboard.up('ArrowUp');
    await page.waitForFunction(() => globalThis.crosstown?.view?.director?.mode === 'chase', undefined, {
      timeout: 60000,
    });

    await page.evaluate(() => {
      const { world } = globalThis.crosstown;
      const metre = 135;
      world.police.state = 'pursuit';
      world.police.heat = 0.7;
      // The scripted drive is timed off the wall clock, so it does not always
      // end in the same place: sometimes it ends against a building, and then
      // the crash camera would be what is running when the shutter opens.
      world.crashFlash = 0;

      // On the graph, not just at a position. The pursuit re-derives every
      // cop's place from its road and how far along it each step, so a cop
      // pushed in with a position and `t: 0.5` is silently teleported to the
      // middle of that road on the very next one.
      const road = world.onRoad;
      const a = world.city.nodes[road.a].pos;
      const b = world.city.nodes[road.b].pos;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len2 = Math.max(1, dx * dx + dz * dz);
      // Well back, because it closes at about 90 m of simulated time a second
      // and the shot is taken a frame or two later.
      const px = world.x + Math.sin(world.heading) * 70 * metre;
      const pz = world.z + Math.cos(world.heading) * 70 * metre;
      const along = Math.max(0, Math.min(1, ((px - a.x) * dx + (pz - a.z) * dz) / len2));
      // Facing back down the road at the car: head on is the whole point of it.
      const forward = Math.sin(world.heading) * dx + Math.cos(world.heading) * dz < 0;

      world.police.cops.push({
        road,
        t: forward ? along : 1 - along,
        forward,
        speed: 0,
        damage: 0,
        x: px,
        z: pz,
        y: world.y,
        heading: world.heading + Math.PI,
        kind: 'enforcer',
        role: 'enforcer',
      });
      world.speed = 0;
    });
    await page.waitForTimeout(600);
  }


  if (view === 'spikes') {
    // Drive out, wait for the chase camera, then lay a strip in front of the
    // car with the sliver of clean road it always leaves.
    await page.keyboard.down('ArrowUp');
    await page.waitForTimeout(7000);
    await page.keyboard.up('ArrowUp');
    await page.waitForFunction(() => globalThis.crosstown?.view?.director?.mode === 'chase', undefined, {
      timeout: 60000,
    });

    await page.evaluate(() => {
      const { world } = globalThis.crosstown;
      const metre = 135;
      // Far enough out that the car in the foreground is not standing on it.
      const at = 40 * metre;
      const half = world.onRoad.width / 2;
      world.police.state = 'pursuit';
      world.police.heat = 0.75;
      world.crashFlash = 0;
      world.police.spikes.push({
        road: world.onRoad,
        x: world.x + Math.sin(world.heading) * at,
        z: world.z + Math.cos(world.heading) * at,
        y: world.y,
        ax: Math.cos(world.heading),
        az: -Math.sin(world.heading),
        from: -half,
        to: half * 0.4,
      });
      // And the cost, in the same frame: one strip ahead and the clock from
      // one already run over. Not a state the game puts you in on its own, but
      // it puts both halves of the mechanic in one picture.
      world.shredded = 5;
      world.speed = 0;
    });
    await page.waitForTimeout(1200);
  }

  if (view === 'collection') {
    // With somewhere to go, so the map shows the route as well as the pins
    // (#90). The furthest Quick Wheel destination, which is the case the line
    // exists for: an arrow across a city with a river in it points at plenty
    // of places you cannot reach from where you stand.
    await page.waitForFunction(() => globalThis.crosstown?.view?.director?.mode === 'chase', undefined, {
      timeout: 60000,
    });
    await page.evaluate(() => {
      const { world } = globalThis.crosstown;
      const none = { up: false, down: false, left: false, right: false, nitro: false, confirm: false };
      let far = null;
      let gap = 0;
      for (const route of world.city.routes) {
        const away = Math.hypot(route.start.x - world.x, route.start.z - world.z);
        if (away > gap) {
          gap = away;
          far = { x: route.start.x, z: route.start.z, label: route.name };
        }
      }
      if (far) world.aimAt(far);
      world.step(1 / 60, none);
    });
  }

  if (view === 'billboard' || view === 'collection') {
    // Stand the car in front of a billboard it has not had yet. Waiting for a
    // scripted drive to find one of ninety is waiting a long time.
    await page.waitForFunction(() => globalThis.crosstown?.view?.director?.mode === 'chase', undefined, {
      timeout: 60000,
    });
    await page.evaluate(() => {
      const { world } = globalThis.crosstown;
      const metre = 135;
      const board = world.collectibles.billboards.find((b) => !world.collectibles.smashed.has(b.id));
      if (!board) return;
      // Back from it, facing it: `angle` is the way the board faces, so the
      // car stands out along that and looks the other way.
      world.x = board.at.x + Math.sin(board.angle) * 26 * metre;
      world.z = board.at.z + Math.cos(board.angle) * 26 * metre;
      world.y = board.y;
      world.heading = board.angle + Math.PI;
      world.speed = 0;
      world.crashFlash = 0;
      world.rep.total = 18400;
      // Some of the collection already found, so the map has both states in it.
      const some = world.collectibles.billboards.slice(1, 34).map((b) => b.id);
      world.collectibles.load(some, world.collectibles.cameras.slice(0, 9).map((c) => [c.id, 0.8]));
    });
    await page.waitForTimeout(1200);
    if (view === 'collection') {
      await page.keyboard.down('Tab');
      await page.waitForTimeout(900);
    }
  }

  if (view === 'newcar') {
    // The moment a parked car becomes yours (#181). Driven into rather than
    // stood beside: the banner is the thing being photographed, and it is what
    // a playtest saw as "the colour of my car just changed and I don't know
    // why".
    await page.waitForFunction(() => globalThis.crosstown?.view?.director?.mode === 'chase', undefined, {
      timeout: 60000,
    });
    await page.evaluate(() => {
      const { world } = globalThis.crosstown;
      const none = { up: false, down: false, left: false, right: false, nitro: false, confirm: false };
      const find = world.finds.waiting[3];
      if (!find) return;
      world.rep.total = 22600;
      world.crashFlash = 0;
      // Straight onto it, then a moment for the banner to come up.
      world.x = find.at.x;
      world.z = find.at.z;
      world.y = find.y;
      world.speed = 0;
      for (let t = 0; t < 0.6; t += 1 / 60) world.step(1 / 60, none);
    });
    await page.waitForTimeout(900);
  }

  if (view === 'streetfind') {
    // Stand off a parked car, looking at it. Finding one of seven by driving
    // is the player's job, not the screenshot's.
    await page.waitForFunction(() => globalThis.crosstown?.view?.director?.mode === 'chase', undefined, {
      timeout: 60000,
    });
    await page.evaluate(() => {
      const { world } = globalThis.crosstown;
      const metre = 135;
      const find = world.finds.waiting[3];
      if (!find) return;
      world.x = find.at.x + 22 * metre;
      world.z = find.at.z + 22 * metre;
      world.y = find.y;
      world.heading = Math.atan2(find.at.x - world.x, find.at.z - world.z);
      world.speed = 0;
      world.crashFlash = 0;
      world.rep.total = 22600;
    });
    // Long enough for the chase camera to catch up with the teleport: it eases
    // rather than cutting, and headless gives it about two frames a second.
    await page.waitForTimeout(2600);
  }

  if (view === 'startline') {
    // Parked on an event's start, not started (#357): the invite, and under it
    // the difficulty and what each place pays.
    await page.waitForFunction(() => globalThis.crosstown?.view?.director?.mode === 'chase', undefined, {
      timeout: 60000,
    });
    await page.evaluate(() => {
      const { world } = globalThis.crosstown;
      const route = world.city.routes[0];
      if (!route) return;
      world.x = route.start.x;
      world.z = route.start.z;
      world.crashFlash = 0;
      world.speed = 0;
    });
    await page.waitForTimeout(600);
  }

  if (view === 'rivalstart') {
    // Parked on a rival's own line (#419), with the Rep to be taken seriously:
    // their invite and card, and their amber target on the minimap.
    await page.waitForFunction(() => globalThis.crosstown?.view?.director?.mode === 'chase', undefined, {
      timeout: 60000,
    });
    await page.evaluate(() => {
      const { world } = globalThis.crosstown;
      world.rep.total = 1500;
      const route = world.rivalRoute;
      if (!route) return;
      world.x = route.start.x;
      world.z = route.start.z;
      world.heading = Math.atan2(route.points[1].x - route.start.x, route.points[1].z - route.start.z);
      world.crashFlash = 0;
      world.speed = 0;
      // A second of stepping to settle onto the rim road: dropped in at the
      // height it was spawned at, the car sits under the ground.
      const none = { up: false, down: false, left: false, right: false, nitro: false, confirm: false };
      for (let i = 0; i < 60; i++) world.step(1 / 60, none);
    });
    await page.waitForTimeout(600);
  }

  if (view === 'bodies') {
    // One parked car of each body style in a row across the road ahead (#434),
    // so the shapes can be judged side by side.
    await page.waitForFunction(() => globalThis.crosstown?.view?.director?.mode === 'chase', undefined, {
      timeout: 60000,
    });
    await page.evaluate(() => {
      const { world } = globalThis.crosstown;
      const none = { up: false, down: false, left: false, right: false, nitro: false, confirm: false };
      for (let i = 0; i < 30; i++) world.step(1 / 60, none);
      const styles = ['frame', 'roadster', 'hatch', 'coupe', 'wedge', 'saloon', 'suv', 'pickup'];
      const pick = {
        frame: 'wisp', roadster: 'tempest', hatch: 'sparrow', coupe: 'harrier',
        wedge: 'enduro', saloon: 'longhaul', suv: 'bulwark', pickup: 'bighorn',
      };
      const fx = Math.sin(world.heading), fz = Math.cos(world.heading);
      const m = 135;
      world.city.finds.length = 0;
      styles.forEach((style, i) => {
        const across = (i - 3.5) * 9 * m;
        world.city.finds.push({
          car: pick[style],
          at: { x: world.x + fx * 38 * m + fz * across, z: world.z + fz * 38 * m - fx * across },
          y: world.y,
          angle: world.heading + Math.PI / 2 + 0.5,
        });
      });
      world.speed = 0;
      world.crashFlash = 0;
    });
    await page.waitForTimeout(1500);
  }

  if (view === 'guide') {
    // In a race, stopped on the route and facing along it, so the lines on
    // the road (#443) run away from the camera the way they do while racing.
    await page.waitForFunction(() => globalThis.crosstown?.view?.director?.mode === 'chase', undefined, {
      timeout: 60000,
    });
    await page.evaluate(() => {
      const { world } = globalThis.crosstown;
      const none = { up: false, down: false, left: false, right: false, nitro: false, confirm: false };
      const route = world.city.routes.find((r) => r.kind === 'circuit');
      if (!route) return;
      world.x = route.start.x;
      world.z = route.start.z;
      world.step(1 / 60, { ...none, confirm: true });
      for (let t = 0; t < 3.2; t += 1 / 60) world.step(1 / 60, none);
      // Driven a little way round by the route itself, so the car is on the
      // road and pointed along it, then held there.
      const along = (d) => {
        let left = d;
        for (let i = 0; i < route.points.length; i++) {
          const p = route.points[i], q = route.points[(i + 1) % route.points.length];
          const span = Math.hypot(q.x - p.x, q.z - p.z);
          if (left <= span) return { x: p.x + (q.x - p.x) * (left / span), z: p.z + (q.z - p.z) * (left / span), h: Math.atan2(q.x - p.x, q.z - p.z) };
          left -= span;
        }
        return { x: route.start.x, z: route.start.z, h: 0 };
      };
      for (let d = 0; d < 400 * 135; d += 60 * 135 / 60) {
        const at = along(d);
        world.x = at.x;
        world.z = at.z;
        world.heading = at.h;
        world.speed = 0;
        world.step(1 / 60, none);
      }
      world.crashFlash = 0;
    });
    await page.waitForTimeout(2500);
  }

  if (view === 'burnout') {
    // Wheels spinning on the spot (#360), away from any marker so it smokes
    // and starts nothing. The frames are real time here, so the keys are held
    // for real time too.
    await page.waitForFunction(() => globalThis.crosstown?.view?.director?.mode === 'chase', undefined, {
      timeout: 60000,
    });
    await page.evaluate(() => {
      globalThis.crosstown.world.speed = 0;
      globalThis.crosstown.world.crashFlash = 0;
    });
    await page.keyboard.down('ArrowUp');
    await page.keyboard.down('ArrowDown');
    await page.waitForTimeout(1500);
  }

  if (view === 'race' || view === 'speedrun') {
    // Start a circuit and run a few seconds of it, so the shot has the lap
    // counter, the position, the arrow, the gate and the rival in it.
    await page.waitForFunction(() => globalThis.crosstown?.view?.director?.mode === 'chase', undefined, {
      timeout: 60000,
    });
    await page.evaluate((which) => { globalThis.__shotView = which; }, view);
    await page.evaluate(() => {
      const { world } = globalThis.crosstown;
      const kind = globalThis.__shotView === 'speedrun' ? 'speedrun' : 'circuit';
      const route = world.city.routes.find((r) => r.kind === kind);
      if (!route) return;
      world.x = route.start.x;
      world.z = route.start.z;
      world.y = 0;
      world.crashFlash = 0;
      world.rep.total = 31200;
      // The countdown is stepped through by hand: at two frames a second the
      // three seconds of lights would take most of a minute of real time.
      const none = { up: false, down: false, left: false, right: false, nitro: false, confirm: false };
      world.step(1 / 60, { ...none, confirm: true });
      for (let t = 0; t < 3.2; t += 1 / 60) world.step(1 / 60, none);
      // Then a little way round the lap, so the arrow has somewhere to point.
      world.heading = Math.atan2(
        route.checkpoints[0].x - world.x,
        route.checkpoints[0].z - world.z,
      );
      world.speed = world.maxSpeed * 0.45;
    });
    // Long enough to be up among the field rather than last off the line: the
    // shot is of a race, and a race is cars around you.
    await page.keyboard.down('ArrowUp');
    if (view === 'race') await page.keyboard.down('Shift');
    // A circuit shot wants the pack around the car, which takes a while to
    // catch. A speed run has nobody in it, so a short run is enough - and a
    // long one ends against a building, which is a picture of a wall.
    await page.waitForTimeout(view === 'race' ? 4000 : 2200);
    if (view === 'race') await page.keyboard.up('Shift');
    await page.keyboard.up('ArrowUp');
    await page.waitForTimeout(400);
  }

  if (view === 'flyover') {
    // Put a circuit's lights on and let the director take the camera up over
    // the course (#359). The world holds still under it, so the shot is of the
    // course and the card, partway round.
    await page.waitForFunction(() => globalThis.crosstown?.view?.director?.mode === 'chase', undefined, {
      timeout: 60000,
    });
    await page.evaluate(() => {
      const { world } = globalThis.crosstown;
      const route = world.city.routes.find((r) => r.kind === 'circuit');
      if (!route) return;
      world.x = route.start.x;
      world.z = route.start.z;
      world.y = 0;
      world.crashFlash = 0;
      const none = { up: false, down: false, left: false, right: false, nitro: false, confirm: false };
      world.step(1 / 60, { ...none, confirm: true });
    });
    await page.waitForFunction(() => globalThis.crosstown?.view?.director?.mode === 'flyover', undefined, {
      timeout: 20000,
    });
    await page.waitForTimeout(5000);
  }

  if (view === 'ambush') {
    // Park on a trap and spring it: the shot is of four cars already around
    // the car with the clock running, which is the whole event.
    await page.waitForFunction(() => globalThis.crosstown?.view?.director?.mode === 'chase', undefined, {
      timeout: 60000,
    });
    await page.evaluate(() => {
      const { world } = globalThis.crosstown;
      const none = { up: false, down: false, left: false, right: false, nitro: false, confirm: false };
      const spot = world.city.ambushes[3];
      world.x = spot.at.x;
      world.z = spot.at.z;
      world.y = 0;
      world.crashFlash = 0;
      world.rep.total = 40100;
      world.step(1 / 60, { ...none, confirm: true });
      for (let t = 0; t < 3; t += 1 / 60) world.step(1 / 60, none);
    });
    await page.waitForTimeout(1200);
  }

  if (view === 'repair') {
    // Stand a beaten-up car short of a repair gantry, looking at it: the shot
    // is of the damage bar, the dulled paint and the thing that fixes both.
    await page.waitForFunction(() => globalThis.crosstown?.view?.director?.mode === 'chase', undefined, {
      timeout: 60000,
    });
    await page.evaluate(() => {
      const { world } = globalThis.crosstown;
      const metre = 135;
      const shop = world.city.repairs[0];
      if (!shop) return;
      // Back down the road it sits on, facing it.
      world.x = shop.at.x - Math.sin(shop.angle) * 34 * metre;
      world.z = shop.at.z - Math.cos(shop.angle) * 34 * metre;
      world.y = shop.y;
      world.heading = shop.angle;
      world.speed = 0;
      world.crashFlash = 0;
      world.damage = 0.85;
      world.rep.total = 48300;
    });
    await page.waitForTimeout(2400);
  }

  if (view === 'at') {
    // The car anywhere (#488): for looking at an area being built, where no
    // fixed viewpoint goes. Heading in degrees, 0 up the map (+z).
    const [x, z, heading = 0] = (flag('--at') ?? '').split(',').map(Number);
    await page.waitForFunction(() => globalThis.crosstown?.view?.director?.mode === 'chase', undefined, { timeout: 60000 });
    await page.evaluate(
      ({ x, z, heading }) => {
        const { world } = globalThis.crosstown;
        world.x = x * 135;
        world.z = z * 135;
        world.heading = (heading * Math.PI) / 180;
        world.recover();
        world.heading = (heading * Math.PI) / 180;
        world.speed = 0;
        // Cut the chase camera to the car rather than flying it in from the
        // spawn, which can be kilometres off and through a row of buildings.
        globalThis.crosstown.view.director.started = false;
      },
      { x, z, heading },
    );
    await page.waitForTimeout(2400);
  }

  if (view === 'busted') {
    // What a bust costs (#178). Stepped by hand: a bust needs a unit holding
    // station on a stopped car for `BUST_TIME`, and waiting for one to happen
    // by driving is waiting for the thing the issue says never happens.
    await page.waitForFunction(() => globalThis.crosstown?.view?.director?.mode === 'chase', undefined, {
      timeout: 60000,
    });
    await page.evaluate(() => {
      const { world } = globalThis.crosstown;
      const none = { up: false, down: false, left: false, right: false, nitro: false, confirm: false };
      world.rep.total = 24000;
      world.crashFlash = 0;
      // One step while still clear, because that is when the world records
      // what a pursuit has to lose. Opening one by hand without it makes the
      // whole total the stake, and the shot then shows a bust taking
      // everything - which is the one thing #178 decided it must not do.
      world.step(1 / 60, none);
      // A pursuit that has been running and paying, then a car that stops.
      world.police.heat = 0.62;
      world.police.rammed(world);
      for (let t = 0; t < 40; t += 1 / 60) {
        if (t < 25) world.speed = world.maxSpeed * 0.7;
        world.step(1 / 60, { ...none, up: t < 25 });
        if (world.busted) break;
      }
    });
    await page.waitForTimeout(900);
  }

  if (view === 'signage') {
    // Street furniture, close enough to see (#11). Finding a sign to stand at
    // took four attempts: the first sign in the list is at the far corner of
    // the map, and 22 m back from one at a junction puts the camera inside a
    // block. So: the sign nearest the middle of the city, and the first of
    // eight bearings that leaves the car on a road.
    await page.waitForFunction(() => globalThis.crosstown?.view?.director?.mode === 'chase', undefined, {
      timeout: 60000,
    });
    await page.evaluate(() => {
      const { world } = globalThis.crosstown;
      const metre = 135;
      const none = { up: false, down: false, left: false, right: false, nitro: false, confirm: false };
      const mid = {
        x: (world.city.bounds.minX + world.city.bounds.maxX) / 2,
        z: (world.city.bounds.minZ + world.city.bounds.maxZ) / 2,
      };
      const signs = world.city.furniture
        .filter((p) => p.kind === 'sign')
        .sort(
          (a, b) =>
            Math.hypot(a.at.x - mid.x, a.at.z - mid.z) - Math.hypot(b.at.x - mid.x, b.at.z - mid.z),
        );
      for (const sign of signs) {
        let placed = false;
        for (let k = 0; k < 8 && !placed; k++) {
          const bearing = (k / 8) * Math.PI * 2;
          world.x = sign.at.x + Math.sin(bearing) * 16 * metre;
          world.z = sign.at.z + Math.cos(bearing) * 16 * metre;
          world.y = sign.y;
          world.heading = Math.atan2(sign.at.x - world.x, sign.at.z - world.z);
          world.speed = 0;
          world.step(1 / 60, none);
          placed = !!world.onRoad;
        }
        if (placed) break;
      }
      world.speed = 0;
      world.crashFlash = 0;
    });
    await page.waitForTimeout(1500);
  }

  if (view === 'hour') {
    // The city at a time of day (#180). `HOUR=3 npm run cityshot -- --view
    // hour` takes the middle of the night; the default is dusk, which is the
    // hour that shows both halves - the lamps and the windows on, and enough
    // sky left to see the city against.
    const hour = Number(process.env.HOUR ?? 19.5);
    await page.waitForFunction(() => globalThis.crosstown?.view?.director?.mode === 'chase', undefined, {
      timeout: 60000,
    });
    await page.evaluate((at) => {
      const { world } = globalThis.crosstown;
      const none = { up: false, down: false, left: false, right: false, nitro: false, confirm: false };
      const metre = 135;
      // Down a long downtown street, where there are lamps and towers to light.
      const road = world.city.roads.find(
        (r) => r.district === 'downtown' && r.class === 'arterial' && r.length > 400 * metre,
      );
      if (road) {
        const a = world.city.nodes[road.a].pos;
        const b = world.city.nodes[road.b].pos;
        world.x = a.x + (b.x - a.x) * 0.3;
        world.z = a.z + (b.z - a.z) * 0.3;
        world.y = 0;
        world.heading = Math.atan2(b.x - a.x, b.z - a.z);
      }
      world.speed = 0;
      world.crashFlash = 0;
      world.rep.total = 22400;
      for (let t = 0; t < 6; t += 1 / 60) world.step(1 / 60, none);
      // Set last: the clock runs while the world steps, and the point of the
      // shot is the hour that was asked for.
      world.hour = at;
    }, hour);
    await page.waitForTimeout(1400);
  }

  if (view === 'patrol') {
    // Free roam with a patrol car in it (#177): no heat bar, no siren, a
    // marked car going about its business, and nothing after you. The shot is
    // of the state that did not exist before - twelve seconds in, this used to
    // be a pursuit whatever anyone did.
    await page.waitForFunction(() => globalThis.crosstown?.view?.director?.mode === 'chase', undefined, {
      timeout: 60000,
    });
    await page.evaluate(() => {
      const { world } = globalThis.crosstown;
      const metre = 135;
      const patrol = world.police.cops.find((c) => c.role === 'patrol');
      if (!patrol) return;
      // Put the car a little way behind the patrol, on the patrol's own road,
      // looking at it. The pursuit re-derives a unit's place from the graph
      // every step, so the *car* is what moves here, never the cop.
      world.x = patrol.x - Math.sin(patrol.heading) * 26 * metre;
      world.z = patrol.z - Math.cos(patrol.heading) * 26 * metre;
      world.y = patrol.y;
      world.heading = patrol.heading;
      world.speed = 0;
      world.crashFlash = 0;
      world.rep.total = 22400;
    });
    await page.waitForTimeout(1200);
  }

  if (view === 'stuck') {
    // The way out being offered (#179), and driven into rather than arranged:
    // the same held turn that makes the `crash` shot ends nose-first against a
    // building, and holding the throttle there is exactly the state a player
    // gets into. Physics runs off real elapsed time rather than frames, so the
    // stuck clock keeps its own time however slowly this renders.
    await page.waitForFunction(() => globalThis.crosstown?.view?.director?.mode === 'chase', undefined, {
      timeout: 60000,
    });
    await page.evaluate(() => {
      const { world } = globalThis.crosstown;
      const metre = 135;
      const none = { up: false, down: false, left: false, right: false, nitro: false, confirm: false };

      // A wall with road in front of it. Driving into one at random is how the
      // first attempt at this shot went and it photographed the inside of a
      // block: what makes the picture legible is the street the car came off.
      const buildings = [...world.city.buildings]
        .sort(
          (a, b) =>
            Math.hypot((a.footprint.minX + a.footprint.maxX) / 2 - world.x, (a.footprint.minZ + a.footprint.maxZ) / 2 - world.z) -
            Math.hypot((b.footprint.minX + b.footprint.maxX) / 2 - world.x, (b.footprint.minZ + b.footprint.maxZ) / 2 - world.z),
        )
        .slice(0, 40);
      const faces = [
        { x: 0, z: -1, heading: 0 },
        { x: 0, z: 1, heading: Math.PI },
        { x: -1, z: 0, heading: Math.PI / 2 },
        { x: 1, z: 0, heading: -Math.PI / 2 },
      ];

      let placed = false;
      for (const building of buildings) {
        const f = building.footprint;
        for (const face of faces) {
          world.x = (f.minX + f.maxX) / 2 + face.x * ((f.maxX - f.minX) / 2 + 5 * metre);
          world.z = (f.minZ + f.maxZ) / 2 + face.z * ((f.maxZ - f.minZ) / 2 + 5 * metre);
          world.y = 0;
          world.heading = face.heading;
          world.speed = 0;
          world.step(1 / 60, none);
          if (world.onRoad) {
            placed = true;
            break;
          }
        }
        if (placed) break;
      }

      // Then hold the throttle into it. Stepped by hand: the car rocks against
      // the wall for the whole of `STUCK_TIME`, and at two frames a second a
      // driven version of this is thirty seconds of real time and no more
      // certain of where it ends up.
      world.crashFlash = 0;
      world.rep.total = 22400;
      for (let t = 0; t < 5; t += 1 / 60) world.step(1 / 60, { ...none, up: true });
      world.speed = 0;
      world.crashFlash = 0;
    });
    await page.waitForTimeout(1600);
  }

  if (view === 'claim') {
    // Start the second half by hand: the first half is a three-lap race, and
    // waiting for a scripted driver to win one is waiting a long time.
    await page.waitForFunction(() => globalThis.crosstown?.view?.director?.mode === 'chase', undefined, {
      timeout: 60000,
    });
    await page.evaluate(() => {
      const { world } = globalThis.crosstown;
      const metre = 135;
      const none = { up: false, down: false, left: false, right: false, nitro: false, confirm: false };
      world.crashFlash = 0;
      world.rep.total = 57400;
      world.claim.begin(world.currentRival, world);
      world.police.heat = 0.45;
      // A few seconds of them running, then sit on the bumper for the shot.
      for (let t = 0; t < 4; t += 1 / 60) world.step(1 / 60, none);
      const runner = world.claim.runner;
      if (!runner) return;
      world.x = runner.x - Math.sin(runner.heading) * 9 * metre;
      world.z = runner.z - Math.cos(runner.heading) * 9 * metre;
      world.y = runner.y;
      world.heading = runner.heading;
      world.speed = world.maxSpeed * 0.6;
    });
    await page.waitForTimeout(900);
  }

  if (view === 'wheel') {
    // Drive out, hand the player a garage worth looking at, then hold Q.
    await page.keyboard.down('ArrowUp');
    await page.waitForTimeout(6000);
    await page.keyboard.up('ArrowUp');
    await page.waitForFunction(() => globalThis.crosstown?.view?.director?.mode === 'chase', undefined, {
      timeout: 60000,
    });
    await page.evaluate(() => {
      const { world } = globalThis.crosstown;
      world.crashFlash = 0;
      world.rep.total = 61800;
      for (const id of ['kite', 'verso', 'ridgeback', 'hatchling', 'surge', 'nightfall']) {
        world.finds.claim(id);
      }
      // A few parts earned and a couple bolted on, so the parts branch has
      // both states in it (#68).
      for (let i = 0; i < 5; i++) world.finds.earn(world.car.id);
      world.finds.toggle(world.car.id, 'block');
      world.finds.toggle(world.car.id, 'track-tyres');
      world.drive(world.car);
    });
    // Open the Quick Menu, down to CUSTOMIZE CAR and into it (#420): the
    // parts branch has both states in it, and the fitted panel beside it.
    for (const key of ['l', 'k', 'l']) {
      // A frame is about half a second headless, so each press is held for
      // more than one or its edge can fall between frames.
      await page.keyboard.down(key);
      await page.waitForTimeout(1100);
      await page.keyboard.up(key);
      await page.waitForTimeout(1100);
    }
  }

  if (view === 'touch') {
    // The on-screen controls only appear once a finger has arrived, so the
    // shot has to touch the screen before it can photograph them (#89).
    await page.keyboard.down('ArrowUp');
    await page.waitForTimeout(6000);
    await page.keyboard.up('ArrowUp');
    await page.waitForFunction(() => globalThis.crosstown?.view?.director?.mode === 'chase', undefined, {
      timeout: 60000,
    });
    await page.evaluate(() => {
      const { world } = globalThis.crosstown;
      world.crashFlash = 0;
      world.rep.total = 12400;
    });
    // Two fingers: steering held left and the throttle down, which is also the
    // multi-touch case the whole thing exists for. Dispatched by hand rather
    // than through Playwright's touchscreen, which needs the context created
    // with `hasTouch` and this one is shared with every other view.
    await page.evaluate(() => {
      const canvas = document.getElementById('game');
      const rect = canvas.getBoundingClientRect();
      const at = (x, y) => ({
        clientX: rect.left + (x / 1024) * rect.width,
        clientY: rect.top + (y / 640) * rect.height,
      });
      canvas.dispatchEvent(
        new TouchEvent('touchstart', {
          bubbles: true,
          cancelable: true,
          touches: [
            new Touch({ identifier: 1, target: canvas, ...at(92, 562) }),
            new Touch({ identifier: 2, target: canvas, ...at(810, 562) }),
          ],
        }),
      );
    });
    await page.waitForTimeout(900);
  }

  if (view === 'breaker') {
    // Line the car up short of a gate with a cruiser on its bumper, so the
    // shot has the thing about to come down and the thing about to be under it.
    await page.waitForFunction(() => globalThis.crosstown?.view?.director?.mode === 'chase', undefined, {
      timeout: 60000,
    });
    await page.evaluate(() => {
      const { world } = globalThis.crosstown;
      const metre = 135;
      const gate = world.city.breakables.find((b) => b.kind === 'gate');
      if (!gate) return;
      // `angle` is along the road the gate stands beside, so approach along it.
      world.x = gate.at.x - Math.sin(gate.angle) * 30 * metre;
      world.z = gate.at.z - Math.cos(gate.angle) * 30 * metre;
      world.y = gate.y;
      world.heading = gate.angle;
      // Rolling at it rather than through it: the picture is of the thing
      // about to come down and the thing about to be under it.
      world.speed = world.maxSpeed * 0.15;
      world.crashFlash = 0;
      world.rep.total = 30500;
      world.police.state = 'pursuit';
      world.police.heat = 0.5;
      world.police.cops.push({
        road: world.onRoad,
        t: 0.5,
        forward: true,
        speed: 0,
        damage: 0,
        x: world.x - Math.sin(world.heading) * 8 * metre,
        z: world.z - Math.cos(world.heading) * 8 * metre,
        y: world.y,
        heading: world.heading,
        kind: 'cruiser',
        role: 'chase',
      });
    });
    await page.waitForTimeout(700);
  }

  if (view === 'radio') {
    // Run a pursuit through several of the things that get called out, by
    // hand: waiting for a scripted drive to draw a roadblock and a spike strip
    // in one go is waiting all afternoon.
    await page.keyboard.down('ArrowUp');
    await page.waitForTimeout(6000);
    await page.keyboard.up('ArrowUp');
    await page.waitForFunction(() => globalThis.crosstown?.view?.director?.mode === 'chase', undefined, {
      timeout: 60000,
    });
    await page.evaluate(() => {
      const { world } = globalThis.crosstown;
      const metre = 135;
      const none = { up: false, down: false, left: false, right: false, nitro: false, confirm: false };
      world.crashFlash = 0;
      world.rep.total = 21900;

      // A pursuit, then the hazards arriving one after another. The radio
      // spaces them out on its own, which is the thing being photographed.
      world.police.state = 'pursuit';
      world.police.heat = 0.8;
      world.police.cops.push({
        road: world.onRoad, t: 0.5, forward: true, speed: 0, damage: 0,
        x: world.x - Math.sin(world.heading) * 40 * metre,
        z: world.z - Math.cos(world.heading) * 40 * metre,
        y: world.y, heading: world.heading, kind: 'state', role: 'chase',
      });
      world.step(1 / 60, none);
      world.police.roadblocks.push({
        road: world.onRoad,
        x: world.x + Math.sin(world.heading) * 200 * metre,
        z: world.z + Math.cos(world.heading) * 200 * metre,
        y: 0, ax: Math.cos(world.heading), az: -Math.sin(world.heading),
        half: 10 * metre, gap: null, cars: [],
      });
      for (let t = 0; t < 2.4; t += 1 / 60) world.step(1 / 60, none);
      world.police.spikes.push({
        road: world.onRoad,
        x: world.x + Math.sin(world.heading) * 400 * metre,
        z: world.z + Math.cos(world.heading) * 400 * metre,
        y: 0, ax: Math.cos(world.heading), az: -Math.sin(world.heading),
        from: -10 * metre, to: 4 * metre,
      });
      for (let t = 0; t < 2.4; t += 1 / 60) world.step(1 / 60, none);
      world.speed = world.maxSpeed * 0.4;
    });
    // Held at speed while the radio catches up: since #178 a car standing
    // still with a unit on it is busted in three and a half seconds, and the
    // first version of this shot was a BUSTED overlay with the callouts behind
    // it.
    await page.evaluate(() => {
      const { world } = globalThis.crosstown;
      const none = { up: false, down: false, left: false, right: false, nitro: false, confirm: false };
      for (let t = 0; t < 3; t += 1 / 60) {
        world.speed = world.maxSpeed * 0.4;
        world.step(1 / 60, none);
      }
    });
    await page.waitForTimeout(900);
  }

  if (view === 'pursuit') {
    // Long enough for the cops to arrive, driving a loop so the car stays in
    // the middle of the city rather than parking against the coast.
    for (let i = 0; i < 16; i++) {
      await page.keyboard.down('ArrowUp');
      await page.keyboard.down(i % 2 ? 'ArrowRight' : 'ArrowLeft');
      await page.waitForTimeout(1600);
      await page.keyboard.up(i % 2 ? 'ArrowRight' : 'ArrowLeft');
    }
    // Then glance behind, which is the only way to photograph something that
    // is by definition behind you.
    await page.keyboard.down('b');
    await page.waitForTimeout(600);
  }

  const blank = await page.evaluate(() => {
    const canvas = document.getElementById('game3d');
    return !canvas || canvas.width === 0;
  });
  if (blank) console.error(`  ${view}: no canvas`);

  // The HUD is a separate canvas over the world, so a shot of the WebGL canvas
  // alone is a shot with no HUD in it. Capture the stage for the driving views.
  const shot = DRIVING.has(view) ? '.stage' : '#game3d';
  await page.locator(shot).screenshot({ path: `${OUT}/city-${view}.png`, timeout: 120000 });
  if (DRIVING.has(view)) {
    if (view === 'collection') await page.keyboard.up('Tab');
    await page.keyboard.up('ArrowUp');
    if (view === 'pursuit') await page.keyboard.up('b');
    if (view === 'burnout') await page.keyboard.up('ArrowDown');
  }
  console.log(`captured ${OUT}/city-${view}.png`);
}

await browser.close();
await server.close();
