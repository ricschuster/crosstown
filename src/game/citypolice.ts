import { onApron } from './city/aprons';
import { aheadOf, nearestRoad, roadField } from './city/roadfield';
import type { RoadField } from './city/roadfield';
import {
  COP_RESPAWN,
  COP_BUST_COOLDOWN,
  COP_SPAWN_INTERVAL,
  CITY_COP_LOSE,
  BUST_TIME,
  BUST_SPEED_FRAC,
  CITY_HEAT_RISE,
  CITY_HEAT_DECAY,
  CITY_COP_SPAWN,
  CITY_BUST_DISTANCE,
  CITY_PURSUIT_RANGE,
  SEEN_RANGE,
  TUNNEL_COVER,
  LOSE_CONTACT_TIME,
  SEARCH_TIME,
  SEARCH_TIME_PER_LEVEL,
  SEARCH_RADIUS,
  SEARCH_RADIUS_PER_LEVEL,
  SEARCH_UNITS,
  SEARCH_INSIDE_RATE,
  SEARCH_REACHED,
  TRAFFIC_LANE,
  HEAT_LEVELS,
  HEAT_LEVEL_COUNT,
  COP_UNITS,
  ACCEL_TIME,
  BRAKE_RATE,
  REFERENCE_TOP_SPEED,
  SURFACE_REACH,
  ROADBLOCK_MIN_LEVEL,
  RACE_ROADBLOCK_MIN_LEVEL,
  RACE_ROADBLOCK_BEFORE_GATE,
  ROADBLOCK_MAX,
  ROADBLOCK_INTERVAL,
  ROADBLOCK_LEAD_TIME,
  ROADBLOCK_MIN_LEAD,
  ROADBLOCK_MAX_LEAD,
  ROADBLOCK_SPACING,
  ROADBLOCK_FORGET,
  ROADBLOCK_ALIGN,
  RACE_CHASE_RANGE,
  ROADBLOCK_MIN_WIDTH,
  ROADBLOCK_GAP,
  ROADBLOCK_GAP_CHANCE,
  ROADBLOCK_GAP_FALLOFF,
  ROADBLOCK_CAR_SLOT,
  ENFORCER_MIN_LEVEL,
  ENFORCER_SPAWN,
  ENFORCER_INTERVAL,
  ENFORCER_ACROSS,
  SPIKE_MIN_LEVEL,
  SPIKE_MAX,
  SPIKE_INTERVAL,
  SPIKE_LEAD_TIME,
  SPIKE_MIN_LEAD,
  SPIKE_MAX_LEAD,
  SPIKE_SPACING,
  SPIKE_COVER,
  SPIKE_COVER_PER_LEVEL,
  PATROL_IN_CITY,
  PATROL_RADIUS,
  PATROL_SPAWN_MIN,
  COP_LEASH,
  COP_OFF_ROAD,
  APRON_SPEED_FRAC,
  COP_PASSED,
  COP_HOLD_RANGE,
  COP_HOLD_PACE,
  COP_TURN_KEPT,
  PATROL_PACE,
  type CopKind,
} from './constants';
import { lineBlocked, type CityGrid } from './city/grid';
import type { Rng } from './city/rng';
import type { City, CityRoad } from './city/types';
import { advanceAlong, directionOf, exitsFrom, placeOnRoad, type GraphCar } from './graphcar';
import { surfaceAt } from './city/grid';
import { groundAt } from './city/terrain';

export interface Cop extends GraphCar {
  /** What kind of unit this is: decides its pace, and how it is drawn. */
  kind: CopKind;
  /**
   * What it is here to do (#61).
   *
   * A `chase` unit follows you and sits in the lane beside yours. An
   * `enforcer` comes in from in front and holds *your* line, which is a
   * different job rather than a harder version of the same one: it is spawned
   * ahead instead of behind, and it steers toward you rather than alongside.
   *
   * A `patrol` is neither (#177). It drives the network the way traffic does,
   * takes no interest in you, and is scenery right up until it sees you do
   * something - at which point it becomes a `chase` unit and the pursuit it
   * starts is one you can point at. Everything a pursuit reads - the bust
   * timer, the budget, eyes-on - skips them.
   */
  role: 'chase' | 'enforcer' | 'patrol';
  /** Where across the road an Enforcer has got to, following your line. */
  across?: number;
  /**
   * How far this unit has come off the road to follow you (#220).
   *
   * Zero for a car on the network, which is nearly all of them nearly all of
   * the time. Above zero the car is driving over open ground on a bearing
   * rather than along a road, and `COP_LEASH` is as far as it may get before
   * it has to be back on the graph - so this is a step off the kerb and back,
   * not a second navigation model.
   */
  offRoad: number;
  /**
   * The spot this unit is checking, while the pursuit is cooling (#178).
   *
   * A search where every car drives to the same point is a search that covers
   * one street of a 670 m circle. Each unit gets its own place to look and
   * takes another when it gets there, which is what makes sweeping an area
   * different from converging on a dot.
   */
  look?: { x: number; z: number };
}

/**
 * What started a pursuit (#177).
 *
 * Carried so the radio can say it. "It is legible that *that* is what did it"
 * is half the issue: a pursuit that begins for a reason you cannot name is not
 * meaningfully different from one that begins on a timer.
 */
export type Provocation = 'speeding' | 'rammed' | 'crashed' | 'damage' | 'racing';

/**
 * Escaping is two stages, not one (#63).
 *
 * `pursuit` is being chased. Break contact and it becomes `cooldown`: a search
 * area is drawn where they lost you and the cops sweep it. Be seen, or sit in
 * it, and the pursuit resumes; get out and stay out and you are `clear`.
 *
 * The one-number version - trail a cop past a distance for a fixed time - made
 * escaping close to binary. Two stages is what makes side streets and cover an
 * escape route rather than scenery.
 */
export type PursuitState = 'clear' | 'pursuit' | 'cooldown';

/** Where they think you went. */
export interface SearchArea {
  x: number;
  z: number;
  radius: number;
}

/** What the pursuit reacts to. */
export interface Chased {
  x: number;
  z: number;
  y: number;
  speed: number;
  /**
   * Which way they are pointing. Needed since #59: a roadblock goes where you
   * are *going*, and a position on its own does not say that.
   */
  heading: number;
  /**
   * The road under the car, or null over open ground (#220).
   *
   * Optional because the probes and the tests hand this interface a bare
   * position, and a pursuit has to work against one of those. Absent reads as
   * "on the road", which is the conservative answer: the police stay on the
   * network unless something tells them the car has genuinely left it.
   */
  onRoad?: unknown | null;
}

/**
 * Whether a car on this road is in a tunnel (#257): on the freeway, and under
 * the ground by more than a car's height.
 *
 * Only the freeway, and that is not a shortcut. A surface road's height is
 * interpolated between its two ends while the ground is sampled at every
 * point, so over a long road across rolling ground the terrain rises metres
 * above the carriageway between its nodes - and the first version of this,
 * asking the height alone, hid a car on an ordinary street from a unit right
 * behind it. The freeway is the only road that goes under anything.
 */
export function underground(
  city: City,
  at: { x: number; y: number; z: number },
  road: CityRoad | null | undefined,
): boolean {
  if (road?.class !== 'interstate') return false;
  return at.y < groundAt(city.terrain, at.x, at.z) - TUNNEL_COVER;
}

/** One parked cruiser in a roadblock, for the renderer to put a car on. */
export interface BlockCar {
  x: number;
  z: number;
  y: number;
  heading: number;
  kind: CopKind;
}

/**
 * Cruisers across the road, ahead of you (#59).
 *
 * Held as a line rather than as a set of cars, and that is not a shortcut: a
 * wall built out of circles has holes between the circles, and a barrier you
 * can slip through by accident is worse than no barrier. The cars are drawn
 * along the line; the line is what you hit.
 */
/**
 * A spike strip across part of the road (#60).
 *
 * Held the same way a roadblock is - a line across the carriageway - but the
 * span is what varies rather than the hole in it. A strip covers most of the
 * road and leaves a sliver at one edge, which makes it a line to find rather
 * than a side to pick.
 */
export interface SpikeStrip {
  road: CityRoad;
  x: number;
  z: number;
  y: number;
  /** Unit vector across the road: the strip runs along this. */
  ax: number;
  az: number;
  /** The span it covers, as offsets across the road from the centreline. */
  from: number;
  to: number;
}

export interface Roadblock {
  road: CityRoad;
  /** The middle of the barrier. */
  x: number;
  z: number;
  y: number;
  /** Unit vector across the road: the barrier runs along this. */
  ax: number;
  az: number;
  /** Half the barrier's length. */
  half: number;
  /** Where the gap is along the barrier, or null for a solid wall. */
  gap: number | null;
  cars: BlockCar[];
}

/**
 * The police pursuit, in world space (#87).
 *
 * The track version tracks a cop as a single number - how far it trails the
 * player - because a projected renderer cannot draw anything behind you, so a
 * cop only ever needed a distance and a lane. Here a cop is a car in the city
 * with a place of its own, which means it can be beside you, cutting a corner,
 * or coming the other way up a street you were about to turn into.
 *
 * Cops navigate the graph rather than steering straight at the player: at each
 * junction they take whichever road most reduces the distance. That is greedy
 * and will sometimes send one the wrong way round a block, which is the right
 * failure - a pursuit that never makes a mistake is a pursuit you cannot lose,
 * and the ones that get it right feel like they read the street.
 */
export class CityPolice {
  readonly cops: Cop[] = [];
  /** Cruisers parked across the road ahead of you (#59). */
  readonly roadblocks: Roadblock[] = [];
  /** Strips laid across most of the road ahead of you (#60). */
  readonly spikes: SpikeStrip[] = [];
  /** 0..1. Rises while a cop is close, and drives the heat *level*. */
  heat = 0;
  /**
   * How far heat climbs just for being chased. 1 in free roam. A ladder race
   * holds it at the level its rival called (`CityWorld.raceHeat`): left to
   * climb, a two-minute race ended at level six whoever it was against.
   */
  heatCeiling = 1;
  /** The fastest a unit goes once it is on your tail, in world units a second (`RACE_CHASE_PACE`). */
  paceLimit = Infinity;
  busted = false;
  /** What a chase unit is heading for this step, before its kind's pace (#14). */
  private chaseSpeed = 0;
  /** True on the step the last cop is shaken off. */
  justEscaped = false;

  /** Which of the three stages the pursuit is in. */
  state: PursuitState = 'clear';
  /** During a cooldown, where they are looking. Null otherwise. */
  search: SearchArea | null = null;
  /** Seconds of searching left, once you are out of the area. */
  searchLeft = 0;
  /** What set this pursuit off, for the radio to call in (#177). */
  startedBy: Provocation | null = null;

  /** The way to a car that has stopped (`wayTo`), and where that was worked out for. */
  private field: RoadField | null = null;
  private fieldOn: CityRoad | null = null;
  private fieldAt = { x: 0, z: 0 };

  private sinceSpawn = 0;
  private sinceBlock = 0;
  /**
   * The race the pursuit is running through, if it is a rival's (#340): where
   * its route goes ahead of the car. Set by the world, which knows whether
   * one is on; `CityRace.roadAhead` has the arguments.
   */
  course: ((minLead: number, maxLead: number, lead: number, beforeGate: number) => {
    x: number;
    z: number;
    dx: number;
    dz: number;
  } | null) | null = null;
  private sinceEnforcer = 0;
  private sinceSpike = 0;
  private cooldown = 0;
  private pinned = 0;
  private unseen = 0;
  private seenNow = false;
  /** Where they last had eyes on you: the centre of any search that follows. */
  private readonly lastSeen = { x: 0, z: 0 };

  constructor(
    private readonly city: City,
    private readonly grid: CityGrid,
    private readonly rng: Rng,
  ) {}

  /**
   * Which of the six levels the pursuit is at, 1 to 6.
   *
   * Derived from continuous heat rather than stored, so there is one number to
   * get wrong instead of two that can disagree. Heat rises while they have you
   * and falls while they do not, which means escalation happens *within* a
   * pursuit - the longer they hold you the heavier what turns up.
   */
  get level(): number {
    return Math.min(HEAT_LEVEL_COUNT, 1 + Math.floor(this.heat * HEAT_LEVEL_COUNT));
  }

  /**
   * Whether they can see you, for the HUD (#342): `seen` while a unit chasing
   * you has line of sight, `hidden` once none has but the search has not begun
   * yet, `searching` through the cooldown, and null outside a pursuit.
   *
   * `hidden` is the state the minimap used to have no way of showing. It lasts
   * `LOSE_CONTACT_TIME` and it is exactly when a player is deciding whether to
   * commit to the side street, so it is read here rather than worked out again
   * in the renderer (ADR-0003).
   */
  get sight(): 'seen' | 'hidden' | 'searching' | null {
    if (this.busted) return null;
    if (this.state === 'cooldown') return 'searching';
    if (this.state !== 'pursuit') return null;
    return this.seenNow ? 'seen' : 'hidden';
  }

  /** Seconds until the search begins if they go on not seeing you: the whole of `LOSE_CONTACT_TIME` while they can. */
  get searchIn(): number {
    return Math.max(0, LOSE_CONTACT_TIME - this.unseen);
  }

  /** The units, speed and cop count this level brings. */
  private get force() {
    return HEAT_LEVELS[this.level - 1];
  }

  update(dt: number, player: Chased, maxSpeed: number): void {
    this.justEscaped = false;
    if (this.busted) return;

    const speed = maxSpeed * this.force.speed;
    this.chaseSpeed = speed;
    this.field = this.wayTo(player, maxSpeed);
    for (const cop of this.cops) {
      // A patrol is not chasing anybody (#177): it cruises the network at the
      // road's own pace and picks junctions the way traffic does, which is
      // what makes it read as a car going about its business rather than as a
      // pursuit that has not started yet.
      if (cop.role === 'patrol') {
        cop.speed = cop.road.speed * PATROL_PACE;
        advanceAlong(this.city, cop, dt, (c, node) => this.wander(c, node), TRAFFIC_LANE);
        continue;
      }
      // Picking up speed the way the player's car does, not snapping to it
      // (#14). With the player's pull made gradual, a unit that snapped to
      // pace would leave every corner at full speed while the car it is after
      // was still winding up, and "you can outrun them" would stop being true
      // everywhere except flat out on a straight. Same curve, a lower top.
      const own = speed * COP_UNITS[cop.kind].pace;
      // In a race they catch up like any unit and then sit behind you.
      const held = cop.role === 'chase' && this.gapTo(cop, player) < RACE_CHASE_RANGE;
      const target = held ? Math.min(own, this.paceLimit) : own;
      if (cop.speed < target) {
        const reach = Math.max(0.05, 1 - (cop.speed / maxSpeed) ** 2);
        cop.speed = Math.min(target, cop.speed + (REFERENCE_TOP_SPEED / ACCEL_TIME) * reach * dt);
      } else {
        cop.speed = Math.max(target, cop.speed - BRAKE_RATE * dt);
      }
      // Having caught a car that has stopped, stop (#178).
      //
      // Without this a bust is unreachable for a reason that has nothing to do
      // with the bust timer: they *arrive* - measured, they get to within
      // 0.0 m of a stationary car - and then drive straight through and away,
      // because a unit on the graph has a target speed and no notion of having
      // got there. The timer needs a unit within `CITY_BUST_DISTANCE` for
      // `BUST_TIME` unbroken, and it was being reset several times a second by
      // cars sailing past their own suspect.
      //
      // Only against a car that is already slow, so nothing about a pursuit at
      // speed changes: at 200 km/h they still come past you.
      if (
        Math.abs(player.speed) < maxSpeed * BUST_SPEED_FRAC &&
        this.gapTo(cop, player) < CITY_BUST_DISTANCE
      ) {
        cop.speed = Math.min(cop.speed, Math.abs(player.speed));
      }
      // An Enforcer aims at the line you are on rather than sitting in the
      // lane beside it. Everything else keeps right, so oncoming traffic and
      // oncoming police pass on the correct side.
      // Past you, and not an Enforcer, whose whole job is to come at you head
      // on (#422). Only while it can see you: in a search it is going where it
      // was sent, not after a car.
      // Neither, once the car has all but stopped: then they come to it.
      const field = this.wayFor(cop);
      if (field && cop.offRoad === 0) this.closeIn(cop, field);
      else if (cop.role === 'chase' && this.state === 'pursuit' && cop.offRoad === 0) this.holdAhead(cop, player);
      // Off the road after you, if that is where you went (#220).
      if (this.cutsCorner(cop, player, dt)) continue;

      const lane = cop.role === 'enforcer' ? this.aimingLane(cop, player, dt) : TRAFFIC_LANE;
      advanceAlong(this.city, cop, dt, (c, node) => this.toward(c, node, player), lane);
    }

    // Anything that has fallen a long way behind has lost you. A patrol is
    // kept on the shorter leash traffic is: it was never following you, so the
    // distance that matters is how far away it can be before nobody would
    // notice it go.
    for (let i = this.cops.length - 1; i >= 0; i--) {
      const cop = this.cops[i];
      // A searcher is not chasing you, so "how far it has fallen behind" is the
      // wrong question for it: it is out sweeping an area that can be wider
      // than `CITY_COP_LOSE`, and culling it on distance from the car deleted
      // every unit sent to look before it arrived (#178).
      //
      // Nor is a unit going round by the road to a car that has stopped: the
      // way there can lead further off first, and deleting it there sent the
      // next one from the same street to be deleted in the same place.
      if (cop.role !== 'patrol' && this.wayFor(cop) && this.stoodAt(player)) continue;
      const searching = this.state === 'cooldown' && this.search;
      const reach = cop.role === 'patrol'
        ? PATROL_RADIUS * 1.35
        : searching
          ? Math.max(CITY_COP_LOSE, this.search!.radius * 1.6)
          : CITY_COP_LOSE;
      if (this.gapTo(cop, player) > reach) this.cops.splice(i, 1);
    }
    this.muster(player);

    this.judge(dt, player, maxSpeed);
    this.recruit(dt, player);
    this.sweep(dt, player);
    this.summon(dt, player);
    this.blockade(dt, player);
    this.lay(dt, player);
  }

  /**
   * Put cruisers across the road in front of them (#59).
   *
   * Only while a pursuit is actually running: a roadblock during a cooldown
   * would be the police blocking a road they have lost you on, and it would
   * give away that they still know where you are.
   */
  private blockade(dt: number, player: Chased): void {
    // Forget the ones the chase has left behind, so they are not still sitting
    // there when the pursuit comes back round the block ten minutes later.
    for (let i = this.roadblocks.length - 1; i >= 0; i--) {
      const block = this.roadblocks[i];
      if (Math.hypot(block.x - player.x, block.z - player.z) > ROADBLOCK_FORGET) {
        this.roadblocks.splice(i, 1);
      }
    }
    if (this.state !== 'pursuit') {
      this.roadblocks.length = 0;
      return;
    }

    this.sinceBlock += dt;
    if (this.level < ROADBLOCK_MIN_LEVEL) return;
    // On a rival's race route, from a higher heat (#340).
    const racing = this.course !== null && this.course(0, 0, 0, 0) !== null;
    if (racing && this.level < RACE_ROADBLOCK_MIN_LEVEL) return;
    if (this.roadblocks.length >= ROADBLOCK_MAX) return;
    if (this.sinceBlock < ROADBLOCK_INTERVAL) return;

    const block = this.setUp(player);
    if (!block) return;
    this.roadblocks.push(block);
    this.sinceBlock = 0;
  }

  /**
   * Lay spike strips ahead of them (#60).
   *
   * Same shape as the roadblock rules and for the same reasons: only while a
   * pursuit is actually running, on their own clock, and forgotten once the
   * chase has left them behind.
   */
  private lay(dt: number, player: Chased): void {
    for (let i = this.spikes.length - 1; i >= 0; i--) {
      const strip = this.spikes[i];
      if (Math.hypot(strip.x - player.x, strip.z - player.z) > ROADBLOCK_FORGET) {
        this.spikes.splice(i, 1);
      }
    }
    if (this.state !== 'pursuit') {
      this.spikes.length = 0;
      return;
    }

    this.sinceSpike += dt;
    if (this.level < SPIKE_MIN_LEVEL) return;
    if (this.spikes.length >= SPIKE_MAX) return;
    if (this.sinceSpike < SPIKE_INTERVAL) return;

    const spot = this.aheadOfThem(player, SPIKE_LEAD_TIME, SPIKE_MIN_LEAD, SPIKE_MAX_LEAD, 0);
    if (!spot) return;
    for (const other of this.spikes) {
      if (Math.hypot(other.x - spot.x, other.z - spot.z) < SPIKE_SPACING) return;
    }

    // The hotter it is, the less road is left clean. The strip is laid from
    // one kerb, so what is left is a sliver at the other one.
    const cover = Math.min(
      0.94,
      SPIKE_COVER + SPIKE_COVER_PER_LEVEL * (this.level - SPIKE_MIN_LEVEL),
    );
    const half = spot.road.width / 2;
    const side = this.rng.chance(0.5) ? 1 : -1;
    const from = -half * side;
    const to = from + half * 2 * cover * side;

    this.spikes.push({
      road: spot.road,
      x: spot.x,
      z: spot.z,
      y: spot.y,
      ax: spot.ax,
      az: spot.az,
      from: Math.min(from, to),
      to: Math.max(from, to),
    });
    this.sinceSpike = 0;
  }

  /** Take a strip out of play once it has been run over. */
  shred(strip: SpikeStrip): void {
    const i = this.spikes.indexOf(strip);
    if (i >= 0) this.spikes.splice(i, 1);
  }

  /** Take a roadblock out of play once somebody has been through it. */
  breach(block: Roadblock): void {
    const i = this.roadblocks.indexOf(block);
    if (i >= 0) this.roadblocks.splice(i, 1);
  }

  /**
   * A spot on a road far enough ahead to be seen, and running the way you are.
   *
   * Shared by roadblocks (#59) and spike strips (#60), because "put something
   * in front of them" is one question and two answers to it would drift apart.
   *
   * The lead is measured in *seconds at the speed you are doing* rather than
   * in metres. A fixed distance is a warning at 80 km/h and a wall out of the
   * fog at 300.
   */
  private aheadOfThem(
    player: Chased,
    leadTime: number,
    minLead: number,
    maxLead: number,
    minWidth: number,
  ): { road: CityRoad; x: number; z: number; y: number; ax: number; az: number } | null {
    const lead = Math.min(maxLead, Math.max(minLead, Math.abs(player.speed) * leadTime));
    const aimX = player.x + Math.sin(player.heading) * lead;
    const aimZ = player.z + Math.cos(player.heading) * lead;

    let best: CityRoad | null = null;
    let bestGap = Infinity;
    for (const road of this.grid.roadsNear(aimX, aimZ)) {
      if (road.width < minWidth || road.bridge) continue;
      // At your level: anything on the deck overhead is not in your way.
      if (Math.abs(this.city.nodes[road.a].y - player.y) > SURFACE_REACH) continue;

      const a = this.city.nodes[road.a].pos;
      const b = this.city.nodes[road.b].pos;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const length = Math.max(1, Math.hypot(dx, dz));
      // Running the way you are going, either direction: a road you are about
      // to cross is not a road you are about to drive down.
      const along = Math.abs(
        (dx / length) * Math.sin(player.heading) + (dz / length) * Math.cos(player.heading),
      );
      if (along < ROADBLOCK_ALIGN) continue;

      const gap = Math.hypot((a.x + b.x) / 2 - aimX, (a.z + b.z) / 2 - aimZ);
      if (gap < bestGap) {
        bestGap = gap;
        best = road;
      }
    }
    if (!best) return null;

    const a = this.city.nodes[best.a].pos;
    const b = this.city.nodes[best.b].pos;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const length = Math.max(1, Math.hypot(dx, dz));
    const t = Math.max(0, Math.min(1, ((aimX - a.x) * dx + (aimZ - a.z) * dz) / (length * length)));
    const x = a.x + dx * t;
    const z = a.z + dz * t;

    // In front, and far enough in front to be a warning rather than a surprise.
    const ahead = (x - player.x) * Math.sin(player.heading) + (z - player.z) * Math.cos(player.heading);
    if (ahead < minLead) return null;

    return { road: best, x, z, y: this.city.nodes[best.a].y, ax: -dz / length, az: dx / length };
  }

  /**
   * The road under a spot on the race route (#340), lined up across it. The
   * route is a polyline through the graph, so the road is the nearest one at
   * the car's level running the route's way there; the same width rule as any
   * roadblock, so a narrow stretch of course gets none.
   */
  private onRoute(at: { x: number; z: number; dx: number; dz: number }): { road: CityRoad; x: number; z: number; y: number; ax: number; az: number } | null {
    let best: CityRoad | null = null;
    let bestGap = Infinity;
    const ground = groundAt(this.city.terrain, at.x, at.z);
    for (const road of this.grid.roadsNear(at.x, at.z)) {
      if (road.width < ROADBLOCK_MIN_WIDTH || road.bridge) continue;
      // On the ground there, not the deck over it: the route is a surface route.
      if (Math.abs(this.city.nodes[road.a].y - ground) > SURFACE_REACH) continue;
      const a = this.city.nodes[road.a].pos;
      const b = this.city.nodes[road.b].pos;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const length = Math.max(1, Math.hypot(dx, dz));
      if (Math.abs((dx / length) * at.dx + (dz / length) * at.dz) < ROADBLOCK_ALIGN) continue;
      const t = Math.max(0, Math.min(1, ((at.x - a.x) * dx + (at.z - a.z) * dz) / (length * length)));
      const gap = Math.hypot(a.x + dx * t - at.x, a.z + dz * t - at.z);
      if (gap < bestGap && gap < road.width) {
        bestGap = gap;
        best = road;
      }
    }
    if (!best) return null;
    const a = this.city.nodes[best.a];
    const b = this.city.nodes[best.b];
    const dx = b.pos.x - a.pos.x;
    const dz = b.pos.z - a.pos.z;
    const length = Math.max(1, Math.hypot(dx, dz));
    const t = Math.max(0, Math.min(1, ((at.x - a.pos.x) * dx + (at.z - a.pos.z) * dz) / (length * length)));
    return {
      road: best,
      x: a.pos.x + dx * t,
      z: a.pos.z + dz * t,
      y: a.y + (b.y - a.y) * t,
      ax: -dz / length,
      az: dx / length,
    };
  }

  /** Build a barrier on a road wide enough for the gap to be a real choice. */
  private setUp(player: Chased): Roadblock | null {
    const lead = Math.abs(player.speed) * ROADBLOCK_LEAD_TIME;
    const onCourse = this.course?.(ROADBLOCK_MIN_LEAD, ROADBLOCK_MAX_LEAD, lead, RACE_ROADBLOCK_BEFORE_GATE) ?? null;
    const spot = onCourse
      ? this.onRoute(onCourse)
      : this.aheadOfThem(player, ROADBLOCK_LEAD_TIME, ROADBLOCK_MIN_LEAD, ROADBLOCK_MAX_LEAD, ROADBLOCK_MIN_WIDTH);
    if (!spot) return null;

    for (const other of this.roadblocks) {
      if (Math.hypot(other.x - spot.x, other.z - spot.z) < ROADBLOCK_SPACING) return null;
    }

    // Higher heat means fewer ways through.
    const chance = ROADBLOCK_GAP_CHANCE - ROADBLOCK_GAP_FALLOFF * (this.level - ROADBLOCK_MIN_LEVEL);
    const half = spot.road.width / 2;
    const room = half - ROADBLOCK_GAP;
    // Always a way through on a race route (#340).
    const gap = room > 0 && (onCourse || this.rng.chance(chance)) ? this.rng.range(-room, room) : null;

    const block: Roadblock = {
      road: spot.road,
      x: spot.x,
      z: spot.z,
      y: spot.y,
      ax: spot.ax,
      az: spot.az,
      half,
      gap,
      cars: [],
    };
    this.park(block);
    return block;
  }

  /** Fill the barrier with cruisers, leaving whatever gap it has. */
  private park(block: Roadblock): void {
    const slots = Math.max(2, Math.round((block.half * 2) / ROADBLOCK_CAR_SLOT));
    const slot = (block.half * 2) / slots;
    // Parked across the road, so the wall reads as a wall from a long way off.
    const heading = Math.atan2(block.ax, block.az);

    for (let i = 0; i < slots; i++) {
      const offset = -block.half + slot * (i + 0.5);
      if (block.gap !== null && Math.abs(offset - block.gap) < ROADBLOCK_GAP) continue;
      block.cars.push({
        x: block.x + block.ax * offset,
        z: block.z + block.az * offset,
        y: block.y,
        heading,
        kind: this.rng.pick(this.force.units),
      });
    }
  }

  /** Heat, the bust timer, and the three-stage escape. */
  private judge(dt: number, player: Chased, maxSpeed: number): void {
    // Patrols are not part of this. A car cruising past you at heat zero must
    // not tick the bust timer, and it is not "close" for the purposes of heat.
    const nearest = this.cops.reduce(
      (best, cop) => (cop.role === 'patrol' ? best : Math.min(best, this.gapTo(cop, player))),
      Infinity,
    );
    const seen = this.seenBy(player);
    this.seenNow = seen;

    // Only a pursuit that has *ended* is clear. Cops dropping out of range is
    // them losing you, not you being free: it has to lead into the search like
    // any other broken contact, or outrunning them skips the whole mechanic
    // and cooldown never happens to anyone who is actually fast.
    if (this.state === 'clear' && this.pursuers === 0) {
      this.heat = Math.max(0, this.heat - CITY_HEAT_DECAY * dt);
      this.search = null;
      this.unseen = 0;
      return;
    }

    // Pinned: a unit on you while you are going nowhere (#178). Close is not
    // enough on its own - a cop holds a bumper to eleven metres of a car doing
    // 200 km/h about as often as it holds anything, which measured as no busts
    // at all - so the clock runs on how stopped you are. Flat out beside a
    // cruiser is not a bust; stopped against a roadblock with one behind you
    // is, in `BUST_TIME`.
    const stopped = 1 - Math.min(1, Math.abs(player.speed) / (maxSpeed * BUST_SPEED_FRAC));
    if (nearest < CITY_BUST_DISTANCE && stopped > 0) {
      this.pinned += dt * stopped;
      if (this.pinned >= BUST_TIME) {
        this.busted = true;
        this.cooldown = COP_BUST_COOLDOWN;
      }
    } else {
      this.pinned = 0;
    }

    if (this.state === 'clear') return; // free roam: patrols drive, nothing else happens
    if (this.state === 'cooldown') this.searching(dt, player, seen);
    else this.chasing(dt, nearest, seen);
    this.joinIn(player);
  }

  /** Being chased: heat climbs, and losing them for long enough starts a search. */
  private chasing(dt: number, nearest: number, seen: boolean): void {
    this.state = 'pursuit';

    // Heat climbs while the pursuit is *running*, not only while a car is on
    // your bumper. Cops chasing from a hundred metres back have not lost you,
    // and an earlier version that only counted close contact left heat
    // oscillating around zero through a pursuit that never ended.
    const close = nearest < CITY_PURSUIT_RANGE;
    // Up to whatever the event running allows, and never down to it: heat
    // brought in or provoked above the ceiling stays (`heatCeiling`).
    if (this.heat < this.heatCeiling) {
      this.heat = Math.min(this.heatCeiling, this.heat + CITY_HEAT_RISE * dt * (close ? 1 : 0.5));
    }

    this.unseen = seen ? 0 : this.unseen + dt;
    if (this.unseen < LOSE_CONTACT_TIME) return;

    // Contact broken. They fall back on searching where they last had you.
    this.state = 'cooldown';
    this.searchLeft = SEARCH_TIME + SEARCH_TIME_PER_LEVEL * (this.level - 1);
    this.search = {
      x: this.lastSeen.x,
      z: this.lastSeen.z,
      radius: SEARCH_RADIUS + SEARCH_RADIUS_PER_LEVEL * (this.level - 1),
    };
  }

  /**
   * Being searched for.
   *
   * The clock only runs while you are outside the area, which is the whole
   * mechanic: sitting still in the middle of where they are looking is not
   * hiding. Heat carries over and decays slowly, so a hot pursuit takes longer
   * to shed than a cold one.
   */
  private searching(dt: number, player: Chased, seen: boolean): void {
    this.heat = Math.max(0, this.heat - CITY_HEAT_DECAY * dt * 0.5);

    if (seen) {
      this.state = 'pursuit';
      this.search = null;
      this.unseen = 0;
      // Found, so there is nowhere else to look. Left set, the next search sent
      // them to the last one's spots instead of to where they had just had you.
      for (const cop of this.cops) cop.look = undefined;
      return;
    }

    const area = this.search;
    if (!area) {
      this.state = 'pursuit';
      return;
    }

    // The clock runs wherever you are, and slowly while you are inside the net
    // (#178). It used to stop dead in there, on the grounds that sitting still
    // in the middle of where they are looking is not hiding - which was true
    // only while something was coming to look. Nothing was, and a car parked
    // inside the area stayed wanted for ever.
    const inside = Math.hypot(player.x - area.x, player.z - area.z) < area.radius;
    this.searchLeft -= dt * (inside ? SEARCH_INSIDE_RATE : 1);
    if (this.searchLeft > 0) return;

    this.standDown();
    this.justEscaped = true;
    this.state = 'clear';
    this.startedBy = null;
    this.search = null;
    this.cooldown = COP_RESPAWN;
  }

  /**
   * Can any cop actually see you?
   *
   * Distance is not enough: a cop one street over with a block between you has
   * not got you, and pretending otherwise makes cover meaningless. The check
   * is a walk along the line between the two, looking for a building in the
   * way - which is why buildings are city data rather than renderer state.
   */
  private seenBy(player: Chased): boolean {
    for (const cop of this.cops) {
      // Patrols do not hold a pursuit open (#177). One that can see you joins
      // it instead, which spends the chase budget rather than quietly adding a
      // pair of eyes to it - and eyes that cost nothing would make the escape
      // harder every time the city happened to put a car on the next street.
      if (cop.role === 'patrol') continue;
      if (this.gapTo(cop, player) > SEEN_RANGE) continue;
      if (this.blocked(cop, player)) continue;
      this.lastSeen.x = player.x;
      this.lastSeen.z = player.z;
      return true;
    }
    return false;
  }

  /**
   * Is there anything between them? A building, or the ground (#257).
   *
   * A tunnel is the cover #183 said the game needed a new thing to mean: a
   * unit on the street cannot see a car under it, and one in the tunnel
   * cannot see out. Both underground, nothing is in the way but the range -
   * a tunnel is a tube, and whoever followed you into it has you. That also
   * covers the freeway where the hills rise through its deck (ADR-0007 rule
   * 11), which is a tunnel nobody had to write.
   */
  private blocked(cop: Cop, player: Chased): boolean {
    const below = underground(this.city, player, player.onRoad as CityRoad | null | undefined);
    // A unit that has stepped off its road (#220) is put on the ground, so its
    // own height already says it is not in a tunnel.
    if (below !== underground(this.city, cop, cop.road)) return true;
    if (below) return false;
    return lineBlocked(this.grid, cop, player);
  }

  /** Bring more cops in, up to the count heat allows. */
  /** How many are here to follow you, rather than to meet you (#61). */
  private chasers(): number {
    return this.cops.reduce((n, cop) => n + (cop.role === 'chase' ? 1 : 0), 0);
  }

  private enforcers(): number {
    return this.cops.reduce((n, cop) => n + (cop.role === 'enforcer' ? 1 : 0), 0);
  }

  /** How many units are actually after you, patrols excluded (#177). */
  get pursuers(): number {
    return this.cops.reduce((n, cop) => n + (cop.role === 'patrol' ? 0 : 1), 0);
  }

  private patrols(): number {
    return this.cops.reduce((n, cop) => n + (cop.role === 'patrol' ? 1 : 0), 0);
  }

  /**
   * Keep a few patrol cars around the player (#177).
   *
   * The same trade traffic makes: a police force spread over two thousand
   * roads would be simulating a city nobody is looking at, and what the
   * trigger needs is only that there is sometimes a unit near enough to see
   * what you did.
   */
  /**
   * Follow the car over open ground, or come back to the road (#220).
   *
   * Police live on the graph and the player deliberately does not, so a pursuit
   * used to end at a kerb: cut across a plaza, a car park or the parkland #185
   * laid down and the cars behind you had to go round. That reads as a
   * limitation rather than as a decision, which is what a playtest said about
   * it.
   *
   * This is a step off the road and back on, not a second way of navigating.
   * A unit leaves the road only when the car it is chasing is itself off-road
   * and close, drives straight at it while it is out there, and is pulled back
   * to the network at `COP_LEASH`. Nothing about junction-picking changes; the
   * moment it is on tarmac again it is a graph car with the road under it.
   *
   * Open ground costs it more than it costs you - `COP_OFF_ROAD` against the
   * quarter of top speed you are held to - and that is the whole design.
   * Cutting across a car park still gains you something. It stops gaining you
   * *everything*, which is what a pursuit that cannot leave the road was
   * handing over.
   *
   * Returns true when it has moved the car itself, so the caller leaves it
   * alone this step.
   */
  private cutsCorner(cop: Cop, player: Chased, dt: number): boolean {
    // Is there road under this point, at this point's own height? Height-blind
    // against a hardcoded sea level (#251, ADR-0007) found "a road" near enough
    // any hillside cop passed over on the way, rejoining it into ordinary
    // on-road navigation one frame after every single excursion began - which
    // gets nowhere near the player before the graph, with no closer junction to
    // offer, carries the unit away again. Height is a real property of the
    // network (#85): the same question asked with the cop's own elevation
    // rather than zero is the one that means "back on the road it is actually
    // near".
    const onRoad = (x: number, z: number, y: number) =>
      surfaceAt(this.city, this.grid, x, z, y).road !== null;

    // Already out there: keep going, or come back.
    if (cop.offRoad > 0) {
      const dx = player.x - cop.x;
      const dz = player.z - cop.z;
      const gap = Math.max(1, Math.hypot(dx, dz));
      // Paved ground (#410) is driven at pavement pace, the same as the player.
      const step = cop.speed * (onApron(this.city, cop.x, cop.z) ? APRON_SPEED_FRAC : COP_OFF_ROAD) * dt;
      cop.x += (dx / gap) * step;
      cop.z += (dz / gap) * step;
      // Riding the ground it is actually crossing (#255's own rule for the
      // player), not pinned to sea level regardless of what is underneath.
      cop.y = groundAt(this.city.terrain, cop.x, cop.z);
      cop.heading = Math.atan2(dx, dz);
      cop.offRoad += step;

      // Back on the network the moment there is road underneath, or when the
      // leash runs out - whichever comes first. Either way it rejoins at the
      // nearest road rather than teleporting: `nearestRoad` is the same
      // question the player's own stuck reset asks (#179).
      //
      // Road underneath only counts once the unit has crossed its own road's
      // width (#389). Its first steps are still on the carriageway it left, so
      // without that it rejoined the step after leaving, left again, and rocked
      // between the two for ever - eight units parked 40 m from a car stopped
      // beside a boulevard, the bust never in reach, and 100% of stopped heat-6
      // pursuits ending in nothing.
      //
      // None of it applies to a unit walking up to a car that has stopped: it
      // goes all the way, across any road in between.
      const left = cop.offRoad > cop.road.width;
      if (!this.stoodAt(player) && ((left && onRoad(cop.x, cop.z, cop.y)) || cop.offRoad > COP_LEASH)) {
        cop.offRoad = 0;
        this.rejoin(cop);
      }
      return true;
    }

    // Worth leaving the road for? Only if the car is off it, only if it is
    // close enough that this is following rather than wandering, and only for
    // a unit that is actually chasing.
    //
    // "Off it" is the sim's own answer - the same `onRoad` that caps the
    // player's speed over open ground - rather than a second surface test
    // here. Asking the grid directly made a car five metres from the centre of
    // a ten-metre street count as off-road, so clipping a kerb sent the whole
    // pursuit across the pavement after it.
    if (cop.role === 'patrol') return false;
    //
    // The leash is for a car on the move. One that has stopped further out
    // than that, on a beach or in the middle of the airfield, is walked to
    // from the nearest point on the network: in sight and out of reach, it
    // was wanted for ever, and there is a lot of ground like that.
    if (this.gapTo(cop, player) > COP_LEASH && !(this.stoodAt(player) && this.arrived(cop))) return false;
    if (player.onRoad !== null || player.onRoad === undefined) return false;
    cop.offRoad = 1;
    return false;
  }

  /**
   * Put a unit back on the road nearest to where it has ended up (#220).
   *
   * A car that has been driving over open ground has a position and no place
   * on the graph, and the graph is the truth for everything else it does. This
   * is the same question `CityWorld.recover` answers for the player.
   */
  private rejoin(cop: Cop): void {
    const best = nearestRoad(this.city, cop);
    cop.road = best;
    // Where along it the car actually is, so it rejoins beside itself rather
    // than at one end of the street it happens to be standing on.
    const a = this.city.nodes[best.a].pos;
    const b = this.city.nodes[best.b].pos;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const span = Math.max(1, dx * dx + dz * dz);
    const along = Math.max(0, Math.min(1, ((cop.x - a.x) * dx + (cop.z - a.z) * dz) / span));
    // `t` is measured the way the car is going, not from `road.a`. Taken from
    // `a` regardless, a unit heading towards `a` rejoined at the mirror of
    // where it stood: one that had cut ten metres toward a car stopped off the
    // end of a dirt road was put back forty metres further away, set off
    // toward it again, and did that for ever, so a stopped car was neither
    // busted nor escaped.
    cop.t = cop.forward ? along : 1 - along;
    placeOnRoad(this.city, cop, TRAFFIC_LANE);
  }

  private muster(player: Chased): void {
    let attempts = 0;
    while (this.patrols() < PATROL_IN_CITY && attempts < 12) {
      attempts++;
      const cop = this.spawnPatrol(player);
      if (cop) this.cops.push(cop);
    }
  }

  /** A patrol out on the network, pointed wherever the road it landed on goes. */
  private spawnPatrol(player: Chased): Cop | null {
    const angle = this.rng.range(0, Math.PI * 2);
    const distance = this.rng.range(PATROL_SPAWN_MIN, PATROL_RADIUS);
    const x = player.x + Math.sin(angle) * distance;
    const z = player.z + Math.cos(angle) * distance;

    const nearby = this.grid.roadsNear(x, z).filter((road) => road.length > road.width * 2);
    if (nearby.length === 0) return null;

    const road = nearby[this.rng.int(nearby.length)];
    const a = this.city.nodes[road.a].pos;
    const b = this.city.nodes[road.b].pos;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const lengthSquared = Math.max(1, dx * dx + dz * dz);
    const nearest = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / lengthSquared));
    const forward = this.rng.chance(0.5);

    const cop: Cop = {
      road,
      t: forward ? nearest : 1 - nearest,
      forward,
      speed: road.speed * PATROL_PACE,
      x: 0,
      z: 0,
      y: 0,
      heading: 0,
      damage: 0,
      // Always a marked car. An unmarked unit sitting in traffic that turns
      // out to be police is a trap rather than a warning, and the point of a
      // patrol is that you can see it coming and lift off.
      kind: 'cruiser',
      role: 'patrol',
      offRoad: 0,
    };
    placeOnRoad(this.city, cop, TRAFFIC_LANE);
    if (this.gapTo(cop, player) < PATROL_SPAWN_MIN * 0.5) return null;
    return cop;
  }

  /**
   * Which way a patrol goes at a junction: mostly straight on.
   *
   * The same rule traffic uses, and for the same reason - a car that picks at
   * random turns constantly and reads as lost, which is the one thing a police
   * patrol must not look like.
   */
  private wander(car: GraphCar, node: number): CityRoad | null {
    const heading = directionOf(this.city, car);
    const options = exitsFrom(this.city, car, node);
    if (options.length === 0) return null;

    let best: CityRoad | null = null;
    let bestScore = -Infinity;
    for (const road of options) {
      const a = this.city.nodes[road.a].pos;
      const b = this.city.nodes[road.b].pos;
      const away = road.a === node ? { x: b.x - a.x, z: b.z - a.z } : { x: a.x - b.x, z: a.z - b.z };
      const length = Math.max(1, Math.hypot(away.x, away.z));
      const straightness = (away.x / length) * heading.x + (away.z / length) * heading.z;
      const score = straightness + this.rng.range(-0.35, 0.35);
      if (score > bestScore) {
        bestScore = score;
        best = road;
      }
    }
    return best;
  }

  /**
   * Somebody did something, in front of somebody (#177).
   *
   * The whole trigger. `reason` is what they saw; the answer is whether
   * anybody was there to see it. A patrol one street over with a block between
   * you has not seen anything, which is why this goes through the same line of
   * sight the pursuit does rather than through a plain distance - being
   * *witnessed* is the mechanic, and a provocation nobody saw is free.
   */
  witness(player: Chased, reason: Provocation, heat = 0): boolean {
    if (this.state !== 'clear') {
      // Already running. Doing it again in front of them makes it worse rather
      // than starting a second pursuit.
      if (heat > 0) this.provoke(heat);
      return true;
    }
    // They have just let you go. A pursuit that restarts the instant the
    // search is called off is a pursuit that never ended.
    if (this.cooldown > 0) return false;
    if (!this.watchedBy(player)) return false;

    this.open(player, reason);
    if (heat > 0) this.provoke(heat);
    return true;
  }

  /**
   * They have been hit, which needs no witness (#177).
   *
   * The one provocation that does not go through line of sight: the unit that
   * was struck is the unit that saw it, and a patrol you have just driven into
   * is not going back to patrolling.
   */
  rammed(player: Chased, heat = 0): void {
    if (this.state === 'clear' && this.cooldown <= 0) this.open(player, 'rammed');
    if (heat > 0) this.provoke(heat);
  }

  /**
   * A pursuit nobody had to witness: a ladder race (#349, ADR-0011). The race
   * is known about before it starts - the reference opens a chase two seconds
   * in - so it is called rather than seen, and built from whatever units are
   * on the street and whatever `recruit` sends after them.
   */
  call(player: Chased, reason: Provocation, heat = 0): void {
    if (this.state === 'clear') this.open(player, reason);
    if (heat > 0) this.provoke(heat);
  }

  /**
   * Would doing something now be seen? The clear-street half of `witness`,
   * asked ahead of time so a provocation that takes a while - speeding is held
   * for `SPEEDING_TIME` - can be timed only while somebody is watching it. A
   * clock that ran out of sight and checked line of sight only as it filled
   * started a pursuit off a glimpse at the right moment.
   *
   * Cheap on purpose: the cooldown and the state go first, and `watchedBy`
   * rejects on distance before it ever casts a line of sight.
   */
  watching(player: Chased): boolean {
    if (this.state !== 'clear' || this.cooldown > 0) return false;
    return this.watchedBy(player);
  }

  /** Is any unit at all, patrol included, looking at this? */
  private watchedBy(player: Chased): boolean {
    for (const cop of this.cops) {
      if (this.gapTo(cop, player) > SEEN_RANGE) continue;
      if (this.blocked(cop, player)) continue;
      return true;
    }
    return false;
  }

  /** Light it up: the units that saw it are the units that go. */
  private open(player: Chased, reason: Provocation): void {
    this.state = 'pursuit';
    this.startedBy = reason;
    this.seenNow = true;
    this.unseen = 0;
    this.lastSeen.x = player.x;
    this.lastSeen.z = player.z;
    // So the first car called in does not have to wait out the interval on top
    // of everything the player already did to earn it.
    this.sinceSpawn = COP_SPAWN_INTERVAL;
    this.joinIn(player);
  }

  /**
   * A patrol that can see a running pursuit joins it (#177).
   *
   * Better than calling one in from thin air two hundred metres back, and it
   * is the reason driving past a parked-up unit at speed is a bad idea: the
   * car that turns in behind you is a car that was already there. It spends
   * the same budget `recruit` does rather than adding to it.
   */
  private joinIn(player: Chased): void {
    if (this.state !== 'pursuit') return;
    // Only while the pursuit still has you. A patrol that could pick you up
    // after contact was broken would mean a city with police cars in it is a
    // city you can never break contact *in*: the search would never start, and
    // the escape from #63 would quietly stop existing.
    if (!this.seenNow) return;
    for (const cop of this.cops) {
      if (this.chasers() >= this.force.maxCops) return;
      if (cop.role !== 'patrol') continue;
      if (this.gapTo(cop, player) > SEEN_RANGE || this.blocked(cop, player)) continue;
      cop.role = 'chase';
    }
  }

  /** Send the pursuit home, and leave the patrols out there driving. */
  private standDown(): void {
    for (let i = this.cops.length - 1; i >= 0; i--) {
      if (this.cops[i].role !== 'patrol') this.cops.splice(i, 1);
    }
  }

  /**
   * Send something at you from in front (#61).
   *
   * On its own budget and its own clock, so an Enforcer arriving never thins
   * out the pursuit behind you. It needs eyes on you like any other call-in:
   * the police cannot put a unit in front of a car they have lost.
   */
  private summon(dt: number, player: Chased): void {
    this.sinceEnforcer += dt;
    if (this.state !== 'pursuit') return;
    if (this.level < ENFORCER_MIN_LEVEL) return;
    if (!this.seenNow) return;
    if (this.enforcers() >= this.force.enforcers) return;
    if (this.sinceEnforcer < ENFORCER_INTERVAL) return;

    const cop = this.spawn(player, 'enforcer');
    if (!cop) return;
    this.cops.push(cop);
    this.sinceEnforcer = 0;
  }

  private recruit(dt: number, player: Chased): void {
    this.cooldown -= dt;
    if (this.cooldown > 0) return;

    // Nobody is called in on a car that has not done anything (#177). This
    // used to be the whole trigger: the clock ran out twelve seconds into the
    // game and a pursuit began, whatever you were doing, which meant there was
    // no free roam to be interrupted. Pursuits open in `witness` now, and this
    // only tops one up.
    if (this.state === 'clear') return;

    // Nobody joins a pursuit that has lost you. Without this a new car appears
    // 260 m away the moment the last one drops behind, and there is no speed
    // at which you can ever break contact - the escape is not hard, it is
    // absent. They may only call in more while somebody has eyes on you.
    //
    // That used to read `cops.length > 0 && !seenNow`, which left the hole it
    // exists to close: shake *every* car and the count is zero, so the guard
    // stopped applying and a fresh unit was spawned onto the street you had
    // just got away down. A pursuit could therefore never be broken by
    // outrunning it, only by outrunning it and then being lucky about where
    // the replacement landed. Eyes on is the whole condition; `open` sets it,
    // so the first car of a pursuit still comes.
    if (!this.seenNow) return;

    const wanted = this.force.maxCops;
    this.sinceSpawn += dt;
    if (this.chasers() >= wanted || this.sinceSpawn < COP_SPAWN_INTERVAL) return;

    const cop = this.spawn(player, 'chase');
    if (cop) {
      this.cops.push(cop);
      this.sinceSpawn = 0;
      // It has only just arrived; it has not lost you yet.
      this.unseen = 0;
      this.lastSeen.x = player.x;
      this.lastSeen.z = player.z;
    }
  }

  /**
   * Send units to look where they lost you (#178).
   *
   * The search had nobody in it. `recruit` may not call anyone in on a pursuit
   * that cannot see you - which is right, and is what makes an escape possible
   * (#177) - but a *search* is exactly the case where they cannot see you and
   * are looking anyway. With no unit ever sent, a car that stopped inside the
   * area sat there wanted for ever: the clock does not run while you are in
   * the net, and nothing was coming to find you in it.
   *
   * They arrive at the edge of the area rather than near the car, and
   * `toward` already steers them at the search rather than at you while the
   * pursuit is cooling. So this cannot re-find a car that has driven away: it
   * puts cars where you *were*, which is the whole idea of a search, and makes
   * sitting still in the middle of one the mistake it was always described as.
   */
  private sweep(dt: number, player: Chased): void {
    const area = this.search;
    if (this.state !== 'cooldown' || !area) return;

    // Whoever has arrived where they were looking takes somewhere else to look.
    for (const cop of this.cops) {
      if (cop.role === 'patrol' || !cop.look) continue;
      if (Math.hypot(cop.x - cop.look.x, cop.z - cop.look.z) > SEARCH_REACHED) continue;
      cop.look = this.somewhereIn(area);
    }

    const wanted = Math.max(1, Math.round(this.force.maxCops * SEARCH_UNITS));
    if (this.chasers() >= wanted) return;
    this.sinceSpawn += dt;
    if (this.sinceSpawn < COP_SPAWN_INTERVAL) return;

    const angle = this.rng.range(0, Math.PI * 2);
    const cop = this.spawnAt(
      player,
      area.x + Math.sin(angle) * area.radius,
      area.z + Math.cos(angle) * area.radius,
      'chase',
    );
    if (!cop) return;
    cop.look = this.somewhereIn(area);
    this.cops.push(cop);
    this.sinceSpawn = 0;
  }

  /** A spot inside the area worth looking at, weighted toward the middle. */
  private somewhereIn(area: SearchArea): { x: number; z: number } {
    const angle = this.rng.range(0, Math.PI * 2);
    // Square-rooted, or every spot lands out near the rim where most of the
    // area is and the middle - where they actually lost you - never gets swept.
    const reach = area.radius * Math.sqrt(this.rng.range(0, 1));
    return { x: area.x + Math.sin(angle) * reach, z: area.z + Math.cos(angle) * reach };
  }

  /**
   * At a junction, take the road that gets closest to the player.
   *
   * Judged on where the road *ends*, not where it points: a road curving back
   * on itself points the right way and goes the wrong place.
   */
  private toward(cop: GraphCar, node: number, player: Chased): CityRoad | null {
    const options = exitsFrom(this.city, cop, node);
    if (options.length === 0) return null;

    // On a car that has stopped, by the road that gets there (`wayTo`).
    const field = this.wayFor(cop as Cop);
    if (field) {
      const way = (road: CityRoad) => aheadOf(field, road, node, 0);
      return options.reduce((best, road) => (way(road) < way(best) ? road : best));
    }

    // During a search they do not know where you are, so they head for the
    // spot they are checking rather than driving straight at a car they cannot
    // see. Each unit has its own (#178), or a search is one car's worth of
    // coverage however many cars are in it.
    const aim =
      this.state === 'cooldown' && this.search ? ((cop as Cop).look ?? this.search) : player;

    let best: CityRoad | null = null;
    let bestGap = Infinity;
    for (const road of options) {
      const far = road.a === node ? this.city.nodes[road.b] : this.city.nodes[road.a];
      const gap = Math.hypot(far.pos.x - aim.x, far.pos.z - aim.z);
      if (gap < bestGap) {
        bestGap = gap;
        best = road;
      }
    }
    return best;
  }

  /**
   * The lane offset that puts an Enforcer on the player's line.
   *
   * Offsets are measured across the road from its centreline, so this is the
   * player's own distance off that centreline, clamped to the carriageway. The
   * effect is that the thing coming at you tracks across the road as you move,
   * and the only way past it is to move late - later than `ENFORCER_ACROSS`
   * lets it answer.
   */
  private aimingLane(cop: Cop, player: Chased, dt: number): number {
    const a = this.city.nodes[cop.road.a].pos;
    const b = this.city.nodes[cop.road.b].pos;
    const from = cop.forward ? a : b;
    const to = cop.forward ? b : a;
    const centreX = from.x + (to.x - from.x) * cop.t;
    const centreZ = from.z + (to.z - from.z) * cop.t;

    const heading = directionOf(this.city, cop);
    // `placeOnRoad` offsets along (-heading.z, heading.x), so measure there.
    const offset = (player.x - centreX) * -heading.z + (player.z - centreZ) * heading.x;
    const limit = cop.road.width / 2;
    const want = Math.max(-limit, Math.min(limit, offset));
    const step = ENFORCER_ACROSS * dt;
    const at = Math.max(-limit, Math.min(limit, cop.across ?? TRAFFIC_LANE));
    cop.across = at + Math.max(-step, Math.min(step, want - at));
    return cop.across;
  }

  /**
   * A unit that has got ahead of the car it is chasing holds station, or turns
   * round if the car has gone the other way (#422). `COP_PASSED` has the
   * reasoning.
   */
  private holdAhead(cop: Cop, player: Chased): void {
    const way = directionOf(this.city, cop);
    const ahead = (cop.x - player.x) * way.x + (cop.z - player.z) * way.z;
    if (ahead < COP_PASSED) return;
    const same = Math.sin(player.heading) * way.x + Math.cos(player.heading) * way.z;
    if (same > 0.3 && ahead < COP_HOLD_RANGE) {
      cop.speed = Math.min(cop.speed, Math.abs(player.speed) * COP_HOLD_PACE);
      return;
    }
    cop.forward = !cop.forward;
    cop.t = 1 - cop.t;
    cop.speed *= COP_TURN_KEPT;
  }

  /**
   * The way to a car that has all but stopped, by road, or null.
   *
   * At speed they go by eye: the road that ends nearest you, which is right
   * for something that will be somewhere else in ten seconds. For a car that
   * has stopped it can be wrong for ever. A unit on a street that passes 140 m
   * away and gets no nearer went past the closest point, turned back
   * (`holdAhead`), passed it again and turned back again, in sight the whole
   * time: the search never starts, the bust is never in reach, and a pursuit
   * of a parked car runs until the player moves. So a stopped car is
   * approached by the shortest way there is.
   *
   * It is kept through the search that follows if they lose sight of the car
   * on the way in: that is where they last had it, and it is not moving.
   */
  private wayTo(player: Chased, maxSpeed: number): RoadField | null {
    if (this.state === 'cooldown') return this.field;
    if (this.state !== 'pursuit' || Math.abs(player.speed) > maxSpeed * BUST_SPEED_FRAC) return null;
    const on = (player.onRoad as CityRoad | null | undefined) ?? null;
    const was = this.field;
    if (
      was &&
      this.fieldOn === on &&
      Math.hypot(player.x - this.fieldAt.x, player.z - this.fieldAt.z) < CITY_BUST_DISTANCE / 2
    ) {
      return was;
    }
    this.fieldOn = on;
    this.fieldAt = { x: player.x, z: player.z };
    return roadField(this.city, player, on);
  }

  /** The same, for one unit: not if it has been sent to look somewhere else. */
  private wayFor(cop: Cop): RoadField | null {
    return this.state === 'cooldown' && cop.look ? null : this.field;
  }

  /** Is the car still where it stopped? */
  private stoodAt(player: Chased): boolean {
    return (
      this.field !== null &&
      Math.hypot(player.x - this.fieldAt.x, player.z - this.fieldAt.z) < CITY_BUST_DISTANCE
    );
  }

  /** Is this unit as near to a stopped car as the roads go? */
  private arrived(cop: Cop): boolean {
    const field = this.field;
    if (!field || cop.road.id !== field.road.id) return false;
    const from = cop.forward ? cop.t : 1 - cop.t;
    return Math.abs(from * cop.road.length - field.at) < COP_PASSED * 2;
  }

  /** Turn round where it is, if that is the shorter way to a stopped car. */
  private closeIn(cop: Cop, field: RoadField): void {
    const behind = cop.forward ? cop.road.a : cop.road.b;
    const ahead = cop.forward ? cop.road.b : cop.road.a;
    const along = cop.t * cop.road.length;
    const on = aheadOf(field, cop.road, behind, along);
    const back = aheadOf(field, cop.road, ahead, cop.road.length - along);
    if (back + COP_PASSED >= on) return;
    cop.forward = !cop.forward;
    cop.t = 1 - cop.t;
    cop.speed *= COP_TURN_KEPT;
  }

  private gapTo(cop: Cop, player: Chased): number {
    return Math.hypot(cop.x - player.x, cop.z - player.z);
  }

  /**
   * Put a cop on a road near the player, out of sight but not out of reach.
   *
   * Where "near" is depends on what it is for. A chaser comes in anywhere
   * around you, because it only has to catch up. An Enforcer comes in on the
   * road you are driving *at*, because the whole point of it is that it is
   * already there when you arrive.
   */
  private spawn(player: Chased, role: Cop['role']): Cop | null {
    let x: number;
    let z: number;
    if (role === 'enforcer') {
      x = player.x + Math.sin(player.heading) * ENFORCER_SPAWN;
      z = player.z + Math.cos(player.heading) * ENFORCER_SPAWN;
    } else {
      const angle = this.rng.range(0, Math.PI * 2);
      x = player.x + Math.sin(angle) * CITY_COP_SPAWN;
      z = player.z + Math.cos(angle) * CITY_COP_SPAWN;
    }
    return this.spawnAt(player, x, z, role);
  }

  /** Put a cop on whatever road is nearest `(x, z)`, pointed at the player. */
  private spawnAt(player: Chased, x: number, z: number, role: Cop['role']): Cop | null {

    const nearby = this.grid.roadsNear(x, z).filter((road) => road.length > road.width * 2);
    if (nearby.length === 0) return null;

    const road = nearby[this.rng.int(nearby.length)];
    const a = this.city.nodes[road.a].pos;
    const b = this.city.nodes[road.b].pos;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const lengthSquared = Math.max(1, dx * dx + dz * dz);
    const nearest = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / lengthSquared));

    // Point it at the player from the start, rather than letting it drive away
    // and turn round at the next junction.
    const kind = role === 'enforcer' ? this.force.enforcerUnit : this.rng.pick(this.force.units);
    const cop: Cop = {
      road,
      t: nearest,
      forward: true,
      // Already driving when it arrives: units come in out of sight, and one
      // starting from a standstill would reach you seconds later than it does
      // now that units pick up speed rather than snapping to it (#14).
      speed: this.chaseSpeed * COP_UNITS[kind].pace,
      x: 0,
      z: 0,
      y: 0,
      heading: 0,
      damage: 0,
      kind,
      role,
      offRoad: 0,
    };
    placeOnRoad(this.city, cop, TRAFFIC_LANE);
    const facing = directionOf(this.city, cop);
    const toPlayer = { x: player.x - cop.x, z: player.z - cop.z };
    if (facing.x * toPlayer.x + facing.z * toPlayer.z < 0) {
      cop.forward = false;
      cop.t = 1 - cop.t;
      placeOnRoad(this.city, cop, TRAFFIC_LANE);
    }

    if (this.gapTo(cop, player) < CITY_BUST_DISTANCE * 2) return null;
    return cop;
  }

  /**
   * Spring a trap: heat straight to `level`, cars already around them (#92).
   *
   * Placed on the roads nearest the player rather than at the usual spawn
   * distance, because being *surrounded* is the event: cars two hundred metres
   * back is an ordinary pursuit that happened to start suddenly.
   */
  ambush(player: Chased, level: number, cars: number, ring: number): void {
    this.reset();
    // Just inside the level, so `level` reads back as the one that was asked
    // for rather than the one below it.
    this.heat = Math.min(1, (level - 0.5) / HEAT_LEVEL_COUNT);
    this.state = 'pursuit';
    this.cooldown = 0;
    this.seenNow = true;
    this.lastSeen.x = player.x;
    this.lastSeen.z = player.z;

    for (let i = 0; i < cars; i++) {
      const angle = (i / cars) * Math.PI * 2;
      const cop = this.spawnAt(
        player,
        player.x + Math.sin(angle) * ring,
        player.z + Math.cos(angle) * ring,
        'chase',
      );
      if (cop) this.cops.push(cop);
    }
  }

  /**
   * Take a wrecked cop out of the pursuit (#94).
   *
   * It leaves the array entirely rather than being flagged, so nothing in here
   * has to remember to skip it. The seeing, the bust timer and the heat all
   * read `cops`, and three places that each have to check a flag are three
   * places one of them can forget to.
   */
  remove(cop: Cop): void {
    const i = this.cops.indexOf(cop);
    if (i >= 0) this.cops.splice(i, 1);
  }

  /**
   * Make them angrier. Wrecking a cruiser raises heat rather than lowering it,
   * so a takedown buys room now and costs more later.
   */
  provoke(amount: number): void {
    this.heat = Math.min(1, this.heat + amount);
  }

  /**
   * Call the search off (#95).
   *
   * The one thing outside this class that can end a pursuit early: a car that
   * goes into a repair shop beaten up and comes out straight is not the car
   * they are looking for. It only applies during a search, which is what makes
   * it a decision about *when* rather than a button that cancels a pursuit.
   */
  giveUp(): void {
    if (this.state !== 'cooldown') return;
    this.standDown();
    this.justEscaped = true;
    this.state = 'clear';
    this.startedBy = null;
    this.search = null;
    this.cooldown = COP_RESPAWN;
  }

  /** Clear the pursuit and start the cooldown. Called after a bust is served. */
  reset(): void {
    this.cops.length = 0;
    this.roadblocks.length = 0;
    this.spikes.length = 0;
    this.sinceEnforcer = 0;
    this.sinceSpike = 0;
    this.heat = 0;
    this.busted = false;
    this.pinned = 0;
    this.unseen = 0;
    this.state = 'clear';
    this.startedBy = null;
    this.search = null;
    this.cooldown = COP_BUST_COOLDOWN;
  }
}
