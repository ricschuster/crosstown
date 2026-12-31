import {
  TURN_RATE,
  ACCEL_TIME,
  BRAKE_RATE,
  COAST_RATE,
  LATERAL_GRIP,
  STEP,
  REVERSE_SPEED_FRAC,
  DIRT_GRIP_FRAC,
  DIRT_SPEED_FRAC,
  TRUCK_HALF_LENGTH,
  TRUCK_HALF_WIDTH,
  TRUCK_HURT,
  TRUCK_SPEED_KEPT,
  GRAVEL_GRIP_FRAC,
  GRAVEL_SPEED_FRAC,
  OFFROAD_TYRE_LIMIT,
  REP_JUMP_MIN,
  REP_JUMP_DISTANCE,
  SLOPE_EASE,
  SLOPE_HOLD,
  SLOPE_SAMPLE,
  CREST_SAMPLE,
  ESCAPED_FLASH,
  PURSUIT_CARD_TIME,
  NITRO_SPEED_MULT,
  NITRO_ACCEL_MULT,
  NITRO_DRAIN,
  NITRO_RECHARGE,
  NITRO_FROM_NEAR_MISS,
  NITRO_FROM_AIR,
  NITRO_FROM_ONCOMING,
  NITRO_FROM_SLIPSTREAM,
  DRIFT_ENABLED,
  DRIFT_MIN_SPEED,
  DRIFT_STEER_MIN,
  DRIFT_YAW,
  DRIFT_CATCH,
  DRIFT_SCRUB,
  DRIFT_MIN_SLIP,
  NITRO_FROM_DRIFT,
  NITRO_RISK_SPEED,
  NITRO_ONCOMING_MARGIN,
  NITRO_SLIPSTREAM_RANGE,
  NITRO_MIN_ENGAGE,
  NITRO_BLEED_FRAC,
  NITRO_TAPER,
  CAR_RADIUS,
  PILLAR_WIDTH,
  UNITS_PER_METRE,
  CAR_HEIGHT,
  LAND_SOFT,
  LAND_HARD,
  LAND_SPEED_KEPT,
  HIT_SPEED_KEPT,
  SHUNT_SPEED_KEPT,
  REAR_SHUNT_KEPT,
  SIM_SEED,
  CITY_BUST_HOLD,
  RIDE_RATE,
  GRAVITY,
  SPAWN_SEARCH,
  SEA_SHEET,
  SPAWN_LEAD,
  CITY_EDGE_MARGIN,
  DUNK_HOLD,
  APRON_SPEED_FRAC,
  DUNK_DAMAGE,
  DUNK_DEPTH,
  FALL_CLEARANCE,
  WRECK_LINGER,
  TAKEDOWN_FLASH,
  TAKEDOWN_SPEED_KEPT,
  TAKEDOWN_HEAT,
  COP_UNITS,
  ROADBLOCK_REACH,
  ROADBLOCK_GAP,
  ROADBLOCK_SPEED_KEPT,
  ROADBLOCK_SCATTER,
  ENFORCER_SPEED_KEPT,
  ENFORCER_TOUGHNESS,
  SPIKE_REACH,
  SHRED_TIME,
  SHRED_REINFLATE,
  SHRED_SPEED_FRAC,
  SHRED_GRIP,
  REP_PURSUIT_PER_SECOND,
  REP_PURSUIT_TICK,
  REP_NEAR_MISS_RANGE,
  REP_NEAR_MISS_SPEED,
  REP_SAVE_INTERVAL,
  REFERENCE_TOP_SPEED,
  ROUTE_START_RANGE,
  START_CLEAR,
  FIND_RANGE,
  RIVAL_START_ALONG,
  RIVAL_CIRCUITS,
  REP_RACE_WIN,
  AMBUSH_RANGE,
  AMBUSH_REP,
  AMBUSH_OPEN_LEVEL,
  AMBUSH_REST,
  FINISH_EASE_SPEED,
  RACE_RETRY_TIME,
  AMBUSH_CARS,
  AMBUSH_RING,
  BURNOUT_TIME,
  BURNOUT_SPEED_FRAC,
  DAMAGE_PER_WALL,
  DAMAGE_SHARE,
  DAMAGE_ROADBLOCK,
  DAMAGE_FALL,
  DAMAGE_SPEED_LOSS,
  DAMAGE_GRIP_LOSS,
  DAMAGE_FREE,
  DAMAGE_HIT_GAP,
  REPAIR_RANGE,
  REPAIR_FLASH,
  CLAIM_HEAT,
  CLAIM_SHUNT_KEPT,
  CLAIM_TOUGHNESS,
  FIELD_SHAKEN_TIME,
  HEAT_LEVEL_COUNT,
  RACE_CHASE_DELAY,
  RACE_CHASE_LEVEL,
  RACE_CHASE_LEVEL_PER_DIFFICULTY,
  RACE_CHASE_PACE,
  BREAKER_RANGE,
  BREAKER_MIN_SPEED,
  BREAKER_SPEED_KEPT,
  BREAKER_DAMAGE,
  BREAKER_BLAST,
  BREAKER_BLAST_DAMAGE,
  BREAKER_HEAT,
  BREAKER_DEBRIS,
  STUCK_TIME,
  STUCK_PROGRESS,
  STUCK_ROOM,
  STUCK_MOVING,
  STUCK_TRAPPED_TIME,
  MARKER_STRAY,
  MARKER_ARRIVED_SPEED,
  MARKER_REDRAW,
  DAY_START,
  DAY_MINUTES,
  SPEEDING_OVER,
  SPEEDING_TIME,
  TAKEDOWN_MIN_CLOSING,
} from './constants';
import { RepLedger, racePurse } from './rep';
import { Weather } from './weather';
import { Collectibles } from './collectibles';
import { Garage } from './garage';
import { guideBehind } from './guide';
import { CARS, STARTER_CAR, colourName, type CarProfile } from './cars';
import { CityRace, ordinaryPace, routeHeading, type RaceRival } from './cityrace';
import { eventsFor, type CarEvent } from './carevents';
import { easeFor, termsFor, type Difficulty, type Losses } from './difficulty';
import { CityAmbush } from './cityambush';
import { CityClaim } from './cityclaim';
import { Story } from './story';
import { FINALE_SEEN, Finale, type FinaleTotals } from './finale';
import { Lessons } from './lessons';
import { Radio } from './radio';
import { NitroCounters, leftOfCentre, type NitroSource } from './nitrofill';
import { newlyReached } from './milestones';
import { Banners, type Banner } from './banners';
import { RIVALS, difficultyLabel, nextRival, unlocked, type Rival } from './rivals';
import { loadProgress, saveProgress } from './progress';
import { accelerate } from './math';
import { kestrelBay } from './city/index';
import { Rng } from './city/rng';
import { CityTraffic } from './citytraffic';
import { QuarryTrucks } from './quarrytrucks';
import { CityPolice, underground } from './citypolice';
import {
  CityGrid,
  surfaceAt,
  roadHeightAt,
  carriageway,
  inWater,
  distanceToRoad,
} from './city/grid';
import { hitsSetPiece } from './city/setpieces';
import { onApron } from './city/aprons';
import { JUMP_SHAPES, jumpProfile, jumpUnder, lipSlope } from './city/jumps';
import type { OnJump } from './city/jumps';
import { crestGrip, slopePull, slopeSpeed } from './slope';
import { routeTo, offRoute } from './city/navigate';
import { groundAt } from './city/terrain';
import { pointAt, startingAt } from './city/routes';
import { planCentre } from './city/plan';
import type { DistrictKind, RouteKind, StreetFind } from './city/types';
import { impactDamage, touching, WRECKED } from './impact';
import type { Roadblock, SpikeStrip } from './citypolice';
import type { GraphCar } from './graphcar';
import type { AmbushSpot, City, CityRoad, CityRoute } from './city/types';

/**
 * A snapshot of which controls are held this step.
 *
 * It lives with the sim rather than with anything that reads a keyboard,
 * because the sim is the only thing that has an opinion about what a control
 * means. A key, a thumb on the touch layer and a scripted playtest all arrive
 * here as the same six booleans (#89).
 *
 * A gamepad arrives as those six too, with how far added to them. The numbers
 * only ever refine a boolean that is already set, so leaving them out is a
 * control pressed all the way, which is what a key is.
 */
export interface InputState {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  /** Enter / Space: start an event, or dismiss a result. */
  confirm: boolean;
  /** Shift: nitrous boost. */
  nitro: boolean;
  /** -1 hard left to 1 hard right. */
  steer?: number;
  /** 0..1, how far down `up` is. */
  throttle?: number;
  /** 0..1, how far down `down` is. */
  brake?: number;
}

/** How far the wheel is turned, -1 left to 1 right, however it was asked for. */
export const steerOf = (input: InputState): number =>
  input.steer ?? (input.right ? 1 : 0) - (input.left ? 1 : 0);

/**
 * A car that has been put out of play, left where it stopped (#94).
 *
 * A wreck is deliberately not a `GraphCar` any more. It has stopped
 * navigating, so keeping it on the graph would mean every pursuit and traffic
 * loop had to remember to skip it; lifting it out into a plain husk means they
 * cannot forget. It is still solid, because a wreck you can drive through is a
 * strange reward for having made it.
 */
export interface Wreck {
  x: number;
  y: number;
  z: number;
  heading: number;
  colour: string;
  scale: number;
  /** True for a police car: only those count as takedowns. */
  police: boolean;
  /** Which way it came to rest, so the street is not full of level cars. */
  roll: number;
  /** Seconds since it was wrecked. Cleared away at `WRECK_LINGER`. */
  age: number;
  /**
   * What is left of something the player brought down (#57), rather than a
   * car: passable to the player until they have driven through it once, then
   * solid like any other wreck. See `contacts`.
   */
  debris?: boolean;
  /** Set once the player is in the debris on that first pass through. */
  entered?: boolean;
}

/**
 * The car, driving in Kestrel Bay (#113).
 *
 * The car has a position, a heading and a height, which is the frame a city
 * actually has. The sim that came before it put the car on a single track - a
 * distance along it and an offset across it - and that frame could not
 * describe a place with more than one road in it. It is gone (#165); this is
 * the whole game.
 *
 * The motion model is deliberately the one from #82 and not a new one. Yaw is
 * limited by grip, so corners have to be taken slower. What changed when the
 * city arrived was only the frame it resolves into: where the older version
 * split velocity onto along-road and across-road axes, this one splits it onto
 * x and z. The feel work in #14 and #46 carries over because the physics did
 * not move.
 *
 * Headless, and deliberately so (ADR-0003): the playtests drive it with
 * scripted input and assert on where it ends up, with no renderer in the room.
 */
/**
 * How a pursuit went, for the card shown after it ends (#354).
 *
 * `rep` is what it paid on an escape - every second evaded, takedown and
 * roadblock, and the escape itself - and on a bust it is what the bust took
 * back, as a negative, which is the same number the BUSTED overlay prints.
 */
export interface PursuitSummary {
  outcome: 'escaped' | 'busted';
  rep: number;
  seconds: number;
  takedowns: number;
  roadblocks: number;
  peakLevel: number;
}

/** What the start line shows before you commit to an event (#357). */
export interface EventCard {
  name: string;
  kind: RouteKind;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD';
  /** What 1st, 2nd and 3rd pay; only 1st for a speed run. */
  purse: number[];
}

/** 1ST, 2ND, 3RD, for what a place is called in the Rep feed. */
const ORDINAL = ['', '1ST', '2ND', '3RD'];

export interface CityWorldOptions {
  /** Populate the city with traffic (default true). Turn off for a still world. */
  traffic?: boolean;
  /** Run the police pursuit (default true). */
  police?: boolean;
  /**
   * The race field as bodies you can hit (default true, #350). Off only for
   * `citylap`'s ladder table, which balances the field's pace along its line:
   * its driver cannot overtake, so with bodies it measures a queue, not a race.
   */
  fieldBodies?: boolean;
  /** Drifting (#351), on by default with `DRIFT_ENABLED`. */
  drift?: boolean;
  /** How hard events fight back (default `normal`, which is the tuning itself). */
  difficulty?: Difficulty;
  /** Showers (#585), off by default so a playtest's road is always dry. */
  weather?: boolean;
}

/**
 * Where `spawn()` puts the car if the city has no hand-laid event to start at.
 * `'waterfront'` (Ashford Point) while its own
 * local streets (#268) are being judged by eye and driven, not `'downtown'` -
 * a handful of playtests that assume the default downtown spawn are skipped
 * for exactly as long as this says something other than `'downtown'`. Move
 * this back once the pilot is settled.
 */
export const SPAWN_DISTRICT: DistrictKind = 'waterfront';

export class CityWorld {
  readonly city: City;
  readonly grid: CityGrid;
  readonly traffic: CityTraffic;
  /** The quarry's own traffic (#330): trucks on the gravel roads, which civilians are kept off. */
  readonly trucks: QuarryTrucks;
  readonly police: CityPolice;

  /** Where the car is, on the map and above it. */
  x = 0;
  z = 0;
  y = 0;
  /** Which way it points, in radians. 0 is +z, and it can be pointed anywhere. */
  heading = 0;
  /** Along the heading, in world units per second. */
  speed = 0;

  nitro = 1;
  boosting = false;
  /** 1 immediately after hitting something, decaying to 0. */
  crashFlash = 0;
  /** The road under the car, or null out on open ground. */
  onRoad: CityRoad | null = null;
  /** Set while the car is off a deck with nothing under it. */
  falling = false;
  /**
   * In the air off a jump (#307). Not `falling`, which is dropping off the side
   * of a deck: a jump goes *up* first, carries the car over whatever is under
   * it, and ends in a landing that is priced rather than always punished.
   */
  airborne = false;
  /** Nose-up angle to draw the car at: the slope of a jump, or its line of flight. */
  pitch = 0;
  /** The grade under the car along its direction of travel, rise over run: uphill positive (#255). */
  grade = 0;
  /** The last jump landed: how far it went, how high over its lip, and how it came down. */
  lastJump: { distance: number; height: number; airtime: number; hard: boolean } | null = null;
  /** Frozen in the BUSTED state, holding the overlay before the pursuit resets. */
  busted = false;
  /** Seconds left on the ESCAPED banner. */
  escapedFlash = 0;

  /**
   * Seconds left underwater, and the reason the HUD says so.
   *
   * Zero everywhere except the couple of seconds between going into the river
   * and being put back on the road.
   */
  dunked = 0;

  /**
   * What the last bust took (#178).
   *
   * On `CityWorld` rather than inside the ledger because it is what the BUSTED
   * banner says, and a bust that costs something without telling you is a bust
   * that reads as a bug in the Rep counter.
   */
  bustCost = 0;

  /**
   * How the last pursuit went (#354): what it paid or cost, how long it ran,
   * and what was put out of it on the way. Set when one ends, by an escape or
   * a bust, and shown as a card for `cardLeft` seconds.
   */
  lastPursuit: PursuitSummary | null = null;
  /** Seconds left on the pursuit card. */
  cardLeft = 0;
  /** The running tally for the pursuit in progress, started when it opens. */
  private tally = { seconds: 0, takedowns: 0, roadblocks: 0, peak: 1 };

  /**
   * The time of day, in hours (#180).
   *
   * Simulation rather than decoration, because the traffic reads it: a back
   * street at three in the morning is not a back street at half past eight.
   * The renderer reads the same number to decide what the sky is doing, which
   * is the only way those two can agree.
   */
  hour = DAY_START;
  /** Rain and wet roads (#585); the tyres and the renderer both read it. */
  readonly weather: Weather;

  /**
   * How long the car has been trying to move and getting nowhere (#179).
   *
   * The one failure a player cannot play their way out of: every other bad
   * outcome - busted, wrecked, beaten - hands you back a car that drives, and
   * a car wedged between a building and a wreck hands you back the menu. This
   * is the clock that notices, and `canRecover` is what it earns.
   */
  stuckFor = 0;
  /**
   * Seconds of burnout (#360): stopped with throttle and brake both held. The
   * renderer smokes the rear tyres off it, and on an event's marker
   * `BURNOUT_TIME` of it starts the event.
   */
  burnout = 0;
  /** The slower clock (#385): asked to move without leaving a box `STUCK_ROOM` across. */
  trappedFor = 0;

  /** Cars taken out of play, still sitting in the street (#94). */
  readonly wrecks: Wreck[] = [];
  /** Things that have been brought down, by id, so they stay down (#57). */
  readonly broken = new Set<number>();
  /** How many police cars this drive has wrecked. */
  takedowns = 0;
  /** Seconds left on the TAKEDOWN banner, and where the camera should look. */
  takedownFlash = 0;
  lastTakedown: { x: number; y: number; z: number } | null = null;

  /**
   * Seconds left on shredded tyres (#60).
   *
   * A spike strip does not take your speed, it takes your car: while this is
   * running the top speed is capped hard and most of the steering is gone. It
   * is on the HUD as a clock because it has to be something you drive out of
   * rather than something that has already happened to you.
   */
  shredded = 0;

  /** Rep, the single progression currency (#64). */
  readonly rep = new RepLedger();
  /** The car being driven. Handling comes from its profile (#67). */
  car: CarProfile = STARTER_CAR;

  /**
   * How beaten up the car is, 0..1 (#95).
   *
   * It never ends the game: being unable to drive is a bust with extra steps.
   * What it does is take the top speed and the grip with it, so a long pursuit
   * gets harder as it goes rather than being the same pursuit for as long as
   * you can stand it.
   */
  damage = 0;
  /** Seconds left on the REPAIRED banner. */
  repairFlash = 0;

  /**
   * The resprays (#338): car id to the colour a workshop put on it. Kept, as
   * the reference game keeps one, and saved with the rest of the car.
   */
  private readonly resprays = new Map<string, string>();

  /**
   * The best place got in each car event (M12), by event id. Saved: a list
   * that forgot what you had won would be a list you could not finish.
   */
  readonly results = new Map<string, number>();
  /** The car event being run, if the race is one; null for a rival's race. */
  private running: CarEvent | null = null;
  private eventsOf: { car: string; list: CarEvent[] } | null = null;

  /** The one-off milestones already paid (#353), saved so each pays once for good. */
  readonly milestones = new Set<string>();
  /** Every car driven this session, for the "driven" milestones. */
  private readonly driven = new Set<string>();
  /** Pursuits got away from this session, for the first-escape milestone. */
  private escapes = 0;
  /** Seconds until a ladder race calls the police (#349); negative when it will not. */
  private raceChase = -1;

  /**
   * The colour the car is now: its own, or whatever a workshop resprayed it.
   * State here rather than on the profile, so the sim owns it, the radio can
   * describe it and the renderer only draws it.
   */
  get paint(): string {
    return this.resprays.get(this.car.id) ?? this.car.colour;
  }
  /** Billboards and speed cameras: what is left to find (#93). */
  readonly collectibles: Collectibles;
  /** The cars parked around the city, and the one being driven (#67). */
  readonly finds: Garage;
  /** The circuit being raced, if any (#70). */
  readonly race = new CityRace();
  /** The race just lost, while it can be run again on one press. See `canRetry`. */
  private retry: { route: CityRoute; ladder: boolean; left: number } | null = null;
  /** The height of the last grid lined up on, for putting the car back on it. */
  private gridY = 0;
  /** Whether the car has been slowed since the finish (`FINISH_EASE_SPEED`). */
  private eased = true;
  /** Seconds until an ambush may be offered: held up through every event. */
  private ambushRest = 0;

  /** The ambush being escaped, if any (#92). */
  readonly ambush = new CityAmbush();
  /** The rival being run down for their car, if any (#66). */
  readonly claim: CityClaim;
  /** What the police are saying to each other about you (#76). */
  readonly radio = new Radio();
  /** The story's captions (#362), watched like the radio. */
  readonly story = new Story();
  /** The card at the end of the ladder. */
  readonly finale = new Finale();
  /** What a new player is told in the first minutes. Off until the front door turns it on. */
  readonly lessons = new Lessons();
  /** What has been refilling the nitrous lately, for the HUD (#351). */
  readonly nitroCounters = new NitroCounters();
  /** The line across the top when the pursuit changes (#356). */
  readonly banners = new Banners();

  /** The pursuit banner on screen now, if any: what the HUD draws and a playtest reads. */
  get banner(): Banner | null {
    return this.banners.current;
  }
  /**
   * Somewhere the player has asked to be pointed at (#90).
   *
   * A marker and not a teleport. Quick travel that moves the car would make
   * the pursuit a formality and the city a menu of places rather than a place;
   * an arrow and a distance is what a five-by-four-kilometre map needs.
   */
  marker: { x: number; z: number; label: string } | null = null;
  /**
   * The way there, as a line to draw on the maps.
   *
   * An arrow and a distance is not enough in a city with a river through it:
   * the marker can be four hundred metres away and two bridges' drive. Empty
   * when there is no marker, or when there is genuinely no way - the river
   * severs the map and a marker on an unbridged bank is unreachable.
   */
  markerPath: { x: number; z: number }[] = [];
  private sinceAim = 0;
  /** What the next event will be run at. Free to change: one under way keeps its own. */
  difficulty: Difficulty;
  /** Goes lost to the rival being faced, for the safety net. Saved. */
  losses: Losses | null = null;
  /** How many ladder rivals have been beaten. Saved, so it survives a reload. */
  beaten = 0;

  /**
   * Top speed, and everything derived from it.
   *
   * Not `readonly` any more (#67): the car can change, and when it does all of
   * these move together. The reference is `REFERENCE_TOP_SPEED`, the number
   * the feel work and the HUD were calibrated against - a profile is a
   * multiplier on it rather than a figure of its own, which is what keeps the
   * police (who run at fractions of *your* top speed) and the lap baseline
   * honest across a change of car.
   */
  maxSpeed = REFERENCE_TOP_SPEED;

  private accel = this.maxSpeed / 5;
  private braking = -this.maxSpeed;
  private decel = -this.maxSpeed / 5;
  private offRoadDecel = -this.maxSpeed / 2;
  private offRoadLimit = this.maxSpeed / 4;
  private maxReverse = -this.maxSpeed * REVERSE_SPEED_FRAC;
  private grip = LATERAL_GRIP;
  private nitroSpeed = NITRO_SPEED_MULT;
  private nitroAccel = NITRO_ACCEL_MULT;
  /** Tyres that come back up: a spike strip is a moment, not the pursuit (#68). */
  private reinflating = false;
  /** Fitted with off-road tyres, which take the sting out of dirt and open ground. */
  private offRoadTyres = false;
  private fallSpeed = 0;
  /** Vertical speed while airborne, up positive (#307). */
  private climb = 0;
  /** Top speed's multiplier for the hill, easing toward `slopeSpeed` of the grade (#255). */
  private hill = 1;
  /** Where the car left the ground, the highest it got, and for how long, for `lastJump`. */
  private flight = { x: 0, z: 0, y: 0, peak: 0, time: 0 };
  /** The jump under the car last step, so leaving it can be told from never being on one. */
  private ramp: OnJump | null = null;

  /** Everything that moves draws from here, so a scripted drive repeats exactly. */
  private readonly rng = new Rng(SIM_SEED);
  /** Traffic already scored for a near miss: each car is worth one (#64). */
  private readonly grazed = new WeakSet<GraphCar>();
  private pursuitRep = 0;
  private prevConfirm = false;
  /**
   * The way the car is actually going, which is its heading unless it is
   * drifting (#351). Equal to the heading whenever `DRIFT_ENABLED` is off.
   */
  travel = 0;
  /** In a drift (#351): started by a tap of the brake while steering at speed. */
  drifting = false;
  private prevBrake = false;
  /** The angle between where the car points and where it is going. */
  get slip(): number {
    return Math.atan2(Math.sin(this.heading - this.travel), Math.cos(this.heading - this.travel));
  }
  /** The hottest this pursuit got, which is what getting away is worth. */
  private peakLevel = 1;
  private sinceSave = 0;
  private savedAt = 0;
  private readonly withTraffic: boolean;
  /** Whether the race field can be hit (#350); see `CityWorldOptions`. */
  readonly fieldBodies: boolean;
  /** Whether a tap of the brake can start a drift (#351). */
  readonly drift: boolean;
  private readonly withPolice: boolean;
  private bustHold = 0;
  /** Ground covered per second, smoothed over about one: see `STUCK_MOVING`. */
  private netX = 0;
  private netZ = 0;
  private lastX = 0;
  private lastZ = 0;
  /** Where the car last put real ground behind it, for the stuck clock (#179). */
  private progressX = 0;
  /** Where the box the trapped clock is watching is centred. */
  private roomX = 0;
  private roomZ = 0;
  private progressZ = 0;
  /** Seconds spent well over the limit on the road under the car (#177). */
  private overLimit = 0;
  /** Since the last hit that counted, so one collision is charged once. */
  private sinceHurt = DAMAGE_HIT_GAP;
  /** Rep banked before the current pursuit opened: the stake it puts up (#178). */
  private repAtLarge = 0;

  constructor(city: City = kestrelBay(), options: CityWorldOptions = {}) {
    this.city = city;
    this.grid = new CityGrid(city);
    this.traffic = new CityTraffic(city, this.grid, this.rng);
    this.trucks = new QuarryTrucks(city);
    this.police = new CityPolice(city, this.grid, this.rng);
    // Roadblocks go on a rival race's route (#340). Asked through a closure
    // so the pursuit knows nothing about races beyond "where does it go".
    this.police.course = (minLead, maxLead, lead, beforeGate) =>
      this.chasedRace ? this.race.roadAhead(minLead, maxLead, lead, beforeGate) : null;
    this.withTraffic = options.traffic ?? true;
    this.weather = new Weather(options.weather ?? false);
    this.difficulty = options.difficulty ?? 'normal';
    // The trucks are traffic, so an empty city has none. They only move with
    // traffic on, and left in a city without it they were four parked walls:
    // the empty lap of the Halloway Rim ran into one on the rim road and
    // ground against it for four minutes.
    if (!this.withTraffic) this.trucks.cars.length = 0;
    this.withPolice = options.police ?? true;
    this.fieldBodies = options.fieldBodies ?? true;
    this.drift = options.drift ?? DRIFT_ENABLED;
    this.collectibles = new Collectibles(city);
    this.finds = new Garage(city);
    this.claim = new CityClaim(city, this.grid);
    // Carried over from whatever this player has already earned. Safe where
    // there is no storage.
    const saved = loadProgress();
    this.rep.total = saved.rep;
    this.collectibles.load(saved.smashed, saved.clocked, saved.known);
    this.finds.load(saved.cars, saved.car);
    this.finds.loadParts(saved.parts, saved.fitted);
    for (const [id, colour] of saved.paint) this.resprays.set(id, colour);
    for (const id of saved.milestones) this.milestones.add(id);
    for (const [id, place] of saved.events) this.results.set(id, place);
    for (const id of saved.story) this.story.seen.add(id);
    this.lessons.load(saved.lessons);
    this.beaten = saved.beaten;
    this.oweFinale();
    if (saved.hurt) this.claim.hurt = { rank: saved.hurt[0], damage: saved.hurt[1] };
    if (saved.losses) this.losses = { rank: saved.losses[0], count: saved.losses[1] };
    this.drive(this.finds.car);
    this.spawn();
  }

  /**
   * Get into a different car (#67).
   *
   * Everything the physics reads is recomputed here rather than looked up per
   * step, so the profile is applied once instead of multiplied into eight
   * expressions in the hot loop - and so there is one place to be wrong.
   */
  drive(profile: CarProfile): void {
    this.car = profile;
    this.driven.add(profile.id);
    // Parts multiply the profile rather than replacing anything in it (#68),
    // so a tuned Kestrel is still recognisably a Kestrel and the roster stays
    // the thing that decides what a car is.
    const mods = this.finds.effect(profile.id);
    this.maxSpeed = REFERENCE_TOP_SPEED * profile.topSpeed * mods.topSpeed;
    // Acceleration is written against the reference top speed, not this car's:
    // otherwise a faster car would also be quicker to it for free, twice over.
    // It tapers toward the car's own top speed in `move` (see `ACCEL_TIME`).
    this.accel = (REFERENCE_TOP_SPEED / ACCEL_TIME) * profile.accel * mods.accel;
    this.braking = -BRAKE_RATE;
    this.decel = -COAST_RATE;
    this.offRoadDecel = -this.maxSpeed / 2;
    this.offRoadLimit = this.maxSpeed * (mods.offRoad ? OFFROAD_TYRE_LIMIT : 1 / 4);
    this.maxReverse = -this.maxSpeed * REVERSE_SPEED_FRAC;
    this.grip = LATERAL_GRIP * profile.grip * mods.grip;
    // Only the *excess* is scaled. `NITRO_SPEED_MULT` has to stay under 2 or
    // the car crosses more ground in a step than anything can react to.
    this.nitroSpeed = 1 + (NITRO_SPEED_MULT - 1) * profile.nitro * mods.nitro;
    this.nitroAccel = 1 + (NITRO_ACCEL_MULT - 1) * profile.nitro * mods.nitro;
    this.reinflating = mods.reinflating;
    this.offRoadTyres = mods.offRoad;
  }

  /**
   * Put the car on the road into the first hand-laid event, short of its start
   * line and facing it.
   *
   * A new game used to begin in the middle of Ashford Point, with nothing
   * within a kilometre but collectibles: no event, no ambush, no jump, and the
   * nearest of each two to three kilometres off. The Marrow Field Run's start
   * is the busiest ground on the map - an event and an ambush on the same
   * spot, four jumps, two workshops and seventeen collectibles within a
   * kilometre - so the first thing in front of a new player is something to
   * do. Short of the line rather than on it by `SPAWN_LEAD`, so the first
   * press of confirm is not a race nobody asked to start.
   */
  spawn(): void {
    const event = this.city.routes.find((route) => route.placed);
    if (event) {
      const from = pointAt(event.points, event.length, event.length - SPAWN_LEAD);
      this.x = from.x;
      this.z = from.z;
      this.y = groundAt(this.city.terrain, from.x, from.z);
      this.heading = Math.atan2(event.start.x - from.x, event.start.z - from.z);
      // Onto the nearest road, facing along it whichever way is closer to the
      // line: the same question a stuck car asks.
      this.recover();
      if (this.onRoad) return;
    }
    this.spawnIn(SPAWN_DISTRICT);
  }

  /**
   * Put the car on a surface street in `district`, pointing along it. Public
   * for the playtests that need a pursuit on ordinary streets: the event's
   * start faces the bridge into Marrow Field, whose dirt roads the police
   * cannot use, so nothing can be put in front of a car held there.
   */
  spawnIn(district: DistrictKind): void {
    // The middle of the map is not the middle of the city and never was: it is
    // a point in a rectangle, and Kestrel Bay is five bodies of land with the
    // town on one corner of the biggest. Starting there put the car in open
    // country, two and a half kilometres from anything, which is a poor first
    // ten seconds of a game about a city.
    //
    // The plan knows where an area is (ADR-0009), so ask it.
    const middle = planCentre(district);

    let best: CityRoad | null = null;
    let bestGap = Infinity;
    for (const road of this.city.roads) {
      // A surface road, long enough to be somewhere rather than a stub.
      //
      // It used to insist on `street` or `arterial`, which was every road worth
      // starting on until the map was rebuilt around drawn roads (ADR-0009) and
      // they are all boulevards. Nothing matched, `spawn` returned without
      // placing anything, and the car began the game at the origin with no road
      // under it - which reads as "the car is not on a road" and was diagnosed
      // three times as a height problem. Ask what a road is *not* instead: the
      // freeway and its ramps are the roads you do not start on.
      if (road.class === 'interstate' || road.class === 'ramp' || road.bridge) continue;
      if (this.city.nodes[road.a].level !== 'surface' || road.length < SPAWN_SEARCH) continue;
      // Measured from the road's middle, not from one of its ends. A long
      // arterial can pass through the centre of the city while both its ends
      // are out at the coast, which is how the car came to start beside the
      // bay with a couple of hundred metres of road in front of it.
      const a = this.city.nodes[road.a].pos;
      const b = this.city.nodes[road.b].pos;
      // Not in a repair shop: a shop stands at a road's middle too, and a car
      // started inside one is repaired on its first step - which in a
      // pursuit is the search called off (#293: Ashford Point's spawn road
      // became the one its shop is on once the generated driveways went).
      const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
      if (this.city.repairs.some((shop) => Math.hypot(shop.at.x - mid.x, shop.at.z - mid.z) < REPAIR_RANGE * 2)) continue;
      const gap = Math.hypot(mid.x - middle.x, mid.z - middle.z);
      if (gap < bestGap) {
        bestGap = gap;
        best = road;
      }
    }
    if (!best) return;

    const a = this.city.nodes[best.a].pos;
    const b = this.city.nodes[best.b].pos;
    this.x = (a.x + b.x) / 2;
    this.z = (a.z + b.z) / 2;
    // On the road, not at sea level (#255). A car put at zero on a road that is
    // forty metres up is not on that road as far as `surfaceAt` is concerned -
    // it rejects anything further than `SURFACE_REACH` from the height asked
    // about - so the car spawned in mid-air over the hill and `onRoad` was null
    // from the first step.
    this.y = roadHeightAt(this.city, best, this.x, this.z);
    this.heading = Math.atan2(b.x - a.x, b.z - a.z);
    this.speed = 0;
    this.grounded();
    this.onRoad = best;
    this.markProgress();
  }

  /**
   * Is there a way out of where the car is (#179)?
   *
   * Offered rather than taken: a car that resets itself is a car that teleports
   * out from under a player who was reversing off a kerb on purpose. What earns
   * the offer is asking the car to move and it not moving, for `STUCK_TIME`.
   */
  get canRecover(): boolean {
    if (this.busted || Math.hypot(this.netX, this.netZ) > STUCK_MOVING) return false;
    // Still where it got stuck. Anything that puts the car somewhere else -
    // lining up on a grid, a shot set up by hand - has already answered the
    // question, and an offer left standing from a minute ago would eat the
    // confirm that was meant to start the race.
    const wedged =
      this.stuckFor >= STUCK_TIME && Math.hypot(this.x - this.progressX, this.z - this.progressZ) <= STUCK_PROGRESS;
    const trapped =
      this.trappedFor >= STUCK_TRAPPED_TIME && Math.hypot(this.x - this.roomX, this.z - this.roomZ) <= STUCK_ROOM;
    return wedged || trapped;
  }

  /**
   * Put the car back on the nearest road, pointing the way it was already
   * facing (#179).
   *
   * *Nearest*, and that is the whole design. The reset has to cost nothing
   * while being chased - a reset you have to save up for is a reset nobody
   * takes when they need it - so what stops it being a way out of a pursuit is
   * that it does not move you anywhere useful. Heat, damage, shredded tyres
   * and whatever event is running all carry over; the cop that had you pinned
   * is still beside you. What you get back is a car that can be driven.
   */
  recover(): void {
    const road = this.nearestRoad();
    if (!road) return;

    const a = this.city.nodes[road.a].pos;
    const b = this.city.nodes[road.b].pos;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const lengthSquared = dx * dx + dz * dz;
    // Along the centreline, but kept off the ends: a junction is where the
    // wrecks and the roadblocks are, and being dropped into one is how a car
    // gets stuck a second time.
    const t = lengthSquared < 1 ? 0.5 : ((this.x - a.x) * dx + (this.z - a.z) * dz) / lengthSquared;
    const held = Math.max(0.15, Math.min(0.85, t));
    this.x = a.x + dx * held;
    this.z = a.z + dz * held;
    this.y = roadHeightAt(this.city, road, this.x, this.z);
    this.onRoad = road;

    // Along the road, in whichever direction is closer to the way the car was
    // already pointing. Being spun round by a reset is disorienting in a place
    // where knowing which way you are facing is most of knowing where you are.
    const along = Math.atan2(dx, dz);
    const facing = Math.cos(along - this.heading) >= 0 ? along : along + Math.PI;
    this.heading = facing;

    this.speed = 0;
    this.falling = false;
    this.fallSpeed = 0;
    this.grounded();
    this.crashFlash = 0;
    this.markProgress();
  }

  /**
   * The road this point belongs to, whatever it is standing on.
   *
   * A plain scan of every road rather than the grid, because the case this
   * exists for is a car wedged somewhere with no road in its cell at all, and
   * a few thousand distance tests once every few minutes is nothing. Height is
   * a tie-break rather than a filter: a car that has fallen off the viaduct
   * wants the street it landed on, and one wedged on the deck wants the deck.
   */
  private nearestRoad(): CityRoad | null {
    let best: CityRoad | null = null;
    let bestCost = Infinity;
    for (const road of this.city.roads) {
      const gap = distanceToRoad(this.city, road, this.x, this.z);
      const drop = Math.abs(roadHeightAt(this.city, road, this.x, this.z) - this.y);
      const cost = gap + drop * 4;
      if (cost < bestCost) {
        bestCost = cost;
        best = road;
      }
    }
    return best;
  }

  /** Here is where the car is getting somewhere from now. */
  private markProgress(): void {
    this.progressX = this.x;
    this.progressZ = this.z;
    this.stuckFor = 0;
    this.roomX = this.x;
    this.roomZ = this.z;
    this.trappedFor = 0;
    this.lastX = this.x;
    this.lastZ = this.z;
    this.netX = 0;
    this.netZ = 0;
  }

  /**
   * Run the stuck clock (#179).
   *
   * Only while the car is being asked to move: a car parked at a start line
   * reading the offer is not stuck, and a prompt that appears whenever you
   * stop is a prompt nobody reads. Distance covered rather than speed, because
   * a car rocking nose-first into a corner has plenty of speed and is going
   * nowhere - which is precisely the state this exists to notice.
   */
  private watchProgress(dt: number, input: InputState): void {
    // Both at once is a burnout (#360), which is standing still on purpose.
    const asked = (input.up || input.down) && !(input.up && input.down);
    const wentX = this.x - this.lastX;
    const wentZ = this.z - this.lastZ;
    this.lastX = this.x;
    this.lastZ = this.z;
    // Further than any car drives in a step is a car that was put somewhere.
    if (Math.hypot(wentX, wentZ) > REFERENCE_TOP_SPEED * 3 * dt) {
      this.netX = 0;
      this.netZ = 0;
    } else {
      this.netX += wentX - this.netX * dt;
      this.netZ += wentZ - this.netZ * dt;
    }
    // The box first, and on its own terms: a swing that resets the short clock
    // below is still inside it (#385).
    if (Math.hypot(this.x - this.roomX, this.z - this.roomZ) > STUCK_ROOM) {
      this.roomX = this.x;
      this.roomZ = this.z;
      this.trappedFor = 0;
    } else if (asked) {
      this.trappedFor += dt;
    }
    if (Math.hypot(this.x - this.progressX, this.z - this.progressZ) > STUCK_PROGRESS) {
      this.progressX = this.x;
      this.progressZ = this.z;
      this.stuckFor = 0;
      return;
    }
    if (asked) this.stuckFor += dt;
  }

  /**
   * Point at somewhere, and work out the way there (#90).
   *
   * The path is computed here rather than by whoever set the marker, because
   * it has to be recomputed as you drive: a line from where you *were* is a
   * line to nowhere as soon as you take a different road.
   */
  /**
   * Why a jump to a parked car would be refused right now, or null if it would
   * not be (#352). Refused while wanted - a cooldown included, because a jump
   * out of a search is the pursuit made a formality, which is what #90 kept
   * quick travel out of the game to avoid - and during any event.
   */
  get jumpRefused(): string | null {
    if (this.police.state !== 'clear') return 'not while wanted';
    if (this.race.state !== 'idle' || this.claim.state !== 'idle' || this.ambush.state !== 'idle') {
      return 'not during an event';
    }
    return null;
  }

  /**
   * Jump to a car found parked (#352): put the car beside it, stopped, and the
   * next step takes it the way driving up to it would (`Garage.update`). The
   * reference's in-drive menu has "jump to car"; the owner decided it is
   * allowed from free roam and refused while wanted.
   */
  jumpTo(find: StreetFind): boolean {
    if (this.jumpRefused || this.finds.owned.has(find.car)) return false;
    this.x = find.at.x - Math.sin(find.angle) * FIND_RANGE * 0.5;
    this.z = find.at.z - Math.cos(find.angle) * FIND_RANGE * 0.5;
    this.y = find.y;
    this.heading = find.angle;
    this.speed = 0;
    this.aimAt(null);
    return true;
  }

  aimAt(place: { x: number; z: number; label: string } | null): void {
    this.marker = place;
    this.markerPath = place ? routeTo(this.city, this, place) : [];
    this.sinceAim = 0;
  }

  /**
   * Keep the line honest while the car moves.
   *
   * Only when the driver has actually left it, and at most every
   * `MARKER_REDRAW` seconds: this is a Dijkstra over a couple of thousand
   * nodes, which is nothing once and far too much sixty times a second.
   */
  private aim(dt: number): void {
    if (!this.marker) return;
    // Arrived: the marker has done its job and an arrow pointing at your own
    // bonnet is noise. Not before the start line will take you, and asked every
    // step, because a car at speed is through it between two redraws. It used
    // to let go 220 m out, with the line gone and the race still to find. An
    // event is only reached by slowing for it: overshoot, and the line stays
    // to bring you back.
    const here = Math.hypot(this.marker.x - this.x, this.marker.z - this.z) < ROUTE_START_RANGE;
    const passing = Math.abs(this.speed) > MARKER_ARRIVED_SPEED && (this.eventCard !== null || this.atAmbush !== null);
    if (here && !passing) {
      this.aimAt(null);
      return;
    }
    this.sinceAim += dt;
    if (this.sinceAim < MARKER_REDRAW) return;
    this.sinceAim = 0;

    if (offRoute(this.markerPath, this) > MARKER_STRAY) {
      this.markerPath = routeTo(this.city, this, this.marker);
    }
  }

  /** The rival you would face next, or null once the ladder is cleared (#91). */
  get currentRival(): Rival | null {
    return nextRival(this.beaten);
  }

  /** Will they take the call? The ladder is gated on Rep, not on wins. */
  get challengeReady(): boolean {
    return unlocked(this.currentRival, this.rep.total);
  }

  /**
   * How many losses in a row have the next rival holding back, or 0 when they
   * are not. For the HUD to say so: it is never done quietly.
   */
  get rivalEases(): number {
    return easeFor(this.difficulty, this.currentRival, this.losses) > 0 ? (this.losses?.count ?? 0) : 0;
  }

  /** How much more Rep the next challenge wants. Zero once it is unlocked. */
  get repToNext(): number {
    const rival = this.currentRival;
    return rival ? Math.max(0, rival.rep - this.rep.total) : 0;
  }

  /**
   * The ambushes on offer: none until a first bit of Rep, and the hot ones not
   * until a first rival is beaten (`AMBUSH_OPEN_LEVEL`).
   */
  get openAmbushes(): readonly AmbushSpot[] {
    if (this.rep.total < AMBUSH_REP) return [];
    if (this.beaten > 0) return this.city.ambushes;
    return this.city.ambushes.filter((spot) => spot.level <= AMBUSH_OPEN_LEVEL);
  }

  /** The ambush the car is parked on, if any (#92). Not straight after an event. */
  get atAmbush(): AmbushSpot | null {
    if (this.ambushRest > 0) return null;
    for (const spot of this.openAmbushes) {
      if (Math.hypot(spot.at.x - this.x, spot.at.z - this.z) < AMBUSH_RANGE) return spot;
    }
    return null;
  }

  /**
   * The card for the event you are parked on (#357): what it is, how hard, and
   * what each place pays - from the same purse the race is settled with. A
   * rival's start line is theirs and carries their difficulty; any other is an
   * ordinary race at the route's own (#419).
   */
  get eventCard(): EventCard | null {
    const rivalStart = this.atRivalStart;
    const route = rivalStart ?? this.atStartLine;
    if (!route) return null;
    // Not a rival's line: this car's event here, if it has one (M12).
    const event = rivalStart ? null : this.eventOn(route);
    if (!rivalStart && !event) return null;
    const difficulty = rivalStart && this.currentRival ? this.currentRival.difficulty : event!.difficulty;
    return {
      name: event?.name ?? route.name,
      kind: route.kind,
      difficulty: difficultyLabel(difficulty),
      purse: racePurse(difficulty, route.kind),
    };
  }

  /** The car you are in's events (M12), in the order its list shows them. */
  get events(): CarEvent[] {
    if (this.eventsOf?.car !== this.car.id) {
      this.eventsOf = { car: this.car.id, list: eventsFor(this.car, this.city.routes) };
    }
    return this.eventsOf.list;
  }

  /** This car's event on `route`, if it has one there. */
  eventOn(route: CityRoute): CarEvent | null {
    return this.events.find((event) => event.route === route) ?? null;
  }

  /**
   * Where the next rival will race you, once they will (#419): their own start
   * line, on a circuit picked by their place on the ladder and set round it
   * from the ordinary one. Null while the ladder is locked or cleared, which
   * is also what keeps their marker off the map until it means something.
   */
  get rivalRoute(): CityRoute | null {
    const rival = this.currentRival;
    if (!rival || !this.challengeReady) return null;
    // Only the ladder's own circuits (`RIVAL_CIRCUITS`): a circuit added with
    // an area is an ordinary race and does not move a rival onto it.
    const named = this.city.routes.filter((route) => route.kind === 'circuit' && RIVAL_CIRCUITS.includes(route.name));
    const circuits = named.length ? named : this.city.routes.filter((route) => route.kind === 'circuit');
    if (circuits.length === 0) return null;
    // Counted from the top of the ladder, so the boss races the first circuit
    // - the Halloway Rim, gravel and the harder of the two. Counted from the
    // bottom, adding Sablet Quay (#451) moved Reaper onto the quicker circuit
    // and the starter car beat the boss, which the ladder is built not to allow.
    const base = circuits[(rival.rank - 1) % circuits.length];
    if (this.rivalRouteFor?.base !== base) {
      this.rivalRouteFor = { base, route: startingAt(base, RIVAL_START_ALONG) };
    }
    return this.rivalRouteFor.route;
  }
  private rivalRouteFor: { base: CityRoute; route: CityRoute } | null = null;

  /** The rival who will race you now, for the banner: "#10 VEX" (#419). */
  private get readyRival(): string | null {
    const rival = this.currentRival;
    return rival && this.challengeReady ? `#${rival.rank} ${rival.name.toUpperCase()}` : null;
  }

  /** The rival's start line, if the car is sitting on it (#419). */
  get atRivalStart(): CityRoute | null {
    const route = this.rivalRoute;
    if (!route) return null;
    return Math.hypot(route.start.x - this.x, route.start.z - this.z) < ROUTE_START_RANGE ? route : null;
  }

  /**
   * The race confirm would run again right now, if any: one just lost, from
   * wherever the car is. Parked on something else that can be started, that is
   * what the press is for.
   */
  get canRetry(): CityRoute | null {
    const retry = this.retry;
    if (!retry || this.busted || this.dunked > 0) return null;
    if (this.ambush.state !== 'idle' || this.claim.state === 'running') return null;
    if (this.race.state === 'idle') {
      if (this.atRivalStart || this.atStartLine || this.atAmbush) return null;
    } else if (this.race.state !== 'finished') return null;
    // The car may have been changed since, and not every car has an event here.
    return (retry.ladder ? this.challengeReady : this.eventOn(retry.route) !== null) ? retry.route : null;
  }

  /** The circuit whose start line the car is sitting on, if any (#70). */
  get atStartLine() {
    for (const route of this.city.routes) {
      if (Math.hypot(route.start.x - this.x, route.start.z - this.z) < ROUTE_START_RANGE) {
        return route;
      }
    }
    return null;
  }

  /** Advance the simulation by `dt` seconds under the held `input`. */
  step(dt: number, input: InputState): void {
    const confirmPressed = input.confirm && !this.prevConfirm;
    this.prevConfirm = input.confirm;
    this.crashFlash = Math.max(0, this.crashFlash - dt * 2);
    this.escapedFlash = Math.max(0, this.escapedFlash - dt);
    this.takedownFlash = Math.max(0, this.takedownFlash - dt);
    this.shredded = Math.max(0, this.shredded - dt);
    this.repairFlash = Math.max(0, this.repairFlash - dt);
    this.cardLeft = Math.max(0, this.cardLeft - dt);
    this.sinceHurt += dt;
    if (this.race.state !== 'idle' || this.ambush.state !== 'idle' || this.claim.state !== 'idle') {
      this.ambushRest = AMBUSH_REST;
    } else {
      this.ambushRest = Math.max(0, this.ambushRest - dt);
    }
    // Not under BUSTED or the river, where the press cannot be taken.
    if (this.retry && !this.busted && this.dunked <= 0) {
      this.retry.left -= dt;
      if (this.retry.left <= 0) this.retry = null;
    }
    // The clock, which runs whatever else is happening - including while the
    // world is frozen on a bust, because a bust is three seconds of a day.
    this.hour = (this.hour + (dt / 60 / DAY_MINUTES) * 24) % 24;
    this.weather.step(dt);
    this.rep.step(dt);
    // The pursuit's banners (#356), watched the same way the radio is and
    // before the same early return, so a bust is one of the things they see.
    this.banners.update(dt, {
      state: this.police.state,
      level: this.police.level,
      busted: this.busted,
      escaped: this.police.justEscaped,
      rival: this.readyRival,
    });
    // Before the BUSTED early return, because being busted is one of the two
    // ways an ambush ends and the frozen world still has to notice it.
    this.ambush.update(dt, this.police.state === 'clear', this.busted);
    if (this.ambush.justEnded) this.settleAmbush();
    this.story.update(dt, {
      cars: this.finds.owned.size,
      ready: this.readyRival,
      beaten: this.beaten,
      rivals: RIVALS.length,
      lastBeaten: this.beaten > 0 ? RIVALS[this.beaten - 1].name : null,
      crowded:
        this.race.state === 'finished' ||
        this.claim.state === 'won' ||
        this.claim.state === 'lost' ||
        this.cardLeft > 0 ||
        this.finds.earned !== null ||
        this.finds.flash !== null ||
        this.busted ||
        this.dunked > 0 ||
        this.canRecover,
    });
    // The end of the ladder stops the world the way BUSTED does. Not until the
    // story has had its line, and not out from under anything still going on.
    const quiet =
      this.race.state === 'idle' &&
      this.claim.state === 'idle' &&
      this.ambush.state === 'idle' &&
      this.police.state === 'clear' &&
      !this.busted &&
      !this.airborne &&
      !this.canRecover &&
      this.dunked <= 0 &&
      this.cardLeft <= 0 &&
      !this.story.talking;
    const reading = this.finale.state === 'up';
    if (this.finale.update(dt, quiet, confirmPressed)) {
      this.speed = 0;
      this.persist(dt);
      return;
    }
    if (reading) {
      // Read, and kept now: the same press must not also start a race.
      this.story.seen.add(FINALE_SEEN);
      this.save();
      return;
    }
    this.lessons.update(dt, {
      speedFrac: Math.abs(this.speed) / REFERENCE_TOP_SPEED,
      steering: input.left || input.right,
      boosting: this.boosting,
      guided: this.marker !== null,
      lineBehind: guideBehind(this),
      atStart: this.atStartLine !== null || this.atRivalStart !== null,
      racing: this.race.state !== 'idle' || this.ambush.state !== 'idle' || this.claim.state !== 'idle',
      busy: this.busted || this.dunked > 0 || this.police.state !== 'clear' || this.canRecover,
    });
    if (this.lessons.changed) {
      this.lessons.changed = false;
      this.savedAt = -1;
    }
    // Watched rather than told (#76): every system that could raise a callout
    // already says what it is doing, and asking them here is one place that
    // can be wrong instead of eight places that can forget to speak.
    this.radio.update(dt, {
      level: this.police.level,
      // The ones after you, not the ones driving past (#177): a patrol
      // spawning in must not read as a unit joining the pursuit.
      cops: this.police.pursuers,
      roadblocks: this.police.roadblocks.length,
      spikes: this.police.spikes.length,
      enforcers: this.police.cops.reduce((n, c) => n + (c.role === 'enforcer' ? 1 : 0), 0),
      state: this.police.state,
      busted: this.busted,
      takedowns: this.takedowns,
      broken: this.broken.size,
      reason: this.police.startedBy,
      car: this.car.name,
      colour: colourName(this.paint),
      underground: underground(this.city, this, this.onRoad),
      rival: this.currentRival && this.challengeReady ? this.currentRival.name : null,
      event:
        this.race.state === 'racing' || this.race.state === 'countdown'
          ? 'race'
          : this.ambush.state === 'running'
            ? 'ambush'
            : this.claim.state === 'running'
              ? 'claim'
              : null,
    });
    this.clearWrecks(dt);

    // Lining up: the car is held on the grid while the lights run down.
    if (this.race.state === 'countdown') {
      this.speed = 0;
      this.race.update(dt, this, this.maxSpeed);
      return;
    }

    // Spinning the wheels on the spot (#360). Read before anything moves the
    // car this step, so "stopped" is the speed it arrived at.
    const spinning =
      input.up && input.down && !this.airborne && Math.abs(this.speed) < this.maxSpeed * BURNOUT_SPEED_FRAC;
    this.burnout = spinning ? this.burnout + dt : 0;
    // A burnout on a marker is the other way into the event, and only into the
    // event: the reset stays on confirm, which is a question a burnout does
    // not answer.
    const burnedIn =
      this.burnout >= BURNOUT_TIME &&
      (this.atRivalStart !== null || this.atStartLine !== null || this.atAmbush !== null);

    const rival = this.currentRival;
    // Ahead of everything else confirm can mean (#179). A car that has been
    // wedged for three seconds on a start line is a car whose driver is asking
    // to be unwedged, not one lining up for a race they cannot drive to.
    if (confirmPressed && this.canRecover) {
      this.recover();
    } else if (confirmPressed && this.canRetry) {
      this.runAgain();
    } else if (
      (confirmPressed || burnedIn) &&
      // Nor from under BUSTED, which would call the race off as it began.
      !this.busted &&
      this.race.state === 'idle' &&
      this.ambush.state === 'idle' &&
      // Not from under the water. The start line is beside the river, and a
      // car dunked within reach of it could be put on the grid mid-dunk: the
      // countdown ran over IN THE DRINK with the car two metres under and no
      // road beneath it.
      this.dunked <= 0
    ) {
      // A rival's line first: it is the one place that is theirs, and when it
      // sits near an ordinary start the rival is the one you came for (#419).
      const rivalStart = this.atRivalStart;
      const route = this.atStartLine;
      const spot = this.atAmbush;
      // Anywhere else, the event this car has on that route (M12): its own
      // name, and a field at its own difficulty.
      const event = route ? this.eventOn(route) : null;
      if (rivalStart && rival) {
        this.running = null;
        this.startRace(rivalStart, rival, true);
      } else if (route && event) {
        this.running = event;
        this.startRace(route, ordinaryPace(event.difficulty), false);
      }
      // An ambush asks nothing of the ladder. It is the pursuit, and the
      // pursuit is available to anyone who has earned a first bit of Rep.
      else if (spot) this.startAmbush(spot.level);
    }

    // Under the water: everything stops until they get a line on the car.
    // Before the bust check, because being dunked mid-pursuit is not a bust
    // and the pursuit is still running when you come back up.
    if (this.dunked > 0) {
      this.dunked -= dt;
      this.speed = 0;
      this.y = -DUNK_DEPTH;
      if (this.dunked <= 0) {
        this.dunked = 0;
        // `recover` puts the car on a road and sets its height with it; coming
        // up out of the water at zero first would be a step through the ground
        // wherever the bank is above sea level.
        this.recover();
      }
      if (this.withTraffic) {
        this.traffic.update(dt, this);
        // Off the haul road while it is raced (#397).
        this.trucks.standAside(this.race.route?.kind === 'sprint' && this.race.state !== 'idle');
        this.trucks.update(dt);
      }
      if (this.withPolice && (this.race.state === 'idle' || this.chasedRace)) {
        // The pursuit carries on while you are fished out, and so does its
        // clock: the card's time is how long they were after you (#354).
        if (this.police.state !== 'clear') this.tally.seconds += dt;
        this.police.update(dt, this, this.maxSpeed);
      }
      return;
    }

    // BUSTED freezes the world, holds the overlay, then clears the pursuit.
    if (this.busted) {
      this.bustHold -= dt;
      this.speed = 0;
      if (this.bustHold <= 0) {
        this.busted = false;
        this.police.reset();
      }
      // Whatever you were racing or running down, you are not now.
      this.race.abandon();
      this.claim.abandon();
      return;
    }

    // Relief (#255): how steep the ground is along the way the car is going,
    // and whether it is going light over a brow. Not on a jump or in the air,
    // which have a shape of their own (#307). Signed by the direction of
    // travel, so reversing up a hill is climbing it.
    const lie = this.airborne || this.ramp ? { grade: 0, bend: 0 } : this.lie();
    const travel = Math.sign(this.speed || 1);
    this.grade = lie.grade * travel;
    const crest = crestGrip(this.speed, lie.bend);
    // The cap follows the grade rather than jumping to it: see `SLOPE_EASE`.
    const hill = slopeSpeed(this.grade);
    this.hill += Math.max(-SLOPE_EASE * dt, Math.min(SLOPE_EASE * dt, hill - this.hill));

    // A road, just a worse one (#294): still `onRoad`, still short of the
    // off-road penalty in `settle`, just less grip and a lower top speed -
    // unless the tyres were made for it.
    // A railway's ballast is gravel (#489).
    const surface = this.onRoad?.surface === 'rail' ? 'gravel' : this.onRoad?.surface;
    const loose = this.offRoadTyres ? null : surface;
    const gripFrac = loose === 'dirt' ? DIRT_GRIP_FRAC : loose === 'gravel' ? GRAVEL_GRIP_FRAC : 1;
    const wetFrac = this.weather.wet > 0 ? this.weather.grip(underground(this.city, this, this.onRoad)) : 1;
    const speedFrac = loose === 'dirt' ? DIRT_SPEED_FRAC : loose === 'gravel' ? GRAVEL_SPEED_FRAC : 1;

    // Yaw is limited by grip rather than by the wheel: turning at rate w while
    // travelling at v costs v*w of lateral acceleration, so the faster the car
    // goes the wider it turns.
    const authority =
      Math.min(
        TURN_RATE,
        (this.grip * (1 - this.hurt * DAMAGE_GRIP_LOSS) * gripFrac * wetFrac) /
          Math.max(this.maxSpeed * 0.05, Math.abs(this.speed)),
      ) *
      (this.shredded > 0 ? SHRED_GRIP : 1) *
      crest;

    const charged = this.boosting ? this.nitro > 0 : this.nitro >= NITRO_MIN_ENGAGE;
    // Slowed for you after an ordinary finish, once (`FINISH_EASE_SPEED`).
    if (this.race.state !== 'finished' || this.race.ladder || this.speed <= FINISH_EASE_SPEED) {
      this.eased = this.race.state !== 'racing';
    }
    const easing = this.race.state === 'finished' && !this.eased;
    const boosting = !easing && input.nitro && charged && this.speed > this.maxSpeed * 0.15 && !this.airborne;
    this.boosting = boosting;
    this.nitro = boosting
      ? Math.max(0, this.nitro - dt * NITRO_DRAIN)
      : Math.min(1, this.nitro + dt * NITRO_RECHARGE);
    // The boost fades as the car approaches its top speed (#105): what it buys
    // is the way out of a corner, not another two per cent at the top end.
    const pace = Math.min(1, Math.abs(this.speed) / this.maxSpeed);
    // The pull fades as the car nears the top it is heading for (#14), the
    // boosted top while boosting, so nitrous still carries it past the normal
    // one.
    const top = boosting ? this.maxSpeed * this.nitroSpeed : this.maxSpeed;
    const reach = Math.max(0, 1 - (Math.abs(this.speed) / top) ** 2);
    const throttle =
      (boosting ? this.accel * (1 + (this.nitroAccel - 1) * (1 - pace * NITRO_TAPER)) : this.accel) *
      reach;

    const steer = steerOf(input);
    // Subtracted, not added. Heading rotates the car's forward from +z toward
    // +x, but a driver facing +z has their right hand pointing at -x - the
    // right-handed cross product of forward and up. Adding here steers the car
    // the opposite way from the one the wheel is turned, which is exactly how
    // it felt: A went right and D went left.
    // Nothing to steer or drive against in the air (#307): the wheels are
    // off the ground, so the car goes where the jump threw it.
    // Drifting (#351): a tap of the brake while steering at speed breaks the
    // back loose. The car turns past what its grip allows, and the way it is
    // going follows at its own rate; `DRIFT_ENABLED` has the rest.
    const brakeTapped = input.down && !this.prevBrake;
    this.prevBrake = input.down;
    if (this.drift && !this.airborne) {
      if (!this.drifting && brakeTapped && Math.abs(steer) >= DRIFT_STEER_MIN && this.speed > this.maxSpeed * DRIFT_MIN_SPEED) {
        this.drifting = true;
      }
      if (this.drifting && (this.speed < this.maxSpeed * DRIFT_MIN_SPEED * 0.6 || (steer === 0 && Math.abs(this.slip) < 0.05))) {
        this.drifting = false;
      }
    } else {
      this.drifting = false;
    }
    if (!this.airborne) {
      this.heading -= steer * authority * (this.drifting ? DRIFT_YAW : 1) * dt * Math.sign(this.speed || 1);
    }
    if (this.drifting) {
      const catchUp = DRIFT_CATCH * dt;
      this.travel += Math.max(-catchUp, Math.min(catchUp, this.slip));
      this.speed -= this.speed * DRIFT_SCRUB * Math.abs(this.slip) * dt;
    } else {
      this.travel = this.heading;
    }
    // No limit on heading any more. On a track the car could only ever be
    // pointed roughly along it; here it can be turned round, which is the
    // whole point of free roam.

    if (this.airborne) {
      // Held: no throttle, no brakes, no rolling resistance.
    } else if (this.burnout > 0) {
      // The wheels spin and the car stays where it is: the brake is holding it.
      this.speed = 0;
    } else if (easing) {
      this.speed = Math.max(0, accelerate(this.speed, this.braking, dt));
    } else if (input.up) {
      // A part throttle settles at a part of the top speed rather than getting
      // to all of it slowly: what is not being asked for is coasting, and more
      // of it the faster the car goes.
      const press = input.throttle ?? 1;
      const coast = Math.max(0, this.speed / this.maxSpeed) * this.decel;
      this.speed = accelerate(this.speed, throttle * press + coast * (1 - press), dt);
    } else if (input.down) {
      const press = input.brake ?? 1;
      // Never less than lifting off, or a light brake would be slower to stop.
      const coast = this.speed > 0 ? this.decel : 0;
      this.speed = accelerate(this.speed, this.braking * press + coast * (1 - press), dt);
    } else if (this.speed > 0) {
      this.speed = Math.max(0, accelerate(this.speed, this.decel, dt));
    } else if (this.speed < 0) {
      this.speed = Math.min(0, accelerate(this.speed, -this.decel, dt));
    }

    // Gravity along the road: a climb pulls the car back and a descent pushes
    // it on. A car standing on a hill stays standing - rolling away from a
    // standstill is realistic and not a thing anybody wants from this game.
    if (!this.airborne && Math.abs(this.speed) > SLOPE_HOLD) {
      this.speed -= travel * slopePull(this.grade) * dt;
    }

    // Shredded tyres cap the top speed under everything, nitrous included:
    // lighting the boost on four ruined tyres does not make them work.
    const topSpeed = Math.min(
      (boosting ? this.maxSpeed * this.nitroSpeed : this.maxSpeed) *
        (1 - this.hurt * DAMAGE_SPEED_LOSS) *
        speedFrac *
        this.hill,
      this.shredded > 0 ? this.maxSpeed * SHRED_SPEED_FRAC : Infinity,
    );
    if (this.speed > topSpeed) {
      this.speed = Math.max(topSpeed, this.speed - this.maxSpeed * NITRO_BLEED_FRAC * dt);
    } else if (this.speed < this.maxReverse) {
      this.speed = this.maxReverse;
    }

    this.move(dt);
    this.settle(dt);
    // After the move, so it reads where the car actually got to rather than
    // where it was aimed.
    this.watchProgress(dt, input);
    if (this.withTraffic) {
      this.traffic.update(dt, this);
      // Off the haul road while it is raced (#397).
      this.trucks.standAside(this.race.route?.kind === 'sprint' && this.race.state !== 'idle');
      this.trucks.update(dt);
    }
    // No pursuit during a speed run, and none from a patrol during any race:
    // the police in a race are the ones the race calls (#349). A ladder race
    // used to be police-free, on the worry that a race you have to win while
    // being rammed is a pursuit with a lap counter on it. ADR-0011 answers it
    // rather than dismissing it: at race pace the chase cannot keep up with a
    // clean car (`npm run pace`), so the pressure is what it puts on the route
    // and what it leaves for after the finish, not contact.
    if (this.raceChase >= 0 && this.race.state === 'racing') {
      this.raceChase -= dt;
      if (this.raceChase < 0) this.callRaceChase();
    }
    if (this.withPolice && (this.race.state === 'idle' || this.chasedRace)) {
      this.police.heatCeiling = this.race.state === 'racing' ? this.raceHeat : 1;
      this.police.paceLimit = this.race.state === 'racing' ? REFERENCE_TOP_SPEED * RACE_CHASE_PACE * this.race.terms.chase : Infinity;
      // What the pursuit has paid so far is what it has to lose (#178).
      // Recorded on the step it opens, before anything is earned in it.
      const wanted = this.police.state !== 'clear';
      if (!wanted) {
        this.repAtLarge = this.rep.total;
        this.tally = { seconds: 0, takedowns: 0, roadblocks: 0, peak: 1 };
      } else {
        this.tally.seconds += dt;
        this.tally.peak = Math.max(this.tally.peak, this.police.level);
      }
      this.police.update(dt, this, this.maxSpeed);
      if (this.police.busted && !this.busted) {
        // Busted mid-race is the race lost (#349), and then the pursuit's
        // stake on top, like any other bust.
        if (this.race.state === 'racing') {
          this.rep.award('raceLoss');
          this.countLoss(this.race.challenger);
          this.offerRetry(this.race.route, this.race.ladder);
        } else if (this.claim.state === 'running') {
          this.countLoss(this.claim.rival);
          this.offerRetry(this.rivalRoute, true);
        }
        this.raceChase = -1;
        this.busted = true;
        this.bustHold = CITY_BUST_HOLD;
        this.speed = 0;
        // The stake, taken. Everything this pursuit paid out - the seconds of
        // evading, the takedowns, the roadblocks, whatever was smashed on the
        // way past - goes back, and nothing beyond it does: a bust must not be
        // able to re-lock a rival that was already earned.
        this.bustCost = this.rep.forfeit(this.rep.total - this.repAtLarge);
        this.savedAt = -1;
        // Held through the BUSTED overlay, so the card is still there to read
        // once the world lets go of the car.
        this.endPursuit('busted', -this.bustCost, CITY_BUST_HOLD);
      }
      if (this.police.justEscaped) {
        this.escapedFlash = ESCAPED_FLASH;
        // Paid at the level the pursuit reached, so shaking a heat-six chase
        // is worth what it cost to survive one.
        this.rep.award('escape', this.peakLevel);
        this.escapes++;
        this.peakLevel = 1;
        this.endPursuit('escaped', this.rep.total - this.repAtLarge, 0);
      }
    }
    // After both have moved, so a contact is judged where the cars actually
    // are this step rather than where they were before one of them drove off.
    this.contacts();
    this.race.update(dt, this, this.maxSpeed);
    // The field's height, from the ground it is on: a body has to be at the
    // height it is drawn and hit at (#350).
    for (const car of this.race.field) {
      if (!car.out) car.y = surfaceAt(this.city, this.grid, car.x, car.z, car.y || this.y).y;
    }
    if (this.race.justFinished) this.settleRace();
    this.runnerMeetsPolice();
    this.claim.update(dt, this, this.maxSpeed);
    if (this.claim.justHit) {
      this.speed *= CLAIM_SHUNT_KEPT;
      this.crashFlash = 1;
    }
    if (this.claim.justEnded) this.settleClaim();
    this.earn(dt);
    this.aim(dt);
    this.persist(dt);
  }

  /** Close the pursuit's books, and put the card up (#354). */
  private endPursuit(outcome: PursuitSummary['outcome'], rep: number, hold: number): void {
    this.lastPursuit = {
      outcome,
      rep,
      seconds: this.tally.seconds,
      takedowns: this.tally.takedowns,
      roadblocks: this.tally.roadblocks,
      peakLevel: this.tally.peak,
    };
    this.cardLeft = PURSUIT_CARD_TIME + hold;
  }

  /** Spring the trap: stopped, surrounded, and already at heat (#92). */
  private startAmbush(level: number): void {
    this.speed = 0;
    this.escapedFlash = 0;
    this.police.ambush(this, level, AMBUSH_CARS, AMBUSH_RING);
    this.ambush.begin(level);
  }

  /** Pay for an ambush that has ended, one way or the other. */
  private settleAmbush(): void {
    // Out, but late (#358): the pursuit paid its own escape, and the event
    // pays nothing.
    if (this.ambush.state !== 'escaped' || !this.ambush.inTime) return;
    // By margin: the award at the buzzer, up to double for getting out at once.
    const margin = Math.max(0, this.ambush.target - this.ambush.elapsed) / this.ambush.target;
    this.rep.award('ambush', this.ambush.level, 1 + margin);
    this.savedAt = -1;
  }

  /** Line up for a race: a rival's when `ladder`, an ordinary one otherwise (#419). */
  private startRace(route: CityRoute, rival: Rival, ladder: boolean, again = false): void {
    const ease = ladder ? easeFor(this.difficulty, rival, this.losses) : 0;
    this.race.begin(route, rival, ladder, termsFor(this.difficulty, ease), again);
    this.retry = null;
    this.speed = 0;
    this.x = route.start.x;
    this.z = route.start.z;
    if (again) {
      // From anywhere, and in any state: the car goes back as it first lined up.
      this.y = this.gridY;
      this.falling = false;
      this.fallSpeed = 0;
      this.grounded();
      this.crashFlash = 0;
      this.shredded = 0;
      this.drifting = false;
      this.nitro = 1;
      this.aimAt(null);
    } else this.gridY = this.y;
    this.markProgress();
    // Facing the way it goes, whichever way you drove up: arriving from the
    // far side used to start you with your back to the first corner.
    this.heading = routeHeading(route, 0);
    this.travel = this.heading;
    for (const car of this.race.field) car.y = surfaceAt(this.city, this.grid, car.x, car.z, this.y).y;
    this.police.reset();
    this.traffic.clear(route.start, START_CLEAR);
    this.escapedFlash = 0;
    // Whatever the last go cost, this one starts in a car that drives as it
    // should: down to the marks that are only cosmetic (#95). Otherwise a race
    // lost is a slower car on the next grid, and losing makes you lose.
    if (ladder || again) this.damage = Math.min(this.damage, DAMAGE_FREE);
    // A ladder race brings the police (#349); a speed run is a question about
    // your own lap and stays yours.
    // An ordinary race is only chased if somebody sees it (#419).
    this.raceChase = ladder && route.kind === 'circuit' ? RACE_CHASE_DELAY : -1;
  }

  /**
   * Is the pursuit running through this race? Only a ladder circuit, and
   * through the finish: the chase outlives the race and carries into the
   * claim, as it does in the reference game (ADR-0011).
   */
  private get chasedRace(): boolean {
    return (
      this.race.ladder &&
      this.race.route?.kind === 'circuit' &&
      (this.race.state === 'racing' || this.race.state === 'finished')
    );
  }

  /** Call the chase a ladder race brings, at a level that rises with the rival. */
  private callRaceChase(): void {
    this.police.call(this, 'racing');
    this.police.heat = Math.max(this.police.heat, this.raceHeat);
  }

  /**
   * The heat a ladder race is run at: the middle of the level its rival calls,
   * and the most a pursuit climbs to on its own before the finish.
   */
  private get raceHeat(): number {
    const difficulty = this.race.challenger?.difficulty ?? 0;
    const called = Math.round(RACE_CHASE_LEVEL + RACE_CHASE_LEVEL_PER_DIFFICULTY * difficulty);
    const level = Math.max(1, Math.min(HEAT_LEVEL_COUNT, called + this.race.terms.heat));
    return (level - 0.5) / HEAT_LEVEL_COUNT;
  }

  /**
   * Pay for the race that just ended, and move the ladder if it was won.
   *
   * `beaten` is saved rather than derived, because the ladder is progress and
   * a reload must not put a rival back at the bottom of it.
   */
  private settleRace(): void {
    // What the race pays is the race's, not the pursuit's (#349): a bust later
    // in the same pursuit takes back what the pursuit paid, and a purse won
    // while being chased is not that.
    const before = this.rep.total;
    this.settleRaceResult();
    if (this.police.state !== 'clear') this.repAtLarge += this.rep.total - before;
  }

  private settleRaceResult(): void {
    const rival = this.race.challenger;
    const place = this.race.place;
    // A part for a good result, in the car that got it (#68). Second counts:
    // the point is to reward driving the car, not only winning in it. By
    // place, not position: a lost speed run's position is 1, because it has
    // nobody else in it, and it used to earn a part for that.
    if (place !== null && place <= 2) this.finds.earn(this.car.id);
    // The car's event list keeps its best (M12).
    if (this.running && place !== null) {
      const best = this.results.get(this.running.id);
      if (best === undefined || place < best) this.results.set(this.running.id, place);
    }
    // Paid by place (#357), from the purse the start line showed.
    const purse = racePurse(this.race.challenge?.difficulty ?? 0, this.race.isSpeedRun ? 'speedrun' : 'circuit');
    const paid = place !== null ? purse[place - 1] : undefined;
    if (this.race.won) {
      this.rep.award('raceWin', 1, purse[0] / REP_RACE_WIN);
      // Winning the race is the first half (#66). They run, and the ladder
      // does not move until the car is actually taken off them - unless it
      // was taken off them in the race (#350), and there is nothing to run in.
      if (rival && this.race.tookOut) this.claimCar(rival);
      else if (rival) this.startClaim(rival);
      this.savedAt = -1;
      return;
    }
    this.countLoss(rival);
    this.offerRetry(this.race.route, this.race.ladder);
    if (paid !== undefined && place !== null) {
      this.rep.award('racePlace', 1, paid / REP_RACE_WIN, `${ORDINAL[place]} PLACE`);
    } else {
      this.rep.award('raceLoss');
    }
    this.savedAt = -1; // force the next save, win or lose
  }

  /** They run for it, and the police come out for both of you. */
  private startClaim(rival: Rival): void {
    if (!this.claim.begin(rival, this, this.onRoad, this.race.terms)) return;
    // A ladder rival draws heat of their own. Running one down while being
    // chased yourself is the point of the second half.
    this.police.heat = Math.max(this.police.heat, CLAIM_HEAT);
  }

  /**
   * Pay for a claim that has ended.
   *
   * The ladder moves here and nowhere else in the city: beating them in the
   * race is a result, and taking the car is the thing that counts.
   */
  private settleClaim(): void {
    const rival = this.claim.rival;
    // What they took is worth keeping even when they get away.
    this.savedAt = -1;
    if (this.claim.state === 'lost') {
      this.countLoss(rival);
      this.offerRetry(this.rivalRoute, true);
    }
    if (this.claim.state !== 'won' || !rival) return;
    this.claimCar(rival);
  }

  /**
   * Another go at a race just lost: on one press for a while, and by the line
   * back to its start after that, unless they were already going somewhere.
   */
  private offerRetry(route: CityRoute | null, ladder: boolean): void {
    if (!route) return;
    this.retry = { route, ladder, left: RACE_RETRY_TIME };
    if (!this.marker) this.aimAt({ x: route.start.x, z: route.start.z, label: route.name });
  }

  /** Back on the grid of the race just lost. */
  private runAgain(): void {
    const retry = this.retry;
    if (!retry) return;
    const { route, ladder } = retry;
    const event = ladder ? null : this.eventOn(route);
    const rival = event ? ordinaryPace(event.difficulty) : this.currentRival;
    if (!rival) return;
    this.running = event;
    this.claim.abandon();
    this.startRace(route, rival, ladder, true);
  }

  /** Another go that ended without the car, whichever half of it was lost. */
  private countLoss(rival: Rival | null): void {
    if (!rival) return;
    const before = this.losses?.rank === rival.rank ? this.losses.count : 0;
    this.losses = { rank: rival.rank, count: before + 1 };
  }

  /** The car is yours and the ladder moves: the end of a ladder fight. */
  private claimCar(rival: Rival): void {
    this.beaten = Math.min(RIVALS.length, this.beaten + 1);
    this.losses = null;
    this.rep.award('claim', this.level);
    this.finds.claim(rival.carId);
    this.savedAt = -1;
    this.oweFinale();
  }

  /** The end card, once the ladder is cleared and until it has been read. */
  private oweFinale(): void {
    if (this.beaten >= RIVALS.length && !this.story.seen.has(FINALE_SEEN)) this.finale.owe();
  }

  /** What the end card counts, all of it from what is saved. */
  get finaleTotals(): FinaleTotals {
    const { smashed, billboards, clockedCount, cameras } = this.collectibles;
    return {
      rivals: RIVALS.length,
      rep: Math.round(this.rep.total),
      cars: [this.finds.owned.size, CARS.length],
      boards: [smashed.size, billboards.length],
      cameras: [clockedCount, cameras.length],
      routes: [this.routesWon(), this.city.routes.length],
    };
  }

  /**
   * Routes won in any car. Every car has its own event on every route, and
   * the whole of that is hundreds: true, and no way to tell somebody who has just
   * finished what is left.
   */
  private routesWon(): number {
    const won = new Set<CityRoute>();
    for (const car of CARS) {
      for (const event of eventsFor(car, this.city.routes)) {
        if (this.results.get(event.id) === 1) won.add(event.route);
      }
    }
    return won.size;
  }

  /**
   * What the last step was worth (#64).
   *
   * The two awards that are not events: threading traffic, and simply still
   * being at large. Everything else is paid where it happens, because a
   * takedown knows it is a takedown and this does not.
   */
  private earn(dt: number): void {
    this.repairs();
    this.breakThings();
    this.nearMisses();
    this.risks(dt);
    this.milestoneCheck();
    this.speeding(dt);
    const smashed = this.collectibles.smashed.size;
    this.collectibles.update(
      dt,
      this,
      // Measured against the reference car, not this one, so a camera reads
      // the same speed whatever you turned up in.
      Math.abs(this.speed) / REFERENCE_TOP_SPEED,
      this.rep,
      this.level,
    );
    // Asked afterwards rather than reported by the collection, which knows
    // nothing about the pursuit and should carry on not knowing (#93).
    if (this.collectibles.smashed.size > smashed) this.police.witness(this, 'damage');

    const swapped = this.finds.update(dt, this, this.rep, this.level);
    if (swapped) this.drive(swapped);

    if (this.police.state !== 'pursuit') {
      this.pursuitRep = 0;
      return;
    }
    // What the escape is worth is what the pursuit *got to*, not what is left
    // of the heat by the time the search gives up - which is nearly nothing,
    // because a cooldown is heat decaying for half a minute.
    this.peakLevel = Math.max(this.peakLevel, this.police.level);

    // Surviving a pursuit pays by the second, but it is *shown* every few
    // seconds. A popup per frame is not feedback, it is a wall.
    this.pursuitRep += dt;
    if (this.pursuitRep < REP_PURSUIT_TICK) return;
    this.rep.award('pursuit', this.level, REP_PURSUIT_PER_SECOND * this.pursuitRep);
    this.pursuitRep = 0;
  }

  /**
   * Did we drive into them, or did they drive into us (#177)?
   *
   * `impactDamage` cannot answer this: it takes the closing speed between two
   * cars, so a patrol rear-ending a car parked at the kerb reads exactly like
   * that car reversing into the patrol. Being hit is not a provocation, and
   * without this a police car that fails to stop in time starts a pursuit for
   * a player who was not moving.
   */
  private droveInto(other: { x: number; z: number }): boolean {
    const dx = other.x - this.x;
    const dz = other.z - this.z;
    const gap = Math.hypot(dx, dz);
    if (gap < 1e-6) return false;
    const closing = ((Math.sin(this.heading) * dx + Math.cos(this.heading) * dz) / gap) * this.speed;
    return closing > this.maxSpeed * TAKEDOWN_MIN_CLOSING;
  }

  /**
   * Driving far too fast in front of somebody who cares (#177).
   *
   * Against the limit on the road under the car rather than against the car's
   * own top speed, so the interstate is a place you can use it and a downtown
   * street is not. Only on a road at all: open ground caps you at a quarter of
   * top speed anyway, and cutting across a car park is not a traffic offence.
   *
   * The clock is what keeps it from firing on a blip, and it only runs while a
   * unit has the car in view: `SPEEDING_TIME` is seconds of speeding *seen*,
   * not seconds of speeding with a glance at the end. It used to run out of
   * sight too, so a patrol that caught a frame of you as it filled started a
   * pursuit. Out of view it restarts, like slowing down or leaving the road:
   * what they take an interest in is a car they watched do it.
   */
  private speeding(dt: number): void {
    if (!this.onRoad) {
      this.overLimit = 0;
      return;
    }
    if (Math.abs(this.speed) < this.onRoad.speed * SPEEDING_OVER) {
      this.overLimit = 0;
      return;
    }
    if (!this.police.watching(this)) {
      this.overLimit = 0;
      return;
    }
    this.overLimit += dt;
    if (this.overLimit < SPEEDING_TIME) return;
    this.overLimit = 0;
    this.police.witness(this, 'speeding');
  }

  /**
   * Passing close to a car at speed, once per car.
   *
   * Once is the whole difficulty here. Without the record of who has already
   * been passed, sitting alongside a car in traffic pays out every frame, and
   * the highest-scoring thing in the game is not moving.
   */
  private nearMisses(): void {
    if (Math.abs(this.speed) < this.maxSpeed * REP_NEAR_MISS_SPEED) return;

    for (const car of this.traffic.cars) {
      if (this.grazed.has(car)) continue;
      if (Math.abs(car.y - this.y) > CAR_RADIUS * 2) continue;
      const gap = Math.hypot(car.x - this.x, car.z - this.z);
      // Close, but not *touching*: hitting somebody is not a near miss, and
      // paying for both would make the collision the better outcome.
      if (gap > REP_NEAR_MISS_RANGE || gap < CAR_RADIUS * 2.2) continue;
      this.grazed.add(car);
      this.rep.award('nearMiss', this.level);
      this.refill('nearMiss', NITRO_FROM_NEAR_MISS, 1);
    }
  }

  /**
   * The stretches of dangerous driving that refill the nitrous (#351): time
   * in the air, on the wrong side of the road, and tucked in behind a car.
   * The near miss, the fourth, is counted where it is scored.
   */
  private risks(dt: number): void {
    this.nitroCounters.step(dt);
    if (this.airborne) {
      this.refill('air', NITRO_FROM_AIR * dt, dt);
      return;
    }
    if (Math.abs(this.speed) < this.maxSpeed * NITRO_RISK_SPEED) return;
    if (this.drifting && Math.abs(this.slip) > DRIFT_MIN_SLIP) this.refill('drift', NITRO_FROM_DRIFT * dt, dt);

    const road = this.onRoad;
    if (road && road.class !== 'ramp') {
      const a = this.city.nodes[road.a].pos;
      const b = this.city.nodes[road.b].pos;
      const heading = this.speed >= 0 ? this.heading : this.heading + Math.PI;
      if (leftOfCentre(a, b, this, heading) > NITRO_ONCOMING_MARGIN) {
        this.refill('oncoming', NITRO_FROM_ONCOMING * dt, dt);
      }
    }

    // Close behind a car going the same way, and in line with it. Traffic
    // only: sitting on a cruiser's bumper is a pursuit, not a slipstream.
    const fx = Math.sin(this.heading);
    const fz = Math.cos(this.heading);
    for (const car of this.traffic.cars) {
      if (Math.abs(car.y - this.y) > CAR_RADIUS * 2) continue;
      const dx = car.x - this.x;
      const dz = car.z - this.z;
      const ahead = dx * fx + dz * fz;
      if (ahead <= CAR_RADIUS * 2 || ahead > NITRO_SLIPSTREAM_RANGE) continue;
      if (Math.abs(dx * fz - dz * fx) > CAR_RADIUS * 1.5) continue;
      if (Math.cos(car.heading - this.heading) < 0.8) continue;
      this.refill('slipstream', NITRO_FROM_SLIPSTREAM * dt, dt);
      return;
    }
  }

  /**
   * Pay any milestone just reached (#353), once. Checked every step, which is
   * cheap - a couple of dozen comparisons - and means a milestone lands on the
   * step that earned it rather than on some later tick.
   */
  private milestoneCheck(): void {
    let gates = 0;
    for (const thing of this.city.breakables) if (thing.kind === 'gate' && this.broken.has(thing.id)) gates++;
    const reached = newlyReached(
      {
        cameras: this.collectibles.clocked.size,
        billboards: this.collectibles.smashed.size,
        gates,
        escapes: this.escapes,
        beaten: this.beaten,
        driven: this.driven,
      },
      this.milestones,
    );
    for (const milestone of reached) {
      this.milestones.add(milestone.id);
      this.rep.award('milestone', 1, milestone.rep, milestone.label);
      this.savedAt = -1;
    }
  }

  /** Charge from driving dangerously, and the counter that says so. */
  private refill(source: NitroSource, charge: number, count: number): void {
    this.nitro = Math.min(1, this.nitro + charge);
    this.nitroCounters.add(source, count);
  }

  /**
   * How much of the damage is actually costing you anything.
   *
   * The first fifth is cosmetic: a scraped car should still drive like a car,
   * and a model where the very first shunt makes the car worse turns every
   * pursuit into a slow spiral from the opening contact.
   */
  private get hurt(): number {
    return Math.max(0, (this.damage - DAMAGE_FREE) / (1 - DAMAGE_FREE));
  }

  /** Take some, and never more than a whole car's worth. */
  /**
   * Take a hit, at most one every `DAMAGE_HIT_GAP`.
   *
   * Per impact rather than per step, and that distinction is the whole of it.
   * `move` reverts the car out of a building and reverses its speed, so a car
   * held against a wall hits it again on the very next step - and was charged
   * again, sixty times a second. Grinding along a building at 40 km/h cost
   * more than driving into one flat out, and every driver from beginner to
   * perfect finished every lap at 100% damage, which left the whole model
   * with no range to work in.
   */
  private takeDamage(amount: number): void {
    if (this.sinceHurt < DAMAGE_HIT_GAP) return;
    this.sinceHurt = 0;
    this.damage = Math.max(0, Math.min(1, this.damage + amount));
  }

  /**
   * Bring something down, and take whoever is behind you with it (#57).
   *
   * This is the counterplay the pursuit was missing. Spike strips, roadblocks
   * and Enforcers are all things the police do to you; this is the one thing
   * the *city* does to them, and it turns knowing the map into an advantage
   * rather than a convenience.
   *
   * It gives rather than stops: you come out the far side barely slower, which
   * is what makes it worth aiming at while being chased instead of a wall with
   * a different texture.
   */
  private breakThings(): void {
    if (Math.abs(this.speed) < this.maxSpeed * BREAKER_MIN_SPEED) return;

    for (const thing of this.city.breakables) {
      if (this.broken.has(thing.id)) continue;
      if (Math.abs(thing.y - this.y) > CAR_RADIUS * 4) continue;
      if (Math.hypot(thing.at.x - this.x, thing.at.z - this.z) > BREAKER_RANGE + thing.half) {
        continue;
      }

      this.broken.add(thing.id);
      this.speed *= BREAKER_SPEED_KEPT;
      this.takeDamage(BREAKER_DAMAGE);
      this.crashFlash = 1;
      this.rep.award('breaker', this.level);
      // Property damage is noticed - if there is anybody there to notice it
      // (#177). Bringing a gate down on an empty street is free; doing it in
      // front of a patrol is how a quiet drive stops being one.
      this.police.witness(this, 'damage', BREAKER_HEAT);
      this.bury(thing);
      return;
    }
  }

  /**
   * Whatever came down lands on whoever was close behind.
   *
   * Measured from the thing rather than from the car, because the debris is
   * where the gate was: driving through one and *then* being caught by a cop
   * at the same spot is the mechanic working, not a bug.
   */
  private bury(thing: { at: { x: number; z: number }; y: number }): void {
    for (let i = this.police.cops.length - 1; i >= 0; i--) {
      const cop = this.police.cops[i];
      if (Math.abs(cop.y - thing.y) > CAR_RADIUS * 4) continue;
      const gap = Math.hypot(cop.x - thing.at.x, cop.z - thing.at.z);
      if (gap > BREAKER_BLAST) continue;

      // Scaled by how close they were: right behind you and it is over, at the
      // edge of it and they come out damaged and still driving.
      cop.damage = Math.min(1, cop.damage + BREAKER_BLAST_DAMAGE * (1 - gap / BREAKER_BLAST));
      if (cop.damage < 1) continue;
      const unit = COP_UNITS[cop.kind];
      this.police.remove(cop);
      this.wreck(cop, unit.colour, unit.scale, true);
    }

    // The wreckage itself, left where it fell and solid like any other.
    this.wrecks.push({
      x: thing.at.x,
      y: thing.y,
      z: thing.at.z,
      heading: this.heading,
      colour: '#6b5a44',
      scale: 0.9,
      police: false,
      roll: this.rng.range(-0.9, 0.9),
      age: WRECK_LINGER - BREAKER_DEBRIS,
      debris: true,
    });
  }

  /**
   * Drive through a repair shop (#95).
   *
   * No menu and no stopping. Doing it during a *search* also ends the search:
   * a car that goes in beaten up and comes out straight is not the car they
   * are looking for. It does nothing while they still have eyes on you, which
   * is what makes it a decision about when to take the run rather than a
   * button that cancels the pursuit.
   */
  private repairs(): void {
    for (const shop of this.city.repairs) {
      if (Math.abs(shop.y - this.y) > CAR_RADIUS * 4) continue;
      if (Math.hypot(shop.at.x - this.x, shop.at.z - this.z) > REPAIR_RANGE) continue;
      if (this.damage === 0 && this.police.state !== 'cooldown') return;

      this.damage = 0;
      this.repairFlash = REPAIR_FLASH;
      if (this.police.state === 'cooldown') {
        // The other half of "not the car they are looking for" (#338): it
        // comes out a different colour, and the radio hears about it.
        this.respray();
        this.police.giveUp();
      }
      return;
    }
  }

  /**
   * A new colour, from the roster's own palette and never the one it had.
   *
   * Chosen off the sim's seeded stream, so a scripted drive repaints the same
   * way twice, and from colours a player has already seen on a car rather
   * than any colour at all: a respray is a paint shop, not a random number.
   */
  private respray(): void {
    const was = colourName(this.paint);
    const options = [...new Set(CARS.map((car) => car.colour))].filter((c) => colourName(c) !== was);
    if (options.length === 0) return;
    this.resprays.set(this.car.id, this.rng.pick(options));
    this.savedAt = -1;
  }

  /** The heat level everything is scored at: 1 when nothing is chasing you. */
  private get level(): number {
    return this.police.state === 'pursuit' ? this.police.level : 1;
  }

  /** Write the total out now and then, rather than on every award. */
  private persist(dt: number): void {
    this.sinceSave += dt;
    if (this.sinceSave < REP_SAVE_INTERVAL) return;
    this.sinceSave = 0;
    if (this.rep.total === this.savedAt) return;
    this.save();
  }

  /**
   * Write everything out now. The timer in `persist` is enough while driving;
   * this is for the moments a player is likely to leave from, like a pause or
   * the tab being hidden.
   */
  save(): void {
    this.savedAt = this.rep.total;
    saveProgress({
      ...loadProgress(),
      rep: this.rep.total,
      smashed: [...this.collectibles.smashed],
      known: [...this.collectibles.known],
      clocked: [...this.collectibles.clocked],
      cars: [...this.finds.owned],
      car: this.car.id,
      parts: this.finds.partsSave,
      fitted: this.finds.fittedSave,
      paint: [...this.resprays],
      milestones: [...this.milestones],
      events: [...this.results],
      story: [...this.story.seen],
      lessons: [...this.lessons.done],
      beaten: this.beaten,
      hurt: this.claim.hurt ? [this.claim.hurt.rank, this.claim.hurt.damage] : null,
      losses: this.losses ? [this.losses.rank, this.losses.count] : null,
    });
  }

  /**
   * Hitting other cars: a shunt, damage, and sometimes a takedown (#94).
   *
   * One loop over everything solid rather than one per kind, because a hit is
   * a hit: the only differences are how tough the thing is, whether wrecking
   * it counts for anything, and what has to be told about it afterwards.
   *
   * A car is still shoved down its own road rather than sideways off it -
   * traffic lives on the graph, and a car knocked off the graph has nowhere to
   * be. What is new is that the shove is now recorded, so a car shoved hard
   * enough stops being a car and becomes a wreck.
   */
  private contacts(): void {
    this.spikes();
    if (this.roadblock()) return;

    // Wrecks first: they are already dead, so they only cost you speed. A
    // wreck you can drive through is a strange reward for having made it.
    for (const wreck of this.wrecks) {
      const touch = touching(this, wreck);
      // The debris of something you just drove through is not a wall in front
      // of you. It comes down while the car is still short of it - within
      // `BREAKER_RANGE` of its edge, and a gate across a road is twenty metres
      // wide - so it used to land in the car's path and hold it there for the
      // whole of `BREAKER_DEBRIS`: measured, a lap of the Marrow Field Run
      // (#311) spent fourteen seconds pinned at its two gates. It lets you
      // through once, and is solid from the moment you are out the far side.
      if (wreck.debris) {
        if (touch) {
          wreck.entered = true;
          continue;
        }
        if (wreck.entered) wreck.debris = false;
        continue;
      }
      if (!touch) continue;
      this.speed *= SHUNT_SPEED_KEPT;
      this.crashFlash = 1;
      return;
    }

    // The race field (#350): bodies now, not ghosts on a line. A hit is priced
    // through `impact.ts` like any other, against a ladder car's toughness,
    // with a share back to you; theirs loses pace for a moment and is shoved
    // on along its line, so the two separate as a shunted car does.
    for (const car of this.fieldBodies ? this.race.field : []) {
      if (car.out || !touching(this, car)) continue;
      // Only a car you drove into. They run a fixed line and cannot steer
      // round you, so one catching you from behind - the whole grid, at the
      // start - passes as it always has rather than shunting you off yours.
      if (!this.droveInto(car)) continue;
      const body = { ...car, road: this.onRoad ?? this.city.roads[0], t: 0, forward: true };
      const hurt = impactDamage(this, body, this.maxSpeed, this.grid, CLAIM_TOUGHNESS);
      // By how square it is: a brush along a wing in passing is not a shunt.
      const square = noseOn(this, car) ** 2;
      this.speed *= 1 - (1 - SHUNT_SPEED_KEPT) * square;
      this.takeDamage(impactDamage(this, body, this.maxSpeed, null, CLAIM_TOUGHNESS) * DAMAGE_SHARE);
      this.crashFlash = 1;
      car.damage = Math.min(1, car.damage + hurt);
      car.shaken = FIELD_SHAKEN_TIME;
      car.dist += CAR_RADIUS * 2;
      if (car.damage >= WRECKED) this.takeDownRival(car);
      return;
    }

    for (const car of this.traffic.cars) {
      if (!touching(this, car)) continue;
      const hurt = impactDamage(this, car, this.maxSpeed, this.grid);
      this.hit(car, hurt, impactDamage(this, car, this.maxSpeed, null), SHUNT_SPEED_KEPT);
      // Ploughing into somebody in front of a patrol car is the most ordinary
      // way there is to acquire a pursuit (#177). Only a hit you drove into,
      // though: `impactDamage` is zero below a real closing speed, and being
      // gently nudged from behind is not something you did.
      if (hurt > 0 && this.droveInto(car)) this.police.witness(this, 'crashed');
      if (car.damage >= WRECKED) {
        this.traffic.remove(car);
        this.wreck(car, car.colour, 1, false);
      }
      return;
    }

    // A haul truck is a wall (#330), not a shunt: it takes nothing from the
    // hit and the car takes a good deal more than a civilian car would cost it,
    // and nearly all its speed.
    for (const truck of this.trucks.cars) {
      if (Math.abs(this.y - truck.y) > CAR_RADIUS * 2) continue;
      // Against its body as drawn, turned the way it is driving, not the circle
      // round it: a car tucked in at the edge of a quarry road goes past.
      const dx = this.x - truck.x;
      const dz = this.z - truck.z;
      const along = dx * Math.sin(truck.heading) + dz * Math.cos(truck.heading);
      const across = dx * Math.cos(truck.heading) - dz * Math.sin(truck.heading);
      if (Math.abs(across) >= TRUCK_HALF_WIDTH + CAR_RADIUS || Math.abs(along) >= TRUCK_HALF_LENGTH + CAR_RADIUS) continue;
      // Priced on the speed you hit it at, so before the speed is taken.
      this.takeDamage(impactDamage(this, truck, this.maxSpeed, null) * TRUCK_HURT);
      this.speed *= TRUCK_SPEED_KEPT;
      this.crashFlash = 1;
      truck.speed *= 0.3;
      return;
    }

    for (const cop of this.police.cops) {
      if (!touching(this, cop)) continue;
      const unit = COP_UNITS[cop.kind];
      // An Enforcer is here to end the pursuit in one hit, so it hits far
      // harder than a cruiser and takes far more to put out. Taking one down
      // is meant to be a thing you did on purpose, not a thing you drove into.
      const enforcer = cop.role === 'enforcer';
      const toughness = enforcer ? unit.scale * ENFORCER_TOUGHNESS : unit.scale;
      const hurt = impactDamage(this, cop, this.maxSpeed, this.grid, toughness);
      const mine = this.droveInto(cop);
      // By how square it is, or stepping round an Enforcer late enough to
      // brush its wing stops you as dead as meeting it nose to nose.
      const kept = enforcer ? ENFORCER_SPEED_KEPT : mine ? SHUNT_SPEED_KEPT : REAR_SHUNT_KEPT;
      this.hit(
        cop,
        hurt,
        impactDamage(this, cop, this.maxSpeed, null, toughness),
        1 - (1 - kept) * noseOn(this, cop) ** 2,
        mine || enforcer,
      );
      // Hitting the police needs no witness: they were there (#177). What it
      // does *not* do is add heat every step of contact - that is what the
      // takedown is for, and a flat bump per frame saturates the whole curve
      // in three seconds of grinding along a wing.
      if (hurt > 0 && this.droveInto(cop)) this.police.rammed(this);
      if (cop.damage >= WRECKED) {
        this.police.remove(cop);
        this.wreck(cop, unit.colour, unit.scale, true);
      }
      return;
    }
  }

  /**
   * Going through a roadblock (#59).
   *
   * The barrier is a line with a hole in it rather than a row of circles,
   * because a wall built from circles has gaps between the circles and a
   * barrier you can slip through by accident is worse than no barrier.
   *
   * Hitting one is heavy but it is not a dead stop: you come out the far side
   * doing very little, which is the worst place to be with cops behind you.
   * Threading the gap is what the gap is for.
   */
  private roadblock(): boolean {
    for (const block of this.police.roadblocks) {
      const along = intoBlock(block, this);
      if (along === null) continue;

      this.speed *= ROADBLOCK_SPEED_KEPT;
      this.takeDamage(DAMAGE_ROADBLOCK);
      this.crashFlash = 1;
      this.scatter(block, along);
      this.police.breach(block);
      this.rep.award('roadblock', this.level);
      this.tally.roadblocks++;
      return true;
    }
    return false;
  }

  /**
   * Running over a spike strip (#60).
   *
   * Deliberately not a collision. Nothing about the car's motion changes on
   * the step it happens, which is what makes it read as tyres rather than as
   * a wall: what changes is the next several seconds of driving.
   */
  private spikes(): void {
    for (const strip of this.police.spikes) {
      if (!overStrip(strip, this)) continue;

      this.shredded = SHRED_TIME * (this.reinflating ? SHRED_REINFLATE : 1);
      this.police.shred(strip);
      return;
    }
  }

  /**
   * The rival you are running down meets the police too (#341).
   *
   * In the reference game the runner goes into the race's own roadblock and is
   * wrecked, fifteen seconds after the finish. The police are not after it -
   * they are after you - but a car fleeing down the road they have closed is
   * caught in it the same way you would be, and that turns the pursuit into a
   * tool in the ladder fight rather than only an obstacle to it.
   *
   * A roadblock costs it what running into a parked car head-on at its speed
   * costs anyone, through `impact.ts`, and a wreck there is the takedown: the
   * claim sees the damage on its next step and the car is yours. A spike strip
   * slows it the way it slows you.
   */
  private runnerMeetsPolice(): void {
    const runner = this.claim.runner;
    if (!runner || this.claim.state !== 'running') return;
    for (const block of this.police.roadblocks) {
      const along = intoBlock(block, runner);
      if (along === null) continue;
      // The parked car it ran into: dead ahead of it, standing still.
      const parked = {
        x: runner.x + Math.sin(runner.heading) * CAR_RADIUS,
        z: runner.z + Math.cos(runner.heading) * CAR_RADIUS,
        y: runner.y,
        heading: runner.heading,
        speed: 0,
      };
      const hurt = impactDamage(runner, { ...runner, ...parked, damage: 0 }, this.maxSpeed, null, CLAIM_TOUGHNESS);
      runner.damage = Math.min(1, runner.damage + hurt);
      this.scatter(block, along);
      this.police.breach(block);
      break;
    }
    for (const strip of this.police.spikes) {
      if (!overStrip(strip, runner)) continue;
      runner.shredded = SHRED_TIME;
      this.police.shred(strip);
      break;
    }
  }

  /**
   * Throw the barrier apart where it was hit.
   *
   * The cars become wrecks like any other, but shoved aside rather than left
   * where they were parked: the player is standing in that spot, and a wreck
   * dropped on top of them would be hit again on the very next step.
   *
   * They pay no takedown. Going through a parked car is not taking anyone
   * down, and what it should actually be worth is Rep, which is #64.
   */
  private scatter(block: Roadblock, at: number): void {
    for (const car of block.cars) {
      const offset = (car.x - block.x) * block.ax + (car.z - block.z) * block.az;
      const away = Math.sign(offset - at) || 1;
      this.wrecks.push({
        x: car.x + block.ax * away * ROADBLOCK_SCATTER,
        y: car.y,
        z: car.z + block.az * away * ROADBLOCK_SCATTER,
        heading: car.heading,
        colour: COP_UNITS[car.kind].colour,
        scale: COP_UNITS[car.kind].scale,
        police: true,
        roll: this.rng.range(-0.7, 0.7),
        age: 0,
      });
    }
  }

  /**
   * Bleed both cars, shove theirs along its road, and record the damage.
   *
   * `mine` is the same impact computed *without* the wall behind them, and it
   * is not the same number as `damage`. `impactDamage` multiplies by
   * `TAKEDOWN_PINNED_MULT` when the other car has nowhere to go, which is why
   * putting somebody into scenery wrecks them - and taking a share of that
   * multiplied figure meant the wall behind *their* car hurt *you*, at up to
   * 0.4 x 2.4 of the impact. Measured, a 22% closing shunt on a pinned car
   * cost the player 29% of their own. Ramming is supposed to favour the
   * rammer; this is what makes it do so.
   */
  private hit(car: GraphCar, damage: number, mine: number, speedKept: number, shoved = true): void {
    this.speed *= speedKept;
    // A share of what you dealt comes back. Ramming favours the rammer, which
    // is what makes a takedown a thing worth doing rather than a trade.
    this.takeDamage(mine * DAMAGE_SHARE);
    this.crashFlash = 1;
    car.damage = Math.min(1, car.damage + damage);
    car.speed *= 0.4;
    // Not one that ran into you: shoved on along its road it came through the
    // car it had hit and stopped dead in front of it.
    if (shoved) car.t = Math.min(1, car.t + (CAR_RADIUS * 2) / Math.max(1, car.road.length));
  }

  /**
   * A car in the race field taken down (#350): the reference's SLAM TAKEDOWN.
   * It pays and gets the cut like a police takedown, because it is one you
   * did on purpose, and it leaves the race. If it was the rival being
   * challenged, the race is won there and then - and their car is wrecked, so
   * there is no running for it: it is claimed on the spot.
   */
  private takeDownRival(car: RaceRival): void {
    this.wrecks.push({
      x: car.x,
      y: car.y,
      z: car.z,
      heading: car.heading,
      colour: car.rival.color,
      scale: 1,
      police: false,
      roll: this.rng.range(-0.5, 0.5),
      age: 0,
    });
    this.takedowns++;
    this.rep.award('takedown', this.level);
    this.takedownFlash = TAKEDOWN_FLASH;
    this.lastTakedown = { x: car.x, y: car.y, z: car.z };
    this.race.takeDown(car);
    // Settled here rather than left to `justFinished`: the race's own update,
    // which runs after the contacts, clears it before anything reads it.
    if (this.race.justFinished) this.settleRace();
  }

  /**
   * Take a car out of play and leave the husk in the street.
   *
   * Only the police count as takedowns, and only they get the cut. Wrecking
   * traffic is something that happens to you at 300 km/h rather than something
   * you did, and a slow-motion camera every time you plough into a hatchback
   * would make the road impossible to read.
   */
  private wreck(car: GraphCar, colour: string, scale: number, police: boolean): void {
    this.wrecks.push({
      x: car.x,
      y: car.y,
      z: car.z,
      heading: car.heading,
      colour,
      scale,
      police,
      roll: this.rng.range(-0.5, 0.5),
      age: 0,
    });

    if (!police) {
      this.rep.award('wreck', this.level);
      return;
    }
    this.takedowns++;
    this.tally.takedowns++;
    this.rep.award('takedown', this.level);
    this.takedownFlash = TAKEDOWN_FLASH;
    this.lastTakedown = { x: car.x, y: car.y, z: car.z };
    // A takedown is not free: it costs speed, and it makes them angrier. The
    // alternative is a pursuit you clear by driving through it.
    this.speed *= TAKEDOWN_SPEED_KEPT;
    this.police.provoke(TAKEDOWN_HEAT);
  }

  /** Wrecks are towed away eventually, or the city fills up with them. */
  private clearWrecks(dt: number): void {
    for (let i = this.wrecks.length - 1; i >= 0; i--) {
      this.wrecks[i].age += dt;
      if (this.wrecks[i].age > WRECK_LINGER) this.wrecks.splice(i, 1);
    }
  }

  /** Travel along the heading, then answer for whatever that ran into. */
  private move(dt: number): void {
    const wasX = this.x;
    const wasZ = this.z;

    // Along the way the car is going, which is the heading unless it is
    // sliding (#351).
    this.x += Math.sin(this.travel) * this.speed * dt;
    this.z += Math.cos(this.travel) * this.speed * dt;

    if (this.hitsBuilding()) {
      // Back out of it rather than resolving the overlap: a car that has stopped
      // against a wall must not be pushed through it by the next step.
      this.x = wasX;
      this.z = wasZ;
      this.takeDamage((Math.abs(this.speed) / this.maxSpeed) * DAMAGE_PER_WALL);
      this.speed *= -HIT_SPEED_KEPT;
      this.crashFlash = 1;
      return;
    }

    // The map ends at the coast and the sea is not a place: driving off the
    // edge is still a wall, because there is nothing out there to fish you
    // out of.
    if (this.outOfBounds()) {
      this.x = wasX;
      this.z = wasZ;
      this.speed = 0;
      return;
    }

    // The river is a place. In you go.
    if (this.afloat()) this.dunk();
  }

  /**
   * In the water, and out of it again.
   *
   * The river used to be an invisible wall - the car was reverted and stopped
   * dead the moment it touched water, which is the one thing in the city that
   * behaved like a level boundary rather than like a city. Now it takes you:
   * the car goes under, everything stops for `DUNK_HOLD`, and it is put back
   * on the nearest road facing the way it was going.
   *
   * The same landing as being stuck (#179), and deliberately the same code:
   * "put this car somewhere it can drive from" is one question, and a river
   * and a wedged corner are two ways of asking it. What is different is that
   * this one costs - damage, all of your speed, and a couple of seconds - and
   * that it is not offered, it just happens.
   */
  private dunk(): void {
    if (this.dunked > 0) return;
    this.dunked = DUNK_HOLD;
    this.speed = 0;
    this.crashFlash = 1;
    this.takeDamage(DUNK_DAMAGE);
  }

  /**
   * Over water with nothing under the wheels.
   *
   * A bridge or a viaduct counts as something under the wheels, which is the
   * whole reason the surface lookup takes a height: the deck crossing the river
   * is drivable and the river beside it is not.
   */
  private afloat(): boolean {
    // Over the water is not in it: a jump can clear a creek (#307), and one
    // that does not is caught by the landing, which comes down on the bed.
    //
    // Nor is a car just off the end of a jump: it takes off in `settle`, after
    // this, so on the step it passes a lip that stands over the water - the
    // Pier Jump's (#410) - it is not airborne yet and has no road under it.
    // Asked here, that step was a dunk, or not, by where the step happened to
    // fall.
    if (this.airborne || this.ramp) return false;
    // Or on land that is drawn as sea (#403): below `SEA_SHEET`, off the road,
    // the car is under the surface the player can see.
    const sea = groundAt(this.city.terrain, this.x, this.z) < SEA_SHEET;
    if (!sea && !inWater(this.city, this.x, this.z)) return false;
    return surfaceAt(this.city, this.grid, this.x, this.z, this.y).road === null;
  }

  /**
   * Follow the surface: ride the road you are on, drop off the edge of one you
   * are not, and bleed speed over open ground.
   */
  private settle(dt: number): void {
    if (this.airborne) {
      this.fly(dt);
      return;
    }
    const surface = surfaceAt(this.city, this.grid, this.x, this.z, this.y);
    this.onRoad = surface.road;

    // A jump is ground with a shape (#307), ridden exactly rather than eased
    // onto the way a deck is: at speed the car is on a twelve-metre ramp for a
    // fifth of a second, and easing would leave it a metre short of the lip.
    const base = surface.road ? surface.y : groundAt(this.city.terrain, this.x, this.z);
    const on = jumpUnder(this.city.jumps, this.x, this.z);
    if (on) {
      const { l } = JUMP_SHAPES[on.jump.kind];
      const t = (on.v + l / 2) / l;
      const slope = (jumpProfile(on.jump.kind, t + 0.01) - jumpProfile(on.jump.kind, t - 0.01)) / (0.02 * l);
      this.y = base + on.height;
      this.pitch = Math.atan(slope) * Math.cos(this.heading - on.jump.angle);
      this.falling = false;
      this.fallSpeed = 0;
      this.ramp = on;
      return;
    }
    if (this.ramp) {
      const left = this.ramp;
      this.ramp = null;
      // Still up where the jump was, with the ground gone from under it.
      if (this.y > base + 0.05 * UNITS_PER_METRE) {
        this.takeOff(left);
        this.fly(dt);
        return;
      }
    }
    this.pitch = 0;

    // Off the side of a deck with nothing under it at this height: fall.
    //
    // "Nothing under it" is the **land**, not zero (#255). A car that came off a
    // deck over a hill used to fall to sea level and land inside the hillside,
    // and one driving over ground above sea level was never considered supported
    // at all.
    const land = groundAt(this.city.terrain, this.x, this.z);
    // Driving down a slope is not falling. The ground under the car is lower
    // every step than the car was the step before, and testing `y <= land`
    // exactly makes every downhill metre a fall - see `FALL_CLEARANCE`.
    const supported = surface.road !== null || this.y <= land + FALL_CLEARANCE;
    if (!supported) {
      this.falling = true;
      this.fallSpeed += GRAVITY * dt;
      this.y = Math.max(land, this.y - this.fallSpeed * dt);
      if (this.y === land) {
        this.falling = false;
        this.fallSpeed = 0;
        this.speed *= HIT_SPEED_KEPT;
        this.takeDamage(DAMAGE_FALL);
        this.crashFlash = 1;
      }
      return;
    }

    this.falling = false;
    this.fallSpeed = 0;
    // Ease onto the deck height rather than snapping, so a ramp is a climb.
    this.y += (surface.y - this.y) * Math.min(1, RIDE_RATE * dt);

    // Open ground is drivable but slow, which is what makes cutting a corner
    // across a block a decision instead of a free shortcut.
    const limit = !surface.road && onApron(this.city, this.x, this.z) ? this.maxSpeed * APRON_SPEED_FRAC : this.offRoadLimit;
    if (!surface.road && this.speed > limit) {
      this.speed = accelerate(this.speed, this.offRoadDecel, dt);
    }
  }

  /**
   * The lie of the ground along the car's heading (#255): its grade from
   * `SLOPE_SAMPLE` either side, and its vertical curvature from `CREST_SAMPLE`
   * either side - negative over a brow. Read off whatever the car would drive
   * on at each point, a road at this height if there is one and the ground if
   * not, so a deck is flat however the hill under it runs.
   */
  private lie(): { grade: number; bend: number } {
    const sx = Math.sin(this.heading);
    const sz = Math.cos(this.heading);
    const at = (d: number): number => {
      const x = this.x + sx * d;
      const z = this.z + sz * d;
      const surface = surfaceAt(this.city, this.grid, x, z, this.y);
      return surface.road ? surface.y : groundAt(this.city.terrain, x, z);
    };
    const here = at(0);
    return {
      grade: (at(SLOPE_SAMPLE) - at(-SLOPE_SAMPLE)) / (2 * SLOPE_SAMPLE),
      bend: (at(CREST_SAMPLE) - 2 * here + at(-CREST_SAMPLE)) / (CREST_SAMPLE * CREST_SAMPLE),
    };
  }

  /**
   * Leave a jump (#307). Over the lip and going forwards, the car is thrown
   * along the lip's slope - its speed split into how fast it climbs and how
   * fast it carries on; off a side or back down the way it came, the ground
   * simply ends and it drops.
   */
  private takeOff(from: OnJump): void {
    const { jump } = from;
    const { l } = JUMP_SHAPES[jump.kind];
    const v = ((this.x - jump.at.x) * Math.sin(jump.angle) + (this.z - jump.at.z) * Math.cos(jump.angle)) / UNITS_PER_METRE;
    const along = Math.cos(this.heading - jump.angle);
    const overLip = v > l / 2 && this.speed > 0 && along > 0;
    const angle = overLip ? Math.atan(lipSlope(jump.kind)) * along : 0;
    this.climb = this.speed * Math.sin(angle);
    this.speed *= Math.cos(angle);
    this.airborne = true;
    this.flight = { x: this.x, z: this.z, y: this.y, peak: this.y, time: 0 };
  }

  /**
   * In the air: gravity and nothing else, until the car comes down on
   * whatever is under it - the ground, a road or a deck, or another jump.
   */
  private fly(dt: number): void {
    this.climb -= GRAVITY * dt;
    this.y += this.climb * dt;
    this.flight.peak = Math.max(this.flight.peak, this.y);
    this.flight.time += dt;
    this.pitch = Math.atan2(this.climb, Math.max(Math.abs(this.speed), 1));

    const surface = surfaceAt(this.city, this.grid, this.x, this.z, this.y);
    const on = jumpUnder(this.city.jumps, this.x, this.z);
    let floor = groundAt(this.city.terrain, this.x, this.z) + (on ? on.height : 0);
    if (surface.road && surface.y > floor) floor = surface.y;
    if (this.y > floor || this.climb > 0) return;

    // Down. What it costs is how steeply the car came down, not how far it
    // flew: see `LAND_SOFT`.
    const impact = (this.climb * this.climb) / Math.max(Math.hypot(this.climb, this.speed), 1);
    const hard = impact > LAND_SOFT;
    this.lastJump = {
      distance: Math.hypot(this.x - this.flight.x, this.z - this.flight.z),
      height: this.flight.peak - this.flight.y,
      airtime: this.flight.time,
      hard,
    };
    this.y = floor;
    this.onRoad = surface.road;
    this.grounded();
    this.ramp = on;
    if (hard) {
      const t = Math.min(1, (impact - LAND_SOFT) / (LAND_HARD - LAND_SOFT));
      this.takeDamage(DAMAGE_FALL * t);
      this.speed *= LAND_SPEED_KEPT - (LAND_SPEED_KEPT - HIT_SPEED_KEPT) * t;
      this.crashFlash = t;
    } else {
      this.speed *= LAND_SPEED_KEPT;
      const distance = this.lastJump.distance;
      if (distance >= REP_JUMP_MIN) {
        this.rep.award('jump', this.level, distance / REP_JUMP_DISTANCE, `JUMP ${Math.round(distance / UNITS_PER_METRE)} M`);
      }
    }
  }

  /** Wheels on the ground, whatever put them there. */
  private grounded(): void {
    this.airborne = false;
    this.climb = 0;
    this.pitch = 0;
    this.ramp = null;
  }

  /** Does the car overlap a building footprint or a set piece? Both are solid. */
  private hitsBuilding(): boolean {
    // Only what is on the ground can be hit: the interstate flies over the
    // rooftops, and a deck at 12 m does not collide with a block at street level.
    //
    // Measured from the ground under the car, not from sea level. This was
    // written for a flat city (#113), where the two were the same number; once
    // the ground had height (#251) anything standing more than four metres
    // above the sea stopped being solid, which was most of Marrow Field and
    // over half the buildings in the city. Either side of the ground, so a
    // tunnel passes under what stands on top of it.
    const above = this.y - groundAt(this.city.terrain, this.x, this.z);
    if (!this.airborne && Math.abs(above) > CAR_RADIUS * 2) return false;

    for (const building of this.grid.buildingsNear(this.x, this.z)) {
      // In the air, a roof is somewhere a jump can clear (#307).
      if (above > building.height) continue;
      const f = building.footprint;
      const nearestX = Math.max(f.minX, Math.min(this.x, f.maxX));
      const nearestZ = Math.max(f.minZ, Math.min(this.z, f.maxZ));
      if (Math.hypot(this.x - nearestX, this.z - nearestZ) < CAR_RADIUS) return true;
    }
    // The freeway's pillars (#487): square and upright, so the same test as a
    // building's footprint, up to the deck they hold.
    const half = PILLAR_WIDTH / 2;
    for (const pillar of this.city.pillars) {
      const dx = Math.abs(this.x - pillar.at.x) - half;
      const dz = Math.abs(this.z - pillar.at.z) - half;
      if (dx > CAR_RADIUS || dz > CAR_RADIUS || above > pillar.height) continue;
      if (Math.hypot(Math.max(0, dx), Math.max(0, dz)) < CAR_RADIUS) return true;
    }
    // A crashed plane or a silo is as solid as a wall (#295), though it is
    // turned to any angle and so is not in the grid's axis-aligned buildings.
    return hitsSetPiece(this.city.setPieces, this.x, this.z, this.y, CAR_RADIUS, CAR_HEIGHT);
  }

  /**
   * The map ends at the coast, and the sea is not drivable.
   *
   * With a margin, because the perimeter arterial's centreline *is* the
   * boundary: its carriageway straddles it, and without the margin a car
   * driving down the coast road is reverted and stopped on every step. What
   * keeps the sea undrivable is `afloat`, not this.
   */
  private outOfBounds(): boolean {
    const b = this.city.bounds;
    const edge = CITY_EDGE_MARGIN;
    return (
      this.x < b.minX - edge ||
      this.x > b.maxX + edge ||
      this.z < b.minZ - edge ||
      this.z > b.maxZ + edge
    );
  }

  /** How high the road under the car is, for the renderer to sit the car on. */
  groundHeight(): number {
    const surface = surfaceAt(this.city, this.grid, this.x, this.z, this.y);
    return surface.y;
  }
}

export { carriageway, roadHeightAt };

/**
 * Where along a roadblock a car is going through it, or null if it is not
 * (#59). The barrier is a line with a hole in it: a car within
 * `ROADBLOCK_REACH` of the line, inside its length and not in the hole, is
 * hitting it. The player and the runner (#341) ask the same question.
 */
function intoBlock(block: Roadblock, car: { x: number; z: number; y: number }): number | null {
  if (Math.abs(block.y - car.y) > CAR_RADIUS * 2) return null;
  const dx = car.x - block.x;
  const dz = car.z - block.z;
  // Along the barrier, and through it.
  const along = dx * block.ax + dz * block.az;
  const through = dx * block.az - dz * block.ax;
  if (Math.abs(through) > ROADBLOCK_REACH || Math.abs(along) > block.half) return null;
  if (block.gap !== null && Math.abs(along - block.gap) < ROADBLOCK_GAP - CAR_RADIUS) return null;
  return along;
}

/** How squarely one car's nose is on another, 0 for a graze to 1 for dead ahead. */
function noseOn(car: { x: number; z: number; heading: number }, other: { x: number; z: number }): number {
  const dx = other.x - car.x;
  const dz = other.z - car.z;
  return Math.abs(Math.sin(car.heading) * dx + Math.cos(car.heading) * dz) / Math.max(1, Math.hypot(dx, dz));
}

/**
 * Is a car over a spike strip this step (#60)? Swept by how far the car
 * travels in a step, not just by how deep the strip is drawn: at top speed a
 * car covers more ground in one step than the strip is wide, and a hazard you
 * can step over is not one.
 */
function overStrip(strip: SpikeStrip, car: { x: number; z: number; y: number; speed: number }): boolean {
  if (Math.abs(strip.y - car.y) > CAR_RADIUS * 2) return false;
  const dx = car.x - strip.x;
  const dz = car.z - strip.z;
  const along = dx * strip.ax + dz * strip.az;
  const through = dx * strip.az - dz * strip.ax;
  if (Math.abs(through) > SPIKE_REACH + Math.abs(car.speed) * STEP) return false;
  return along >= strip.from - CAR_RADIUS && along <= strip.to + CAR_RADIUS;
}
