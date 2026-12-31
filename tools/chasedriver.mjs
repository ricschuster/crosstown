// The driver of a chase: the reference driver, given somebody to follow.
//
// It follows the road the runner took, the way anybody follows a car in front,
// and hits them when there is a clear run at them. It used to ask the map for
// a route every second and a half from wherever the car was, which starts at
// the nearest junction and so began, half the time, with turning round; an
// expert was never within forty-five metres of a car it was faster than.
import { routeDriver, carAheadLimit } from './citydriver.mjs';

export function runDown(world, K, routeTo, { skill, seed, none, watch = null }) {
  const M = K.UNITS_PER_METRE;
  const { city } = world;
  const gap = (p) => Math.hypot(p.x - world.x, p.z - world.z);
  const ahead = (car) => city.nodes[car.forward ? car.road.b : car.road.a].pos;
  const behind = (car) => city.nodes[car.forward ? car.road.a : car.road.b].pos;
  let clock = 0;
  let points = null;
  let driver = null;
  let along = 0;
  let road = null;
  let still = 0;
  let lost = 0;

  /** The road as it was driven: here, then every junction they went through. */
  const follow = (path) => {
    points = path.filter((p, i, all) => i === 0 || Math.hypot(p.x - all[i - 1].x, p.z - all[i - 1].z) > 1);
    driver = points.length > 1 ? routeDriver({ kind: 'sprint', points }, K, { skill, seed }) : null;
  };

  while (world.claim.state === 'running' && !world.busted && clock < 400) {
    const runner = world.claim.runner;
    if (!points) {
      // Where they are, back as far as this car: the end of the race.
      const from = behind(runner);
      const own = Math.hypot(from.x - runner.x, from.z - runner.z) > gap(runner);
      follow([...(own ? [] : [{ x: world.x, z: world.z }]), from, ahead(runner)]);
      road = runner.road;
      along = driver?.progress(world.x, world.z, 0).along ?? 0;
    } else if (runner.road !== road) {
      road = runner.road;
      const last = points[points.length - 1];
      const from = behind(runner);
      // More than one junction in a step, on the city's shortest pieces.
      const joined = Math.hypot(last.x - from.x, last.z - from.z) < 1;
      follow([...points, ...(joined ? [] : [from]), ahead(runner)]);
    }

    let found = driver?.progress(world.x, world.z, along);
    // Knocked off it, or left a long way behind: look at the map, once.
    lost = found && found.off < 30 * M ? 0 : lost + K.STEP;
    if (lost > 2) {
      lost = 0;
      follow([{ x: world.x, z: world.z }, ...routeTo(city, world, runner), ahead(runner)]);
      along = 0;
      found = driver?.progress(world.x, world.z, 0);
    }

    // Where they will be by the time this car could be there.
    const away = gap(runner);
    const lead = Math.min(1, away / Math.max(30 * M, world.speed));
    const x = runner.x + Math.sin(runner.heading) * runner.speed * lead;
    const z = runner.z + Math.cos(runner.heading) * runner.speed * lead;
    const at = Math.atan2(x - world.x, z - world.z);
    const turn = (to) => Math.atan2(Math.sin(to - world.heading), Math.cos(to - world.heading));
    // A clear run: near, ahead, level, and no corner between the two cars.
    const clear =
      away < 45 * M && Math.abs(turn(at)) < 0.5 && Math.abs(runner.y - world.y) < 4 * M && Math.abs(turn(runner.heading)) < 0.6;
    let want = at;
    let target = world.maxSpeed * 0.3;
    if (found) {
      along = found.along;
      // The bend coming is still a bend with somebody to hit in front of it.
      target = driver.target(along, world.speed, world.maxSpeed);
      if (!clear) {
        want = driver.steer(found, world.speed);
        target = Math.min(target, carAheadLimit(world, K));
        // Past them: let them come by again rather than drive off.
        if (away < 60 * M && Math.abs(turn(Math.atan2(runner.x - world.x, runner.z - world.z))) > 1.4) {
          target = Math.min(target, runner.speed * 0.5);
        }
      } else {
        // Into them with something in hand: matching their speed on the bumper
        // is not a hit, which is what a more careful driver spent its chase on.
        target = Math.max(target, runner.speed + world.maxSpeed * 0.25);
      }
    }

    const error = turn(want);
    if (Math.abs(error) > 1) target = Math.min(target, world.maxSpeed * 0.2);
    still = Math.abs(world.speed) < 15 * 4 ? still + K.STEP : Math.max(0, still - K.STEP);
    const back = still > 1.2;
    if (still > 2.4) still = 0;
    const up = !back && world.speed < target * 0.98;
    clock += K.STEP;
    watch?.(runner, `target ${(target / world.maxSpeed).toFixed(2)} err ${error.toFixed(2)} ${clear ? 'clear' : ''} at ${Math.round(world.x / M)},${Math.round(world.z / M)} them ${Math.round(runner.x / M)},${Math.round(runner.z / M)}`);
    world.step(K.STEP, {
      ...none,
      left: back ? error < 0 : error > 0.02,
      right: back ? error > 0 : error < -0.02,
      up,
      down: back || world.speed > target * 1.08,
      confirm: world.canRecover && Math.floor(clock * 4) % 2 === 0,
      nitro: up && !back && Math.abs(error) < 0.1 && world.nitro > 0.05,
    });
  }
  return clock;
}
