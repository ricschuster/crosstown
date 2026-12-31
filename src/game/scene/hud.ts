import {
  WIDTH,
  HEIGHT,
  MINIMAP_RANGE,
  MINIMAP_SIZE,
  ROADBLOCK_GAP,
  ROADBLOCK_MAX_LEAD,
  SHRED_TIME,
  RADIO_HOLD,
  STORY_HOLD,
  DAMAGE_FREE,
  CLAIM_LOSE_RANGE,
  UNITS_PER_METRE,
  REP_POPUP_TIME,
  COLLECTIBLE_HINT_RANGE,
  REFERENCE_TOP_SPEED,
  FIND_FLASH,
  ROUTE_START_RANGE,
  FIELD_SIZE,
  HEAT_LEVEL_COUNT,
  LOSE_CONTACT_TIME,
  NITRO_COUNTER_HOLD,
  SEARCH_TIME,
  SEARCH_TIME_PER_LEVEL,
} from '../constants';
import { DISPLAY_MAX_KMH } from '../hudscale';
import { angled, calm, COLOUR, EDGE, GAP, meter, PAD, panel, SIZE, type } from './hudstyle';
import { toMap } from './mapping';
import { RIVALS } from '../rivals';
import { MODS } from '../mods';
import { FIND_COLOUR, HAZARD, MAP_LEGEND, RAIL_COLOUR, RIVAL_COLOUR, SIGHT_COLOUR } from './legend';
import { NITRO_LABELS } from '../nitrofill';
import { guideLeft } from '../guide';
import { controlName, controlRows, using } from '../controls';
import type { CityWorld } from '../cityworld';
import type { CityRoute } from '../city/types';

/**
 * Where the map's panels sit, shared with the map itself.
 *
 * They used to be drawn *over* a full-width map, on the reasoning that the bay
 * is the one part with nothing worth covering. That held while the six events
 * sat within a kilometre and a half of the middle; spreading them across the
 * city (#218) put two of them under the panels, and a map that hides an event
 * is worse than a small one. So the map is drawn in what is left between them.
 */
const MAP_LEGEND_W = 214;
const MAP_KEYS_W = 306;
const MAP_EDGE = 16;
const MAP_GAP = 14;
import { drawFinale } from './finalecard';
import type { QuickWheel } from '../quickwheel';
import type { TouchControls } from '../touch';

/**
 * The HUD over the 3D city (#89).
 *
 * Drawn on its own 2D canvas above the WebGL one, which is the layering the
 * stage already had. That separation is the point of the issue as much as the
 * minimap is: HUD work stops being entangled with rendering the world, and
 * neither can break the other by accident.
 *
 * The minimap is not decoration here. On a single track you always knew where
 * you were, because there was one road and you were on it. In a 5 x 4 km city
 * a player without a map is lost, and being lost is not the same as exploring.
 */
/** Who is talking, in a colour, so a glance says which without reading. */
const VOICES: Record<string, string> = {
  dispatch: '#8fc4ee',
  unit: '#c3d3de',
  command: '#ffa23a',
};

/**
 * What the police have put across the road (#181).
 *
 * Roadblocks were drawn in the Enforcer's red and spike strips in the speed
 * camera's yellow, so two of the six colours on the minimap meant two things
 * each. A barrier is not a car and it is not a collectible; it gets its own.
 */

/**
 * 1st, 2nd, 3rd. Seven of them: a field is six cars and you are the seventh,
 * so last place is 7th and an array of six prints a bare number for it.
 */
const ORDINALS = ['', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th'];

/** One line of a `notice`. */
interface Line {
  text: string;
  size: number;
  weight?: number;
  colour?: string;
}

/** Where the middle stack starts: over the car's roof, on the road ahead. */
const MIDDLE = 214;

/** Words on a lit bar. */
const INK = '#07131c';

/**
 * What an event is called: this car's name for it (M12), which is the one the
 * Quick Menu lists. The map and the approach said the route's instead, so
 * RUNWAY RUN led to a marker called MARROW FIELD RUN.
 */
const called = (world: CityWorld, route: CityRoute) => (world.eventOn(route)?.name ?? route.name).toUpperCase();

export class Hud {
  /** Held while the collection map is open (#93). Set by whoever reads input. */
  showMap = false;
  /** While the camera flies the course before a circuit (#359). Set by the view. */
  flyover = false;
  /** The Quick Menu while it is open (#90, #420), or null. */
  wheel: QuickWheel | null = null;
  /** On-screen controls, when there are any (#89). */
  touch: TouchControls | null = null;
  /**
   * Whether the map has ever been opened this session (#181).
   *
   * The one hint the game volunteers, and it points at the screen that
   * explains everything else. It is not on a timer: a timer either goes away
   * before a lost player has read it or nags somebody who is fine. Opening the
   * map once is proof they found it, and that is exactly when it should stop.
   */
  private seenMap = false;

  /**
   * How far the bottom-left readouts move up once there are thumbpads.
   *
   * The speed, the nitrous bar and the damage bar all live where the steering
   * buttons go, and a speedometer with a thumb over it is not a speedometer.
   * Zero on a desktop, so nothing moves for anyone who is not on a phone.
   */
  private get lift(): number {
    return this.touch?.active ? 150 : 0;
  }

  // Where the next thing goes, reset every frame. Three stacks down the middle
  // of the screen rather than a fixed height for each message: which of them
  // are up at once is decided by the game, and fixed heights had them printed
  // through each other (ROADBLOCK AHEAD under HEAT LEVEL 4).
  private top = 0;
  private middle = 0;
  private foot = 0;
  /** The line all three are centred on. */
  private centre = WIDTH / 2;
  /** The top of the instrument panel, and of the radio's lines over it. */
  private dash = 0;
  private dashEnd = 0;
  private spoken = 0;
  /** How far right the radio's words reach. */
  private spokenEnd = 0;
  /** The next free place under the minimap. */
  private side = 0;

  constructor(private readonly ctx: CanvasRenderingContext2D) {}

  draw(world: CityWorld): void {
    const { ctx } = this;
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    ctx.save();
    ctx.lineJoin = 'round';

    // The collection map takes the whole screen. Drawing the driving HUD under
    // it leaves the speedo and the minimap ghosting through the panel, which
    // reads as a rendering fault rather than as a map.
    if (this.showMap) {
      this.seenMap = true;
      this.map(world);
      ctx.restore();
      return;
    }

    if (world.finale.state === 'up') {
      drawFinale(ctx, world);
      this.buttons();
      ctx.restore();
      return;
    }

    this.top = 16;
    this.middle = MIDDLE;
    this.spoken = HEIGHT;
    this.spokenEnd = 0;
    this.foot = HEIGHT - 16;
    // The Quick Menu has the left half while it is open.
    this.centre = this.wheel ? 650 : WIDTH / 2;

    // The edges, which have places of their own.
    this.instruments(world);
    this.minimap(world);
    this.underMinimap(world);
    this.rep(world);
    this.radio(world);
    // The thumb buttons have the bottom of the screen, so there the stack
    // starts over the instruments and whatever the radio is saying.
    if (this.touch?.active) this.foot = Math.min(this.dash - GAP, this.spoken);

    // Beside the Quick Menu the middle is close to the minimap's panels.
    if (this.wheel) this.middle = Math.max(MIDDLE, this.side);

    // Down the middle, most urgent first: each takes the next free place.
    this.event(world);
    this.cooldown(world);
    this.roadblock(world);
    this.pursuitBanner(world);
    this.pursuitCard(world);
    this.lesson(world);
    this.hint(world);
    this.banners(world);
    this.stuck(world);
    this.shredded(world);
    this.clocked(world);
    this.streetFind(world);
    // Last, because it hangs from the foot and gives way to a full middle.
    this.storyCaption(world);

    this.quickWheel(world);
    this.buttons();

    ctx.restore();
  }

  /** The next free place down from the top, `h` tall. */
  private fromTop(h: number): number {
    const y = this.top;
    this.top += h + GAP;
    return y;
  }

  /** The next free place down from the middle, clear of whatever hangs from the top. */
  private fromMiddle(h: number): number {
    const y = Math.max(this.middle, this.top + GAP);
    this.middle = y + h + GAP;
    return y;
  }

  /** The next free place up from the bottom. */
  private fromFoot(h: number): number {
    this.foot -= h;
    const y = this.foot;
    this.foot -= GAP;
    return y;
  }

  /** Words, in one call: where, what, how big and what colour. */
  private say(
    text: string,
    x: number,
    y: number,
    size: number,
    weight: number,
    colour: string,
    align: CanvasTextAlign = 'left',
  ): number {
    const { ctx } = this;
    ctx.font = type(size, weight);
    ctx.textAlign = align;
    ctx.fillStyle = colour;
    ctx.fillText(text, x, y);
    return ctx.measureText(text).width;
  }

  /** Broken into lines no wider than `room`: the minimap is what is beside them. */
  private wrap(text: string, size: number, room: number): string[] {
    const { ctx } = this;
    ctx.font = type(size);
    const lines = [''];
    for (const word of text.split(' ')) {
      const longer = `${lines[lines.length - 1]} ${word}`.trim();
      if (ctx.measureText(longer).width > room) lines.push(word);
      else lines[lines.length - 1] = longer;
    }
    return lines;
  }

  /**
   * A few centred lines on a panel as wide as the longest of them. `place` says
   * which stack it joins.
   */
  private notice(place: 'top' | 'middle' | 'foot', edge: string, lines: Line[]): void {
    const { ctx } = this;
    let width = 0;
    let height = PAD;
    for (const line of lines) {
      ctx.font = type(line.size, line.weight ?? 600);
      width = Math.max(width, ctx.measureText(line.text).width);
      height += Math.round(line.size * 1.4);
    }
    width += PAD * 4;
    // What is least urgent asks last, and goes without when the middle is full.
    const down = this.middle > MIDDLE ? this.middle : this.top;
    if (place === 'foot' && this.foot - height < down) return;
    const y =
      place === 'top' ? this.fromTop(height) : place === 'middle' ? this.fromMiddle(height) : this.fromFoot(height);
    // Beside the instruments and the radio, not over them, however long the
    // line is.
    const beside = place === 'foot' && y + height > this.dash ? this.dashEnd : 0;
    const talked = y + height > this.spoken && y < this.dash ? this.spokenEnd : 0;
    const centre = Math.max(this.centre, Math.max(beside, talked) + GAP + width / 2);
    panel(ctx, centre - width / 2, y, width, height, edge);
    let at = y + PAD / 2;
    for (const line of lines) {
      const tall = Math.round(line.size * 1.4);
      this.say(line.text, centre, at + tall * 0.76, line.size, line.weight ?? 600, line.colour ?? COLOUR.soft, 'center');
      at += tall;
    }
  }

  /**
   * The car's own numbers, in one panel bottom left: which car, how fast, how
   * much nitrous, and how beaten up it is (#95).
   *
   * The damage is shown only once it is costing you something. A bar that
   * creeps up from the first scrape teaches the player to fear a graze, which
   * is not the game: the first fifth of the damage is cosmetic and the bar says
   * so by not being there.
   */
  private instruments(world: CityWorld): void {
    const { ctx } = this;
    const hurt = (world.damage - DAMAGE_FREE) / (1 - DAMAGE_FREE);
    const w = 244;
    const h = hurt > 0 ? 154 : 112;
    // Past the look-back button once there is one there. Moving the button
    // instead would put it out of a thumb's reach of the steering.
    const x = EDGE + (this.touch?.active ? 76 : 0);
    const y = HEIGHT - 16 - this.lift - h;
    this.dash = y;
    this.dashEnd = x + w;
    panel(ctx, x, y, w, h);

    // The name is always on screen because the handling changed when you picked
    // it up (#67), and a car that drives differently with nothing saying why is
    // a bug report waiting to happen.
    this.say(world.car.name.toUpperCase(), x + PAD, y + 22, SIZE.label, 700, COLOUR.soft);

    // Against the reference car, not this one (#67). Dividing by the car's own
    // top speed makes every car read 320 km/h flat out, which is the one thing
    // a speedometer must not do.
    const kmh = Math.max(
      0,
      Math.round((Math.abs(world.speed) / REFERENCE_TOP_SPEED) * DISPLAY_MAX_KMH),
    );
    // From the right, so the last digit stands still while the first one comes
    // and goes.
    this.say(String(kmh), x + w - 60, y + 74, SIZE.big, 800, COLOUR.text, 'right');
    this.say('km/h', x + w - 52, y + 74, SIZE.body, 600, COLOUR.soft);

    // Bright while it is lighting, dimmer while it refills, so the bar says
    // whether the boost is available rather than only how full it is.
    this.say('NITROUS', x + PAD, y + 97, SIZE.label, 700, world.boosting ? COLOUR.accent : COLOUR.soft);
    meter(ctx, x + 78, y + 88, w - 78 - PAD, 8, world.nitro, world.boosting ? COLOUR.accent : '#4f9db8');

    // What is filling it (#351), over the panel: the reference game keeps these
    // beside the speedometer, and they are how a player learns that the risky
    // line is the one that pays for the boost.
    world.nitroCounters.active.forEach((counter, i) => {
      ctx.globalAlpha = Math.max(0, Math.min(1, (NITRO_COUNTER_HOLD - counter.idle) * 2));
      const value = counter.source === 'nearMiss' ? `x${counter.value}` : `${counter.value.toFixed(1)}s`;
      const top = y - GAP - 24 - i * 26;
      panel(ctx, x, top, 164, 24);
      this.say(NITRO_LABELS[counter.source], x + PAD, top + 17, SIZE.label, 700, COLOUR.text);
      this.say(value, x + 164 - PAD, top + 17, SIZE.label, 700, COLOUR.accent, 'right');
    });
    ctx.globalAlpha = 1;

    if (hurt <= 0) return;
    this.say('DAMAGE', x + PAD, y + 118, SIZE.label, 700, COLOUR.soft);
    meter(ctx, x + 78, y + 109, w - 78 - PAD, 8, hurt, hurt > 0.6 ? COLOUR.bad : COLOUR.hot);

    // And where to do something about it (#181). "I have no clue how to repair
    // damage" was a playtest comment about six workshops that exist, are on
    // both maps, and that nothing ever points at. The distance is only shown
    // once the damage is real, so it is an answer to a question the player is
    // already asking.
    let nearest = Infinity;
    for (const shop of world.city.repairs) {
      nearest = Math.min(nearest, Math.hypot(shop.at.x - world.x, shop.at.z - world.z));
    }
    if (nearest === Infinity) return;
    const metres = Math.round(nearest / UNITS_PER_METRE);
    const away = metres >= 1000 ? `${(metres / 1000).toFixed(1)} km` : `${metres} m`;
    const searching = world.police.state === 'cooldown';
    this.say(
      searching ? `+ REPAIR ${away} - ends the search` : `+ REPAIR ${away} - green on the map`,
      x + PAD,
      y + 140,
      SIZE.label,
      700,
      COLOUR.good,
    );
  }

  /** The heat and what is left to find, stacked under the minimap. */
  private underMinimap(world: CityWorld): void {
    this.side = MINIMAP_SIZE + 26 + (world.marker ? 40 : 12);
    const wanted = this.heat(world);
    // The thumb buttons start below here, so there is room for one of the two.
    if (!(wanted && this.touch?.active)) this.collection(world);
  }

  private heat(world: CityWorld): boolean {
    const { ctx } = this;
    const heat = world.police.heat;
    // Patrols are not heat (#177): the bar has to stay off in free roam, or
    // the game says you are wanted from the moment it starts.
    const wanted = heat > 0.01 || world.police.pursuers > 0;
    // The takedown tally (#94) is shown only once you have one. A counter
    // reading zero all game is a promise the HUD is making on behalf of a
    // mechanic the player has not met yet.
    if (!wanted && world.takedowns === 0) return false;

    const level = world.police.level;
    const colour = level >= 5 ? COLOUR.bad : level >= 3 ? COLOUR.hot : COLOUR.warn;
    const w = MINIMAP_SIZE;
    const x = WIDTH - 26 - w;
    const y = this.side;
    const h = wanted ? 46 : 26;
    this.side += h + GAP;
    panel(ctx, x, y, w, h, wanted ? colour : COLOUR.accent);
    if (world.takedowns > 0) {
      this.say(`TAKEDOWNS ${world.takedowns}`, x + w - PAD, y + 18, SIZE.label, 700, COLOUR.soft, 'right');
    }
    if (!wanted) return true;

    // Six pips rather than one bar: the level is what decides what turns up
    // next, so it is the number worth being able to read at a glance.
    this.say(`HEAT ${level}`, x + PAD, y + 18, SIZE.label, 800, colour);
    const pip = (w - PAD * 2 + 4) / HEAT_LEVEL_COUNT;
    for (let i = 0; i < HEAT_LEVEL_COUNT; i++) {
      ctx.fillStyle = i < level ? colour : COLOUR.track;
      ctx.fillRect(x + PAD + i * pip, y + 25, pip - 4, 8);
    }
    // A sliver of the bar showing progress toward the next level.
    ctx.fillStyle = COLOUR.soft;
    ctx.fillRect(x + PAD, y + 36, (w - PAD * 2) * heat, 2);
    return true;
  }

  /**
   * Rep: the running total, and what just paid into it (#64).
   *
   * The popups are most of how the genre communicates. A total that silently
   * goes up teaches nobody what is worth doing; a line saying NEAR MISS +25
   * teaches it once and for good.
   */
  private rep(world: CityWorld): void {
    const { ctx } = this;
    const total = world.rep.total.toLocaleString('en-US');
    ctx.font = type(SIZE.number, 800);
    const w = Math.max(150, ctx.measureText(total).width + PAD * 2);
    panel(ctx, EDGE, 16, w, 62);
    this.say('REP', EDGE + PAD, 35, SIZE.label, 700, COLOUR.soft);
    this.say(total, EDGE + PAD, 66, SIZE.number, 800, COLOUR.text);

    // The Quick Menu opens over where these go.
    if (this.wheel) return;
    // Newest at the top of the stack, fading and drifting up as they age.
    const awards = world.rep.recent;
    for (let i = 0; i < awards.length; i++) {
      const award = awards[awards.length - 1 - i];
      const fade = Math.min(1, (REP_POPUP_TIME - award.age) / 0.6);
      ctx.globalAlpha = Math.max(0, fade);
      const y = 92 + i * 30 - (calm() ? 8 : Math.min(8, award.age * 12));

      // One popup subtracts (#178), and it has to look like it does: amber
      // and a plus for everything earned, red and a minus for the one that is
      // taken back.
      const colour = award.amount < 0 ? COLOUR.bad : COLOUR.warn;
      const amount = award.amount < 0 ? String(award.amount) : `+${award.amount}`;
      ctx.font = type(18, 800);
      const wide = ctx.measureText(amount).width;
      ctx.font = type(SIZE.label, 700);
      panel(ctx, EDGE, y, wide + ctx.measureText(award.label).width + PAD * 2 + 10, 26, colour);
      this.say(amount, EDGE + PAD, y + 20, 18, 800, colour);
      this.say(award.label, EDGE + PAD + wide + 10, y + 18, SIZE.label, 700, COLOUR.text);
    }
    ctx.globalAlpha = 1;
  }

  /**
   * The car you are in, and the one you have just found (#67).
   *
   * The name is always on screen because the handling changed when you picked
   * it up, and a car that drives differently with nothing saying why is a bug
   * report waiting to happen.
   */
  private streetFind(world: CityWorld): void {
    // Not while the wheel is open: it is already listing the part, and a
    // banner across the panel is two things saying one thing over each other.
    if (this.wheel) return;
    const { ctx } = this;
    const part = world.finds.earned;
    if (part) {
      ctx.globalAlpha = Math.min(1, world.finds.earnedLeft / (FIND_FLASH * 0.4));
      this.notice('middle', COLOUR.warn, [
        { text: `${part.name.toUpperCase()} UNLOCKED`, size: SIZE.number, weight: 800, colour: COLOUR.warn },
        { text: `${part.detail}  ·  ${controlName('quick')}, then CUSTOMIZE CAR`, size: SIZE.body },
      ]);
    }

    // On a plate, and saying what happened (#181). The playtest comment was
    // "the colour of my car just changed and I don't know why" - which is
    // taking possession of a car, one of the better moments in the design,
    // reading as a rendering glitch. A name on its own does not connect the
    // two; "you are driving it now" does.
    const found = world.finds.flash;
    if (found) {
      ctx.globalAlpha = Math.min(1, world.finds.flashLeft / (FIND_FLASH * 0.4));
      this.notice('middle', COLOUR.accent, [
        { text: 'NEW CAR  ·  FOUND PARKED', size: SIZE.label, weight: 700 },
        { text: found.name.toUpperCase(), size: 38, weight: 800, colour: COLOUR.accent },
        { text: found.blurb, size: SIZE.body, colour: COLOUR.text },
        {
          text: `you are driving it now  ·  ${controlName('quick')}, then CHANGE CAR, to change back`,
          size: SIZE.label,
        },
      ]);
    }
    ctx.globalAlpha = 1;
  }

  /**
   * Streets around the car, turned so the way you are facing is up.
   *
   * North-up is easier to draw and worse to drive with: it makes you rotate
   * the map in your head at exactly the moment you are busy.
   */
  private minimap(world: CityWorld): void {
    const { ctx } = this;
    const radius = MINIMAP_SIZE / 2;
    const cx = WIDTH - radius - 26;
    const cy = radius + 26;
    const scale = radius / MINIMAP_RANGE;

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fillStyle = COLOUR.panel;
    ctx.fill();
    ctx.clip();

    ctx.translate(cx, cy);
    // Rotate the world under the car, not the car on the map - and rotate it by
    // *minus* the heading, which is the whole of this fix.
    //
    // Work it through for a point directly ahead at distance d. Before the
    // rotation it plots at `(d sin h, -d cos h)`, because the map negates z to
    // put north up. Canvas `rotate(t)` sends `(x, y)` to
    // `(x cos t - y sin t, x sin t + y cos t)`, so at `t = -h` that lands on
    // `(0, -d)`: straight up the screen, which is what heading-up means. At
    // `t = +h` it lands on `(d sin 2h, ...)`, and at a heading of 90 degrees
    // that is `(0, +d)` - the road in front of you drawn behind you.
    //
    // It read as "the minimap is not aligned with what the driver sees", which
    // is exactly what it was.
    // Plus, not minus, and every point below goes through `toMap` (#182 got
    // half of this). A map seen from above with +z up the screen has -x to the
    // right, because a driver facing +z has their right hand pointing at -x -
    // so plotting +x rightwards mirrors the city east to west, and the turn
    // you can see on your left is drawn on your right. Flipping the rotation
    // alone made "ahead is up" true and left the mirror; both together are
    // what make the map agree with the windscreen.
    ctx.rotate(world.heading);

    const near = this.roadsAround(world);
    for (const road of near) {
      const a = world.city.nodes[road.a].pos;
      const b = world.city.nodes[road.b].pos;
      if (road.surface === 'rail') {
        track(ctx, toMap(a, world).x * scale, toMap(a, world).y * scale, toMap(b, world).x * scale, toMap(b, world).y * scale, 1.6);
        continue;
      }
      ctx.beginPath();
      ctx.moveTo(toMap(a, world).x * scale, toMap(a, world).y * scale);
      ctx.lineTo(toMap(b, world).x * scale, toMap(b, world).y * scale);
      ctx.lineWidth = road.class === 'street' ? 1.4 : road.class === 'interstate' ? 3.4 : 2.4;
      ctx.strokeStyle =
        road.class === 'interstate' || road.class === 'ramp'
          ? '#c887d6'
          : road.class === 'boulevard'
            ? '#e0a070'
            : road.class === 'arterial'
              ? '#d8cfa8'
              : '#7f8a92';
      ctx.stroke();
    }

    // The search area, which is the whole point of a cooldown being visible:
    // you cannot decide to leave a circle you cannot see.
    const area = world.police.search;
    if (area) {
      ctx.beginPath();
      ctx.arc(toMap(area, world).x * scale, toMap(area, world).y * scale, area.radius * scale, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 210, 90, 0.13)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 210, 90, 0.75)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Roadblocks, gap and all. Drawing the hole matters as much as drawing the
    // wall: the decision is which one you are looking at.
    //
    // White, not red (#181). Red was the Enforcer *and* the roadblock, and a
    // player reading the map had no way to know which one they were looking
    // at. The rule now is that a colour means one thing: red is the unit that
    // comes at you head on, and `HAZARD` is anything the police have put
    // across the road - a barrier or a strip - which is a different problem
    // with a different answer.
    for (const block of world.police.roadblocks) {
      const bx = toMap(block, world).x * scale;
      const bz = toMap(block, world).y * scale;
      if (Math.hypot(bx, bz) > radius + block.half * scale) continue;
      // A direction gets mirrored exactly as a position does: both components
      // negated, or the barrier is drawn across the wrong diagonal.
      const ax = -block.ax * scale;
      const az = -block.az * scale;
      ctx.strokeStyle = HAZARD;
      ctx.lineWidth = 3;
      const ends: [number, number][] =
        block.gap === null
          ? [[-block.half, block.half]]
          : [
              [-block.half, block.gap - ROADBLOCK_GAP],
              [block.gap + ROADBLOCK_GAP, block.half],
            ];
      for (const [from, to] of ends) {
        if (to <= from) continue;
        ctx.beginPath();
        ctx.moveTo(bx + ax * from, bz + az * from);
        ctx.lineTo(bx + ax * to, bz + az * to);
        ctx.stroke();
      }
    }

    // What is nearby and not yet found. Without this you can drive past a
    // billboard on the other side of a block and never know it was there.
    for (const item of world.collectibles.near(world.x, world.z)) {
      const done =
        item.kind === 'billboard'
          ? world.collectibles.smashed.has(item.id)
          : world.collectibles.clocked.has(item.id);
      if (done) continue;
      // Only what has been seen. A map that knows where all ninety billboards
      // are from the first second of a new save turns finding one from
      // something you do into something you are told.
      if (!world.collectibles.known.has(item.id)) continue;
      const ix = toMap(item.at, world).x * scale;
      const iz = toMap(item.at, world).y * scale;
      if (Math.hypot(item.at.x - world.x, item.at.z - world.z) > COLLECTIBLE_HINT_RANGE) continue;
      if (Math.hypot(ix, iz) > radius) continue;
      ctx.fillStyle = item.kind === 'billboard' ? '#ff9f45' : '#ffd166';
      ctx.fillRect(ix - 2, iz - 2, 4, 4);
    }

    // The way to wherever you told it to point (#90). Drawn before the race
    // line, so a lap you are actually running covers it rather than the other
    // way round.
    if (world.markerPath.length > 1) {
      ctx.beginPath();
      const first = toMap(world.markerPath[0], world);
      ctx.moveTo(first.x * scale, first.y * scale);
      for (const point of world.markerPath.slice(1)) {
        const local = toMap(point, world);
        ctx.lineTo(local.x * scale, local.y * scale);
      }
      ctx.strokeStyle = 'rgba(127, 227, 255, 0.55)';
      ctx.lineWidth = 4;
      ctx.stroke();
    }

    // The lap you are on, so the next few corners are visible before they are
    // the corner you are in.
    const route = world.race.route;
    if (route) {
      ctx.beginPath();
      ctx.moveTo(toMap(route.points[0], world).x * scale, toMap(route.points[0], world).y * scale);
      for (const point of route.points.slice(1)) {
        ctx.lineTo(toMap(point, world).x * scale, toMap(point, world).y * scale);
      }
      // A sprint does not come back to its start (#397).
      if (route.kind !== 'sprint') ctx.closePath();
      ctx.strokeStyle = 'rgba(127, 227, 255, 0.9)';
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    // Things worth aiming at while being chased (#57).
    for (const thing of world.city.breakables) {
      if (world.broken.has(thing.id)) continue;
      const bx = toMap(thing.at, world).x * scale;
      const bz = toMap(thing.at, world).y * scale;
      if (Math.hypot(bx, bz) > radius) continue;
      ctx.fillStyle = 'rgba(176, 118, 58, 0.9)';
      ctx.fillRect(bx - 2, bz - 2, 4, 4);
    }

    for (const shop of world.city.repairs) {
      const rx = toMap(shop.at, world).x * scale;
      const rz = toMap(shop.at, world).y * scale;
      if (Math.hypot(rx, rz) > radius) continue;
      ctx.strokeStyle = '#5adc82';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(rx - 5, rz);
      ctx.lineTo(rx + 5, rz);
      ctx.moveTo(rx, rz - 5);
      ctx.lineTo(rx, rz + 5);
      ctx.stroke();
    }

    // The rival's line (#419), held on the rim when it is out of range: it is
    // the one place on the map you were just told to go, so it always points.
    const rivalRoute = world.rivalRoute;
    if (rivalRoute && world.race.state === 'idle') {
      let tx = toMap(rivalRoute.start, world).x * scale;
      let tz = toMap(rivalRoute.start, world).y * scale;
      const out = Math.hypot(tx, tz);
      if (out > radius - 6) {
        tx *= (radius - 6) / out;
        tz *= (radius - 6) / out;
      }
      this.target(tx, tz, RIVAL_COLOUR);
    }

    for (const find of world.finds.spotted) {
      const fx = toMap(find.at, world).x * scale;
      const fz = toMap(find.at, world).y * scale;
      if (Math.hypot(fx, fz) > radius) continue;
      ctx.beginPath();
      ctx.arc(fx, fz, 4, 0, Math.PI * 2);
      ctx.fillStyle = FIND_COLOUR;
      ctx.fill();
    }

    // The one running from you (#66), and the reason it is here: the HUD says
    // "WRECK VEX" and "340 m" and nothing said *which way*. A distance with no
    // bearing is not a direction, and a playtest went looking for a car it
    // could not find on either map.
    //
    // Clamped to the rim like the go-to marker rather than dropped when it goes
    // out of range, because a car that has got away from you is exactly when
    // you need to know where it went.
    const runner = world.claim.runner;
    if (runner) {
      const rdx = runner.x - world.x;
      const rdz = runner.z - world.z;
      const away = Math.hypot(rdx, rdz);
      const rb = Math.atan2(rdx, rdz) - world.heading;
      const at = Math.min(radius - 10, away * scale);
      ctx.save();
      ctx.translate(-Math.sin(rb) * at, -Math.cos(rb) * at);
      ctx.beginPath();
      ctx.arc(0, 0, 5, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      // Ringed, so the car you are hunting is not one more white dot in a
      // field of them during the race that precedes it.
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }

    // The cars you are racing, which is the single most useful thing to know
    // while racing them and appeared on neither map (#217).
    for (const car of world.race.field) {
      if (car.out) continue;
      const rx = toMap(car, world).x * scale;
      const rz = toMap(car, world).y * scale;
      if (Math.hypot(rx, rz) > radius) continue;
      ctx.beginPath();
      ctx.arc(rx, rz, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
    }

    for (const strip of world.police.spikes) {
      const sx = toMap(strip, world).x * scale;
      const sz = toMap(strip, world).y * scale;
      if (Math.hypot(sx, sz) > radius + Math.abs(strip.to) * scale) continue;
      // Was the same yellow as a speed camera, which is a thing you drive at
      // on purpose (#181).
      ctx.strokeStyle = HAZARD;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(sx - strip.ax * scale * strip.from, sz - strip.az * scale * strip.from);
      ctx.lineTo(sx - strip.ax * scale * strip.to, sz - strip.az * scale * strip.to);
      ctx.stroke();
    }

    for (const wreck of world.wrecks) {
      const dx = toMap(wreck, world).x * scale;
      const dz = toMap(wreck, world).y * scale;
      if (Math.hypot(dx, dz) > radius) continue;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.fillRect(dx - 2, dz - 2, 4, 4);
    }

    for (const cop of world.police.cops) {
      const dx = toMap(cop, world).x * scale;
      const dz = toMap(cop, world).y * scale;
      if (Math.hypot(dx, dz) > radius) continue;
      const enforcer = cop.role === 'enforcer';
      // A patrol is a car to keep away from, not a car that is after you
      // (#177). Drawn smaller and dimmer, because the whole point of it is
      // that you can decide it does not matter yet.
      const patrol = cop.role === 'patrol';
      ctx.beginPath();
      ctx.arc(dx, dz, enforcer ? 5 : patrol ? 2.5 : 3.5, 0, Math.PI * 2);
      // Enforcers in red and bigger: the one coming the other way is the one
      // you need to have seen before you meet it (#61).
      ctx.fillStyle = enforcer ? '#ff5a45' : patrol ? 'rgba(77, 139, 255, 0.55)' : '#4d8bff';
      ctx.fill();
    }

    ctx.restore();

    // The car, drawn after the rotation so it always points up.
    ctx.save();
    ctx.translate(cx, cy);
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5, 6);
    ctx.lineTo(0, 3);
    ctx.lineTo(-5, 6);
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.restore();

    this.rim(world, cx, cy, radius);
    this.marker(world, cx, cy, radius);
  }

  /**
   * Whether they can see you, on the minimap's edge (#342).
   *
   * Between being seen and the search there are `LOSE_CONTACT_TIME` seconds
   * in which nothing on screen used to change, and that is when a player is
   * deciding whether to commit to a side street. Red while a unit has you,
   * blue with the time left draining round it once none has, amber when the
   * search begins - the same amber as the area they are searching.
   */
  private rim(world: CityWorld, cx: number, cy: number, radius: number): void {
    const { ctx } = this;
    const sight = world.police.sight;
    const ring = (width: number, alpha: number, turn = 1) => {
      ctx.beginPath();
      ctx.arc(cx, cy, radius, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * turn);
      ctx.lineWidth = width;
      ctx.globalAlpha = alpha;
      ctx.stroke();
      ctx.globalAlpha = 1;
    };
    ctx.strokeStyle = sight ? SIGHT_COLOUR[sight] : COLOUR.accent;
    ring(7, 0.2);
    ring(sight ? 3 : 2, sight === 'hidden' ? 0.35 : sight ? 1 : 0.7);
    if (!sight) return;

    // What is left before the search, drained from the top clockwise, and the
    // number under it: the arc says "hurry" at a glance, the number says how much.
    if (sight === 'hidden') ring(4, 1, world.police.searchIn / LOSE_CONTACT_TIME);
    // In words as well, because the rim is otherwise only a colour.
    const word =
      sight === 'hidden' ? `OUT OF SIGHT ${world.police.searchIn.toFixed(1)}` : sight === 'seen' ? 'SEEN' : 'SEARCHING';
    ctx.font = type(SIZE.label, 800);
    const w = ctx.measureText(word).width + 20;
    panel(ctx, cx - w / 2, cy + radius - 32, w, 20, SIGHT_COLOUR[sight], COLOUR.solid);
    this.say(word, cx, cy + radius - 18, SIZE.label, 800, COLOUR.text, 'center');
  }

  /** Roads within the minimap's reach, via the spatial index rather than all of them. */
  private roadsAround(world: CityWorld) {
    // The square the circle is inscribed in, asked of the grid as an area.
    // This used to sample a lattice of points `MINIMAP_RANGE / 2` apart, which
    // is 140 m against a 120 m cell - so cells fell between the samples, the
    // roads in them were never drawn, and which cells were missed changed as
    // the car moved. That is the whole of "the roads flicker in and out"
    // (#216).
    return world.grid.roadsIn({
      minX: world.x - MINIMAP_RANGE,
      maxX: world.x + MINIMAP_RANGE,
      minZ: world.z - MINIMAP_RANGE,
      maxZ: world.z + MINIMAP_RANGE,
    });
  }

  /**
   * A warning for a roadblock you are actually driving at (#59).
   *
   * Distance alone is not the test: one on the road behind you is not a thing
   * to warn about, and one on a street you are crossing is not either. It has
   * to be in front and roughly on your line.
   */
  private roadblock(world: CityWorld): void {
    const { ctx } = this;
    let closest = Infinity;
    for (const block of world.police.roadblocks) {
      const dx = block.x - world.x;
      const dz = block.z - world.z;
      const ahead = dx * Math.sin(world.heading) + dz * Math.cos(world.heading);
      if (ahead <= 0 || ahead > ROADBLOCK_MAX_LEAD) continue;
      const across = Math.abs(dx * Math.cos(world.heading) - dz * Math.sin(world.heading));
      if (across > block.half) continue;
      closest = Math.min(closest, ahead);
    }
    if (closest === Infinity) return;

    // Brighter the closer it is, so the warning says how much time is left as
    // well as that there is something there.
    ctx.globalAlpha = 0.6 + 0.4 * (1 - closest / ROADBLOCK_MAX_LEAD);
    this.notice('top', COLOUR.bad, [
      { text: 'ROADBLOCK AHEAD', size: SIZE.title, weight: 800, colour: COLOUR.bad },
    ]);
    ctx.globalAlpha = 1;
  }

  /**
   * The shredded-tyre clock (#60).
   *
   * A bar rather than a flash: what matters is how much longer it lasts, and
   * a setback you can see the end of is something to drive out rather than
   * something that has already happened to you.
   */
  private shredded(world: CityWorld): void {
    const { ctx } = this;
    if (world.shredded <= 0) return;
    const w = 248;
    const x = this.centre - w / 2;
    const y = this.touch?.active ? this.fromTop(48) : this.fromFoot(48);
    panel(ctx, x, y, w, 48, COLOUR.hot);
    this.say('TYRES SHREDDED', this.centre, y + 26, 18, 800, COLOUR.hot, 'center');
    meter(ctx, x + PAD, y + 35, w - PAD * 2, 6, world.shredded / SHRED_TIME, COLOUR.hot);
  }

  /**
   * What is left to find, and what the last camera saw (#93).
   *
   * The count is the whole mechanic on a single line: a city with ninety
   * billboards in it and no count is a city with no billboards in it, because
   * nobody knows there is anything to look for.
   */
  private collection(world: CityWorld): void {
    const { ctx } = this;
    const found = world.collectibles;
    const w = MINIMAP_SIZE;
    const x = WIDTH - 26 - w;
    const y = this.side;
    const cells: [string, string][] = [
      ['BOARDS', `${found.smashed.size}/${found.billboards.length}`],
      ['CAMERAS', `${found.clockedCount}/${found.cameras.length}`],
      ['CARS', `${world.finds.owned.size}/${world.city.finds.length + 1}`],
    ];
    this.side += 46 + GAP;
    panel(ctx, x, y, w, 46);
    cells.forEach(([label, value], i) => {
      const cx = x + (w / 3) * (i + 0.5);
      this.say(value, cx, y + 21, SIZE.body, 800, COLOUR.text, 'center');
      this.say(label, cx, y + 38, SIZE.label, 600, COLOUR.soft, 'center');
    });
  }

  /** What the last speed camera saw (#93). */
  private clocked(world: CityWorld): void {
    const flash = world.collectibles.flash;
    if (!flash) return;
    const kmh = Math.round(flash.speed * DISPLAY_MAX_KMH);
    this.notice('foot', flash.best ? COLOUR.warn : COLOUR.accent, [
      {
        text: flash.best ? `CLOCKED ${kmh} km/h - BEST` : `CLOCKED ${kmh} km/h`,
        size: SIZE.title,
        weight: 800,
        colour: flash.best ? COLOUR.warn : COLOUR.text,
      },
    ]);
  }

  /**
   * Everything about a race: the offer, the lights, the lap, and the result (#70).
   *
   * The one that matters most is the arrow. A circuit through a city is not a
   * road you can see the end of, and a lap you have to guess your way round is
   * a lap spent looking at the minimap instead of the street.
   */
  private event(world: CityWorld): void {
    const { ctx } = this;
    const race = world.race;

    if (world.claim.state !== 'idle') {
      this.claim(world);
      return;
    }

    if (race.state === 'idle' && world.ambush.state !== 'idle') {
      this.ambush(world);
      return;
    }

    if (race.state === 'idle') {
      this.offer(world);
      return;
    }

    if (race.state === 'countdown') {
      const challenger = race.challenger;
      if (challenger) {
        this.notice('top', RIVAL_COLOUR, [
          { text: `#${challenger.rank}  ${challenger.name.toUpperCase()}`, size: SIZE.title, weight: 800, colour: RIVAL_COLOUR },
          { text: `a field of ${race.runners}`, size: SIZE.body },
          ...this.easing(world),
        ]);
      }
      // Over the course the lights have not started, so there is no number to
      // show: the course is the subject, and a 3 hanging for twelve seconds
      // would read as a frozen game (#359).
      if (this.flyover && race.route) {
        const km = race.route.length / UNITS_PER_METRE / 1000;
        this.notice('foot', COLOUR.accent, [
          { text: challenger ? race.route.name.toUpperCase() : called(world, race.route), size: 38, weight: 800, colour: COLOUR.text },
          { text: `${race.route.laps} ${race.route.laps === 1 ? 'lap' : 'laps'}  ·  ${km.toFixed(1)} km a lap`, size: SIZE.body },
          { text: `${controlName('confirm')} - skip`, size: SIZE.label },
        ]);
      } else {
        const y = this.fromMiddle(130);
        panel(ctx, this.centre - 75, y, 150, 130);
        this.say(String(Math.max(1, Math.ceil(race.countdown))), this.centre, y + 103, 104, 800, COLOUR.text, 'center');
      }
      return;
    }

    if (race.state === 'finished') {
      const lines: Line[] = [
        {
          text: race.won ? 'YOU WIN' : 'YOU LOSE',
          size: SIZE.big,
          weight: 800,
          colour: race.won ? COLOUR.good : COLOUR.bad,
        },
        // What just happened, in the terms the event was scored in.
        {
          text: race.isSpeedRun
            ? `${Math.round(race.average * DISPLAY_MAX_KMH)} km/h average, ` +
              `target ${Math.round(race.targetAverage * DISPLAY_MAX_KMH)}`
            : `${ORDINALS[race.position] ?? race.position} of ${race.runners}${race.outOfTime ? '  ·  out of time' : ''}`,
          size: SIZE.title,
          colour: COLOUR.text,
        },
      ];
      if (!race.won) {
        // By place, as the part is: a lost speed run has a position of 1.
        if (race.place !== null && race.place <= 2) {
          lines.push({ text: 'A part earned anyway - top two counts', size: SIZE.body });
        }
        lines.push(...this.again(world));
      }
      this.notice('middle', race.won ? COLOUR.good : COLOUR.bad, lines);
      return;
    }

    // Racing. A speed run is scored on one number, so it gets the whole
    // middle of the screen: it is the game in that mode, not a readout.
    const route = race.route;
    if (!route) return;

    if (race.isSpeedRun) {
      this.speedRun(world);
      this.arrow(world);
      return;
    }

    this.lastCall(world);

    // A sprint has no laps (#397): how far is left is the number that matters.
    const sprint = route.kind === 'sprint';
    const left = (guideLeft(world) ?? 0) / UNITS_PER_METRE / 1000;
    const place = race.position;
    const w = 272;
    const h = sprint ? 40 : 62;
    const x = this.centre - w / 2;
    const y = this.fromTop(h);
    panel(ctx, x, y, w, h);
    this.say(sprint ? 'KM' : 'LAP', x + 20, y + 28, SIZE.label, 700, COLOUR.soft);
    this.say(sprint ? left.toFixed(1) : `${Math.min(route.laps, race.lap + 1)}/${route.laps}`, x + 50, y + 30, 26, 800, COLOUR.text);
    this.say('POS', x + 134, y + 28, SIZE.label, 700, COLOUR.soft);
    this.say(`${ORDINALS[place] ?? place}/${race.runners}`, x + 166, y + 30, 26, 800, place === 1 ? COLOUR.good : COLOUR.hot);
    // And how far to the flag over every lap still to run, the owner's ask on
    // the route line (#443): the lap count says where you are, not how far.
    if (!sprint) this.say(`${left.toFixed(1)} km to the finish`, this.centre, y + 52, SIZE.body, 600, COLOUR.soft, 'center');

    this.arrow(world);
  }

  /** The way back into a race just lost: one press, or the line to its start. */
  private again(world: CityWorld): Line[] {
    const route = world.canRetry;
    if (!route) return [];
    const lines: Line[] = [
      { text: `${controlName('confirm')}  -  race again from the start line`, size: SIZE.title, weight: 800, colour: COLOUR.warn },
    ];
    // Only when the line is to there, and not to somewhere they chose.
    if (world.marker?.label === route.name) lines.push({ text: 'or follow the line back to it', size: SIZE.body });
    return lines;
  }

  /** Said wherever the rival is offered, when they are holding back (`easeFor`). */
  private easing(world: CityWorld): Line[] {
    const rival = world.currentRival;
    if (!rival || world.rivalEases === 0) return [];
    return [
      { text: `${world.rivalEases} losses to ${rival.name}: they and the police will hold back a little`, size: SIZE.body, colour: COLOUR.good },
    ];
  }

  /** The clock on a slow finish, once everybody else is home. */
  private lastCall(world: CityWorld): void {
    const left = world.race.lastCall;
    if (left === null) return;
    const seconds = Math.ceil(left);
    this.notice('top', COLOUR.warn, [
      {
        text: `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')} TO FINISH`,
        size: SIZE.title,
        weight: 800,
        colour: COLOUR.warn,
      },
      { text: 'the rest of the field is home', size: SIZE.body },
    ]);
  }

  /** What can be started from here, or the nearest start line there is. */
  private offer(world: CityWorld): void {
    // The Quick Menu lists the events itself, and a bust or the river is over it.
    if (this.wheel || world.busted || world.dunked > 0) return;
    if (world.canRetry) {
      this.notice('foot', COLOUR.warn, this.again(world));
      return;
    }
    // The same order ENTER is read in: a race the rival will take beats an
    // ambush on the same spot. The HUD used to ask the other way round, and
    // on the Marrow Field Run's start - where an ambush spot sits on the
    // line - it offered the ambush while ENTER started the race.
    const racing = world.atRivalStart !== null || world.atStartLine !== null;
    const spot = racing ? null : world.atAmbush;
    const start = `${controlName('confirm')} or BURNOUT  -  `;
    if (spot) {
      this.notice('foot', COLOUR.bad, [
        { text: `AMBUSH  ·  HEAT ${spot.level}`, size: SIZE.title, weight: 800, colour: COLOUR.bad },
        { text: `${start}surrounded, engine off, get out`, size: SIZE.body, colour: COLOUR.text },
      ]);
      return;
    }

    // A rival's own line (#419): who, and what they drive.
    const rivalStart = world.atRivalStart;
    const challenger = world.currentRival;
    if (rivalStart && challenger) {
      this.notice('foot', RIVAL_COLOUR, [
        {
          text: `RIVAL  ·  #${challenger.rank} ${challenger.name.toUpperCase()}  ·  ${rivalStart.name.toUpperCase()}`,
          size: SIZE.title,
          weight: 800,
          colour: RIVAL_COLOUR,
        },
        {
          text: `${start}${rivalStart.laps} laps, then wreck the ${challenger.car} to take it`,
          size: SIZE.body,
          colour: COLOUR.text,
        },
        ...this.easing(world),
        ...this.purse(world),
      ]);
      return;
    }

    const route = world.atStartLine;
    if (!route) {
      // Not while they are after you: that is no time for directions to a race.
      if (world.police.state !== 'clear') return;
      // Near one, but not on it. The invite below only shows inside
      // `ROUTE_START_RANGE`, which is 28 m - no help at all when the problem
      // is finding a start line rather than reading one (#213). This is the
      // approach: near enough to steer for, quiet enough not to be a nag.
      let near: CityRoute | null = null;
      // Four times the range you can start from, not more: the six starts
      // sit within about 1.5 km of the middle of the map, so a wider cue
      // would be on screen most of the time downtown - and a prompt that is
      // always there is a prompt nobody reads.
      let gap = ROUTE_START_RANGE * 4;
      for (const candidate of world.city.routes) {
        const away = Math.hypot(candidate.start.x - world.x, candidate.start.z - world.z);
        if (away < gap) {
          gap = away;
          near = candidate;
        }
      }
      if (!near) return;
      this.notice('foot', near.kind === 'speedrun' ? COLOUR.hot : COLOUR.accent, [
        {
          text: `${called(world, near)}  ${Math.round(gap / UNITS_PER_METRE)} m  -  drive onto the marker`,
          size: SIZE.body,
          colour: COLOUR.text,
        },
      ]);
      return;
    }
    // This car's event here (M12), under its own name. A car without one
    // on this route says so rather than offering a race that will not start.
    const event = world.eventOn(route);
    const title: Line = {
      text: `${(event?.name ?? route.name).toUpperCase()}   ${route.kind === 'speedrun' ? 'SPEED RUN' : route.kind === 'sprint' ? 'SPRINT' : 'CIRCUIT'}`,
      size: SIZE.title,
      weight: 800,
      colour: COLOUR.text,
    };
    if (!event) {
      this.notice('foot', COLOUR.warn, [
        title,
        { text: `No event here for the ${world.car.name}`, size: SIZE.body, colour: COLOUR.warn },
      ]);
      return;
    }
    const lines = [title];
    const best = world.results.get(event.id);
    if (best !== undefined) {
      lines.unshift({
        text: `${route.name.toUpperCase()}  ·  BEST ${ORDINALS[best]?.toUpperCase() ?? best}`,
        size: SIZE.label,
        colour: best === 1 ? COLOUR.good : COLOUR.soft,
      });
    }
    // An ordinary race (#419): open to anyone, and over at the finish.
    lines.push({
      text:
        start +
        (route.kind === 'speedrun'
          ? 'one lap, on average speed'
          : route.kind === 'sprint'
            ? `${(route.length / UNITS_PER_METRE / 1000).toFixed(1)} km to the finish against a field of ${FIELD_SIZE + 1}`
            : `${route.laps} laps against a field of ${FIELD_SIZE + 1}`),
      size: SIZE.body,
      colour: COLOUR.text,
    });
    this.notice('foot', COLOUR.accent, [...lines, ...this.purse(world)]);
  }

  /** How hard, and what each place pays (#357), before you commit to it. */
  private purse(world: CityWorld): Line[] {
    const card = world.eventCard;
    if (!card) return [];
    const places = card.purse.map((rep, i) => `${['1ST', '2ND', '3RD'][i]} ${rep.toLocaleString('en-US')}`);
    return [
      {
        text: `${card.difficulty}   ·   ${places.join('   ')}  REP`,
        size: SIZE.body,
        weight: 700,
        colour: card.difficulty === 'EASY' ? COLOUR.good : card.difficulty === 'MEDIUM' ? COLOUR.warn : COLOUR.bad,
      },
    ];
  }

  /**
   * Running a rival down for their car (#66).
   *
   * Two numbers and a bar: how long you have, how far off they are, and how
   * close the car is to giving up. The bar is the one that matters - the whole
   * second half is "hit them again", and a fight with no visible progress is a
   * fight nobody believes is going anywhere.
   */
  private claim(world: CityWorld): void {
    const { ctx } = this;
    const claim = world.claim;

    if (claim.state !== 'running') {
      const took = claim.state === 'won';
      const lines: Line[] = [
        { text: took ? 'CAR CLAIMED' : 'THEY GOT AWAY', size: SIZE.big, weight: 800, colour: took ? COLOUR.good : COLOUR.bad },
        {
          text: took ? `${claim.rival?.car ?? 'their car'} is yours` : `Beat ${claim.rival?.name ?? 'them'} again for another go`,
          size: SIZE.title,
          colour: COLOUR.text,
        },
      ];
      if (!took && claim.hurt) {
        lines.push({
          text: `Their car stays ${Math.round(claim.hurt.damage * 100)}% wrecked until then`,
          size: SIZE.body,
          colour: COLOUR.warn,
        });
      }
      lines.push(...this.again(world));
      this.notice('middle', took ? COLOUR.good : COLOUR.bad, lines);
      return;
    }

    // And what happens next, which is the half the playtest was missing
    // (#219). Winning a circuit does not move the ladder: the rival runs and
    // has to be caught (#66), so the win comes down onto a pursuit that has
    // already started. Saying nothing about that made a win read as the game
    // doing something inexplicable.
    if (world.race.state === 'finished' && world.race.won) {
      this.notice('middle', COLOUR.good, [
        { text: 'YOU WIN', size: SIZE.big, weight: 800, colour: COLOUR.good },
        {
          text: `#${claim.rival?.rank} ${claim.rival?.name.toUpperCase()} IS RUNNING - RUN THEM DOWN`,
          size: SIZE.body,
          weight: 700,
          colour: COLOUR.warn,
        },
      ]);
    }

    const runner = claim.runner;
    const gap = runner ? Math.hypot(runner.x - world.x, runner.z - world.z) : 0;
    const losing = gap > CLAIM_LOSE_RANGE;
    const w = 300;
    const x = this.centre - w / 2;
    const y = this.fromTop(78);
    panel(ctx, x, y, w, 78, losing ? COLOUR.bad : RIVAL_COLOUR);
    this.say(`WRECK ${claim.rival?.name.toUpperCase() ?? 'THEM'}`, this.centre, y + 24, 20, 800, RIVAL_COLOUR, 'center');
    this.say('THEIR DAMAGE', x + PAD, y + 45, SIZE.label, 700, COLOUR.soft);
    meter(ctx, x + 112, y + 36, w - 112 - PAD - 40, 9, claim.damage, COLOUR.bad);
    this.say(`${Math.round(claim.damage * 100)}%`, x + w - PAD, y + 45, SIZE.label, 700, COLOUR.text, 'right');
    this.say(
      `${Math.round(claim.left)}s   ·   ${Math.round(gap / UNITS_PER_METRE)} m${losing ? '   ·   LOSING THEM' : ''}`,
      this.centre,
      y + 67,
      SIZE.body,
      700,
      losing ? COLOUR.bad : COLOUR.text,
      'center',
    );
  }

  /**
   * The ambush clock, and how it ended (#92).
   *
   * A clock and not a bar: there is no target to be measured against, only
   * how long they had you, which is the number worth remembering.
   */
  private ambush(world: CityWorld): void {
    const run = world.ambush;

    if (run.state === 'running') {
      // The clock against the target (#358): the reference puts the target
      // top-left and your time top-right; here they share the top, the target
      // small and the time big, and the time turns from white to red once the
      // target has gone.
      const over = run.elapsed > run.target;
      this.notice('top', COLOUR.bad, [
        { text: `AMBUSH  ·  TARGET ${run.target.toFixed(1)}${over ? '  ·  LATE' : ''}`, size: SIZE.label, weight: 700 },
        { text: run.elapsed.toFixed(1), size: 40, weight: 800, colour: over ? COLOUR.bad : COLOUR.text },
      ]);
      return;
    }

    const escaped = run.state === 'escaped';
    const won = escaped && run.inTime;
    const colour = won ? COLOUR.good : escaped ? COLOUR.warn : COLOUR.bad;
    const lines: Line[] = [
      { text: won ? 'CLEAR' : escaped ? 'OUT, TOO LATE' : 'CAUGHT', size: SIZE.big, weight: 800, colour },
    ];
    if (escaped) {
      lines.push({
        text: `out in ${run.elapsed.toFixed(1)}s of ${run.target.toFixed(1)} at heat ${run.level}`,
        size: SIZE.title,
        colour: COLOUR.text,
      });
    }
    this.notice('middle', colour, lines);
  }

  /**
   * The running average, and the one it has to beat (#72).
   *
   * Big, because it is the whole game in this mode. A speed run scored on a
   * number the player cannot see is a race with the result hidden until the
   * end, and the tension of it is watching a bad corner cost you.
   */
  private speedRun(world: CityWorld): void {
    const { ctx } = this;
    const race = world.race;
    const average = Math.round(race.average * DISPLAY_MAX_KMH);
    const target = Math.round(race.targetAverage * DISPLAY_MAX_KMH);
    const beating = race.average >= race.targetAverage;
    const colour = beating ? COLOUR.good : COLOUR.hot;

    const w = 288;
    const x = this.centre - w / 2;
    const y = this.fromTop(104);
    panel(ctx, x, y, w, 104, colour);
    this.say('AVERAGE', this.centre, y + 19, SIZE.label, 700, COLOUR.soft, 'center');
    this.say(String(average), this.centre, y + 62, 48, 800, colour, 'center');
    this.say(`target ${target} km/h  ·  ${beating ? 'ahead' : 'behind'}`, this.centre, y + 80, SIZE.body, 600, COLOUR.text, 'center');

    // A bar, so how far off it you are is readable without doing arithmetic
    // at two hundred kilometres an hour.
    const bar = w - PAD * 2;
    meter(ctx, x + PAD, y + 90, bar, 6, race.average / Math.max(0.01, race.targetAverage) / 1.3, colour);
    // Where the target sits on it.
    ctx.fillStyle = COLOUR.text;
    ctx.fillRect(x + PAD + bar / 1.3 - 1, y + 87, 2, 12);
  }

  /**
   * An arrow at the top of the screen pointing at the next gate.
   *
   * Relative to where the car is pointing, not to north: the question it
   * answers is "which way now", and a compass makes the driver do the
   * subtraction at the moment they are busiest.
   */
  private arrow(world: CityWorld): void {
    const { ctx } = this;
    const gate = world.race.target;
    if (!gate) return;

    const dx = gate.x - world.x;
    const dz = gate.z - world.z;
    const bearing = Math.atan2(dx, dz) - world.heading;
    const gap = Math.hypot(dx, dz);

    ctx.save();
    ctx.translate(this.centre, this.fromTop(46) + 24);
    ctx.rotate(-bearing);
    ctx.beginPath();
    ctx.moveTo(0, -22);
    ctx.lineTo(15, 14);
    ctx.lineTo(0, 6);
    ctx.lineTo(-15, 14);
    ctx.closePath();
    // Brighter the closer the gate is, so it reads as an approach.
    ctx.fillStyle = gap < ROUTE_START_RANGE * 4 ? COLOUR.good : COLOUR.accent;
    // An outline, because cyan on a noon sky is two pale blues.
    ctx.strokeStyle = COLOUR.solid;
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.fill();
    ctx.restore();
  }

  /**
   * The Quick Menu, drawn over the running game (#90, #420).
   *
   * Over and not instead of: the world keeps moving underneath, which is the
   * entire point of it. Drawn the way the reference's in-drive menu is, from a
   * frame of it the owner supplied: a stack of slanted dark bars in the top
   * left, reading as a path - QUICK MENU, then the branch, then its rows - the
   * row under the cursor lit, a tick on what is fitted and a padlock on what is
   * not earned, and the car's fitted parts down the right while customising.
   */
  private quickWheel(world: CityWorld): void {
    const { ctx } = this;
    const wheel = this.wheel;
    if (!wheel) {
      // Cleared, or the rows keep answering touches after the panel has gone.
      if (this.touch) this.touch.regions = [];
      return;
    }

    const view = wheel.view(world);
    const x = EDGE;
    const width = 450;
    const top = 90;
    const row = 27;
    const first = top + view.path.length * row + 6;

    // Published for touch (#89): the path at the top is the way back, and each
    // row is a tap on it. Only this knows where they ended up.
    if (this.touch) {
      this.touch.regions = [
        { id: 'wheel:branch', x, y: top, w: width, h: view.path.length * row },
        ...view.rows.map((_, i) => ({ id: `wheel:${i}`, x, y: first + i * row, w: width, h: row })),
      ];
    }

    /** A slanted bar: the panel's own shape, cut over its whole height. */
    const bar = (bx: number, by: number, w: number, fill: string) => {
      angled(ctx, bx, by, w, row - 4, row - 4);
      ctx.fillStyle = fill;
      ctx.fill();
    };

    // The path: the menu's name, then each level you have gone into.
    view.path.forEach((step, i) => {
      const y = top + i * row;
      const last = i === view.path.length - 1;
      bar(x, y, i === 0 ? 190 : 300, i === 0 ? COLOUR.accent : COLOUR.solid);
      const count = last && view.total > view.rows.length
        ? `   ${view.from + 1}-${view.from + view.rows.length} of ${view.total}`
        : '';
      this.say(step.toUpperCase() + count, x + 22, y + 17, i === 0 ? SIZE.body : 13, 800, i === 0 ? INK : COLOUR.text);
    });

    for (let i = 0; i < view.rows.length; i++) {
      const entry = view.rows[i];
      const y = first + i * row;
      const on = i === view.cursor;
      const ink = on ? INK : entry.available ? COLOUR.text : COLOUR.soft;
      // The row under the cursor is lit, as the reference lights it. What
      // cannot be picked keeps its dark bar and dims its words: a bar you can
      // see the street through is a row nobody can read.
      bar(x + 16, y, width - 16, on ? (entry.available ? '#f2fbff' : '#a9bcc6') : COLOUR.solid);
      this.say(entry.label.toUpperCase(), x + 36, y + 16, 13, 700, ink);
      this.say(entry.detail, x + width - 44, y + 16, SIZE.label, 600, on ? INK : COLOUR.soft, 'right');

      if (entry.mark === 'fitted') {
        ctx.strokeStyle = on ? '#0f7a37' : COLOUR.good;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(x + width - 34, y + 11);
        ctx.lineTo(x + width - 28, y + 17);
        ctx.lineTo(x + width - 18, y + 5);
        ctx.stroke();
      } else if (entry.mark === 'locked') {
        ctx.strokeStyle = ink;
        ctx.fillStyle = ink;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(x + width - 26, y + 9, 4, Math.PI, 0);
        ctx.stroke();
        ctx.fillRect(x + width - 32, y + 9, 12, 8);
      } else if (on && entry.opens) {
        // Right does something here.
        ctx.fillStyle = '#0f6f92';
        ctx.beginPath();
        ctx.moveTo(x + width - 32, y + 5);
        ctx.lineTo(x + width - 22, y + 11);
        ctx.lineTo(x + width - 32, y + 17);
        ctx.closePath();
        ctx.fill();
      }
    }

    const hintY = first + view.rows.length * row + 2;
    const hint = `${controlName('quick')} select   ${controlName('quickBack')} back   ${controlName('quickRow')} move`;
    ctx.font = type(SIZE.label);
    bar(x + 16, hintY, Math.max(250, ctx.measureText(hint).width + 40), COLOUR.panel);
    this.say(hint, x + 36, hintY + 16, SIZE.label, 600, COLOUR.soft);

    if (wheel.branch === 'mods' && wheel.depth === 1) this.loadout(world);
  }

  /** The car's fitted parts, down the right while customising it (#420). */
  private loadout(world: CityWorld): void {
    const { ctx } = this;
    const fitted = MODS.filter((mod) => world.finds.isFitted(world.car.id, mod.id));
    const lines = fitted.length > 0 ? fitted.map((mod) => mod.name.toUpperCase()) : ['STOCK'];
    const w = 250;
    const h = 38 + lines.length * 22;
    const x = this.touch?.active ? 500 : WIDTH - 26 - w;
    const y = HEIGHT - 16 - this.lift - h;
    panel(ctx, x, y, w, h);
    this.say(world.car.name, x + PAD, y + 24, SIZE.body, 800, COLOUR.accent);
    lines.forEach((line, i) => this.say(line, x + PAD, y + 48 + i * 22, 13, 700, COLOUR.text));
  }

  /**
   * The story's line (#362), under the action and over it at once: centred in
   * the lower third where a subtitle goes, on a band dark enough to read over
   * a lit street, and faded in and out so it arrives rather than appears.
   */
  private storyCaption(world: CityWorld): void {
    const line = world.story.current;
    // The Quick Menu is where this goes, and it is what is being read.
    if (!line || this.wheel) return;
    const { ctx } = this;
    const fade = Math.min(1, line.left * 1.5, (STORY_HOLD - line.left) * 3);
    ctx.globalAlpha = Math.max(0, fade);
    this.foot = Math.min(this.foot, this.spoken);
    this.notice(
      'foot',
      COLOUR.accent,
      this.wrap(line.text, 16, 480).map((text) => ({ text, size: 16, colour: COLOUR.text })),
    );
    ctx.globalAlpha = 1;
  }

  /**
   * What the police are saying (#76).
   *
   * Down the left, above the speed, styled as radio traffic. It is a tell and
   * not decoration: a roadblock is called before it is in sight and an
   * support before it can be heard, so this is where the player finds out what
   * is about to happen to them.
   */
  private radio(world: CityWorld): void {
    const { ctx } = this;
    const lines = world.radio.recent;
    if (lines.length === 0) return;
    // Lifted over the thumb buttons, it would be in the Quick Menu's rows.
    if (this.wheel && this.touch?.active) return;

    const x = EDGE;
    // Over the nitrous counters, with room kept for two of them so that the
    // words do not jump each time one comes or goes.
    const base = this.dash - GAP - Math.max(2, world.nitroCounters.active.length) * 26;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[lines.length - 1 - i];
      // Newest at the bottom of the stack and brightest; the older ones fade
      // up and out.
      const y = base - 24 - i * 26;
      ctx.globalAlpha = Math.max(0, Math.min(1, (RADIO_HOLD - line.age) / 1.2)) * (1 - i * 0.15);
      ctx.font = type(13);
      const colour = VOICES[line.from] ?? VOICES.unit;
      const wide = 94 + ctx.measureText(line.text).width + PAD;
      this.spokenEnd = Math.max(this.spokenEnd, x + wide);
      panel(ctx, x, y, wide, 24, colour);
      this.say(line.from.toUpperCase(), x + PAD, y + 17, SIZE.label, 800, colour);
      this.say(line.text, x + 94, y + 17, 13, 600, COLOUR.text);
    }
    ctx.globalAlpha = 1;
    // The bottom's middle stack passes over it rather than through it.
    this.spoken = base - lines.length * 26;
  }

  /**
   * The on-screen controls (#89).
   *
   * Drawn last so nothing covers them, and only once a finger has actually
   * touched the screen - a desktop player should never see a thumbpad.
   */
  private buttons(): void {
    const { ctx } = this;
    const touch = this.touch;
    if (!touch?.active) return;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const button of touch.buttons) {
      ctx.beginPath();
      ctx.arc(button.x, button.y, button.r, 0, Math.PI * 2);
      ctx.fillStyle = button.down ? 'rgba(127, 227, 255, 0.45)' : 'rgba(7, 13, 21, 0.55)';
      ctx.fill();
      ctx.strokeStyle = button.down ? COLOUR.accent : 'rgba(127, 227, 255, 0.55)';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = COLOUR.text;
      ctx.font = type(button.label.length > 1 ? 15 : 24, 700);
      ctx.fillText(button.label, button.x, button.y);
    }
    ctx.textBaseline = 'alphabetic';
  }

  /**
   * Where you asked to be pointed (#90).
   *
   * A chevron on the rim of the minimap and a distance under it, so a
   * destination two kilometres away is still a direction rather than a dot off
   * the edge of a 280 m circle. The distance is by road when there is a way
   * worked out (`guideLeft`), since that is what the line on the road follows.
   */
  private marker(world: CityWorld, cx: number, cy: number, radius: number): void {
    const { ctx } = this;
    const marker = world.marker;
    if (!marker) return;

    const dx = marker.x - world.x;
    const dz = marker.z - world.z;
    const gap = Math.hypot(dx, dz);
    const bearing = Math.atan2(dx, dz) - world.heading;
    const at = Math.min(radius - 12, gap * (radius / MINIMAP_RANGE));

    // Mirrored like everything else on the map, and the arrow's own rotation
    // with it: the shape points up, and the rotation that takes up to
    // (-sin, -cos) is minus the bearing.
    ctx.save();
    ctx.translate(cx - Math.sin(bearing) * at, cy - Math.cos(bearing) * at);
    ctx.rotate(-bearing);
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(6, 5);
    ctx.lineTo(-6, 5);
    ctx.closePath();
    ctx.fillStyle = '#7fe3ff';
    ctx.fill();
    ctx.restore();

    const text = `${(Math.round((guideLeft(world) ?? gap) / UNITS_PER_METRE / 100) / 10).toFixed(1)} km  ${marker.label}`;
    ctx.font = type(SIZE.label, 700);
    // From the right-hand edge, so a long name runs inwards and not off the screen.
    const w = Math.max(MINIMAP_SIZE, ctx.measureText(text).width + PAD * 2);
    panel(ctx, cx + radius - w, cy + radius + 8, w, 24);
    this.say(text, cx + radius - w / 2, cy + radius + 25, SIZE.label, 700, COLOUR.accent, 'center');
  }

  /**
   * The collection map (#93): the whole city, and everything still out there.
   *
   * The minimap answers "what is the next corner"; this answers "where have I
   * not been". They are different questions and a 280 m circle cannot answer
   * the second one.
   */
  private map(world: CityWorld): void {
    const { ctx } = this;
    const bounds = world.city.bounds;
    const width = bounds.maxX - bounds.minX;
    const depth = bounds.maxZ - bounds.minZ;

    const inset = 40;
    // Between the panels, not under them. See `MAP_LEGEND_W`.
    const left = MAP_EDGE + MAP_LEGEND_W + MAP_GAP;
    const right = MAP_EDGE + MAP_KEYS_W + MAP_GAP;
    const room = WIDTH - left - right;
    const scale = Math.min(room / width, (HEIGHT - inset * 2) / depth);
    const originX = left + (room - width * scale) / 2;
    const originY = HEIGHT / 2 - (depth * scale) / 2;
    // North up, and the same way round as `npm run city` draws it: two maps of
    // one city that disagree about which way is up are worth less than either.
    // North up *and* east left, which is what a map seen from above with +z up
    // the screen actually is - see `mapping.ts`. This drew +x rightwards and
    // was mirrored east to west, which is what "the map seems flipped" meant.
    const names: { text: string; x: number; y: number; colour: string }[] = [];
    const px = (x: number) => originX + (bounds.maxX - x) * scale;
    const py = (z: number) => originY + (bounds.maxZ - z) * scale;

    ctx.fillStyle = 'rgba(6, 10, 16, 0.88)';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    // The bay and the river first. Without them the map is a grid of lines
    // that could be any city; with them it is Kestrel Bay, and the bridges are
    // where the lines cross the water.
    for (const body of world.city.water) {
      if (body.outline.length < 3) continue;
      ctx.beginPath();
      ctx.moveTo(px(body.outline[0].x), py(body.outline[0].z));
      for (const point of body.outline.slice(1)) ctx.lineTo(px(point.x), py(point.z));
      ctx.closePath();
      ctx.fillStyle = 'rgba(24, 58, 88, 0.85)';
      ctx.fill();
    }

    // Only the roads that give the city a shape. Three thousand street pieces
    // at this scale is a grey rectangle.
    ctx.lineWidth = 1;
    for (const road of world.city.roads) {
      // Ramps included, and they are the reason: they are the only way between
      // the street and the interstate, and skipping them drew the loop as a
      // ring nobody can get onto. Streets stay out - three thousand of them at
      // this scale is a grey rectangle.
      const a = world.city.nodes[road.a].pos;
      const b = world.city.nodes[road.b].pos;
      // The railway is drawn as track, street or not: a way out of a pursuit
      // that the map does not show is one nobody takes.
      if (road.surface === 'rail') {
        track(ctx, px(a.x), py(a.z), px(b.x), py(b.z), 1.2);
        ctx.lineWidth = 1;
        continue;
      }
      if (road.class === 'street') continue;
      ctx.strokeStyle =
        road.class === 'interstate'
          ? 'rgba(200, 135, 214, 0.75)'
          : road.class === 'ramp'
            ? '#e6b3ff'
            : 'rgba(150, 160, 170, 0.5)';
      ctx.lineWidth = road.class === 'ramp' ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(px(a.x), py(a.z));
      ctx.lineTo(px(b.x), py(b.z));
      ctx.stroke();
    }

    for (const item of world.city.collectibles) {
      if (!world.collectibles.known.has(item.id)) continue;
      const done =
        item.kind === 'billboard'
          ? world.collectibles.smashed.has(item.id)
          : world.collectibles.clocked.has(item.id);
      ctx.fillStyle = done
        ? 'rgba(255, 255, 255, 0.22)'
        : item.kind === 'billboard'
          ? '#ff9f45'
          : '#ffd166';
      const size = item.kind === 'billboard' ? 4 : 3;
      ctx.fillRect(px(item.at.x) - size / 2, py(item.at.z) - size / 2, size, size);
    }

    // Where the events are. A circuit you have to stumble across is a circuit
    // nobody runs.
    for (const route of world.city.routes) {
      ctx.strokeStyle =
        route.kind === 'speedrun' ? 'rgba(255, 159, 69, 0.4)' : 'rgba(127, 227, 255, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(px(route.points[0].x), py(route.points[0].z));
      for (const point of route.points.slice(1)) ctx.lineTo(px(point.x), py(point.z));
      if (route.kind !== 'sprint') ctx.closePath();
      ctx.stroke();

      // The start, and it has to be unmistakable. A 4 px dot in the route's own
      // colour was already here and the playtest still reported the starts as
      // missing from this map, for two reasons worth keeping: a cyan dot is
      // what a parked car looks like, and nothing said the dot meant anything.
      // So it is a ring with a filled centre - a shape nothing else on either
      // map uses - and it carries the route's name.
      const sx = px(route.start.x);
      const sy = py(route.start.z);
      this.target(sx, sy, route.kind === 'speedrun' ? '#ff9f45' : '#7fe3ff');

      // Named, because "drive to the cyan ring" is a worse instruction than
      // "drive to Harbour Loop" - and the Quick Wheel lists them by name, so
      // the map and the wheel say the same word.
      //
      // On whichever side of the marker the name fits: an event near the right
      // edge had its label run off the map, which is how "Ironworks Loop" read
      // as "IRONW".
      names.push({ text: called(world, route), x: sx, y: sy, colour: COLOUR.text });
    }

    // The rival who will race you, on their own line (#419). Only once they
    // will: a marker for a race you cannot start is a marker that lies.
    const rivalRoute = world.rivalRoute;
    const rival = world.currentRival;
    if (rivalRoute && rival) {
      const sx = px(rivalRoute.start.x);
      const sy = py(rivalRoute.start.z);
      this.target(sx, sy, RIVAL_COLOUR);
      names.unshift({ text: `#${rival.rank} ${rival.name.toUpperCase()}`, x: sx, y: sy, colour: RIVAL_COLOUR });
    }

    // The one running from you, on the full map as well: a claim can take you
    // across the city and the minimap only reaches so far (#66).
    const running = world.claim.runner;
    if (running) {
      ctx.beginPath();
      ctx.arc(px(running.x), py(running.z), 5, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // The field, while there is one (#217). Only during a race, which is why it
    // can share white with the things that are always there: for the two
    // minutes these exist, a white dot on the map is a car you are racing.
    for (const car of world.race.field) {
      if (car.out) continue;
      ctx.beginPath();
      ctx.arc(px(car.x), py(car.z), 4, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
    }

    // Where the traps are, with the heat they spring at. A ring rather than a
    // dot (#181): red already means the Enforcer, and a place you can choose
    // to drive to is not a car coming the other way. No two things on either
    // map now share a colour *and* a shape.
    for (const spot of world.openAmbushes) {
      ctx.strokeStyle = '#ff5a45';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px(spot.at.x), py(spot.at.z), 5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#ff5a45';
      ctx.font = type(SIZE.label, 800);
      ctx.textAlign = 'left';
      ctx.fillText(String(spot.level), px(spot.at.x) + 7, py(spot.at.z) + 4);
    }
    ctx.textAlign = 'center';
    // The repair shops, which is where a pursuit gets taken when the car has
    // had enough.
    for (const shop of world.city.repairs) {
      ctx.strokeStyle = '#5adc82';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(px(shop.at.x) - 4, py(shop.at.z));
      ctx.lineTo(px(shop.at.x) + 4, py(shop.at.z));
      ctx.moveTo(px(shop.at.x), py(shop.at.z) - 4);
      ctx.lineTo(px(shop.at.x), py(shop.at.z) + 4);
      ctx.stroke();
    }

    // Cars still parked out there. Drawn bigger and brighter than a billboard
    // because they are worth crossing the map for and a billboard is not.
    for (const find of world.finds.spotted) {
      ctx.beginPath();
      ctx.arc(px(find.at.x), py(find.at.z), 5, 0, Math.PI * 2);
      ctx.fillStyle = FIND_COLOUR;
      ctx.fill();
    }

    // The way to the marker, across the whole city - which is where it is
    // worth seeing, because that is the screen you open to decide where to go.
    if (world.markerPath.length > 1) {
      ctx.beginPath();
      ctx.moveTo(px(world.markerPath[0].x), py(world.markerPath[0].z));
      for (const point of world.markerPath.slice(1)) ctx.lineTo(px(point.x), py(point.z));
      ctx.strokeStyle = 'rgba(127, 227, 255, 0.8)';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
    if (world.marker) {
      ctx.beginPath();
      ctx.arc(px(world.marker.x), py(world.marker.z), 7, 0, Math.PI * 2);
      ctx.strokeStyle = '#7fe3ff';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // You, and unmistakably (#181). It used to be a cyan dot the size of a
    // parked car, on a map with seven parked cars on it, and the playtest
    // comment was "make it easy to see the player - I am not sure I can". It
    // is drawn last, in white, pointing the way the car is pointing, with a
    // ring around it that nothing else has.
    const mx = px(world.x);
    const my = py(world.z);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(mx, my, 13, 0, Math.PI * 2);
    ctx.stroke();

    ctx.save();
    ctx.translate(mx, my);
    // North-up map, so the arrow carries the heading rather than the map -
    // and minus it, for the same mirror as everything else.
    ctx.rotate(-world.heading);
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(6, 7);
    ctx.lineTo(0, 4);
    ctx.lineTo(-6, 7);
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.restore();

    // The heat beside each ambush is a name as well: nothing is written over it.
    const taken = world.openAmbushes.map((spot) => ({ x0: px(spot.at.x) - 6, x1: px(spot.at.x) + 16, y0: py(spot.at.z) - 6, y1: py(spot.at.z) + 6 }));
    this.names(names, taken, originX, originX + width * scale);
    this.legend(world);

    this.say('KESTREL BAY', originX + (width * scale) / 2, 28, 18, 800, COLOUR.text, 'center');
    // The counts are the goal; the pins are what you have found. Said out
    // loud, or a map with four pins and "57 billboards left" under it
    // reads as a map that is not working.
    this.say(
      `${world.collectibles.remaining} billboards left  ·  ` +
        `${world.collectibles.cameras.length - world.collectibles.clockedCount} cameras unclocked` +
        `  ·  ${world.finds.waiting.length} cars still parked` +
        `   (only what you have driven past is marked)`,
      WIDTH / 2,
      HEIGHT - 14,
      SIZE.label,
      600,
      COLOUR.soft,
      'center',
    );
  }

  /**
   * The names on the map, each on whichever side of its marker is free.
   *
   * Seventeen events in one city, several of them starting a few streets apart:
   * all written to the right of their rings, half were printed through each
   * other. The first place that touches no other name and no ring wins, and the
   * last resort is the one place that is at least on the map.
   */
  private names(
    names: { text: string; x: number; y: number; colour: string }[],
    taken: { x0: number; x1: number; y0: number; y1: number }[],
    minX: number,
    maxX: number,
  ): void {
    const { ctx } = this;
    ctx.font = type(SIZE.label, 700);
    const boxes = [
      ...taken,
      ...names.map((name) => ({ x0: name.x - 7, x1: name.x + 7, y0: name.y - 7, y1: name.y + 7 })),
    ];
    for (const name of names) {
      const w = ctx.measureText(name.text).width;
      const spots: [number, number][] = [];
      for (const dy of [0, -11, 11, -20, 20, -32, 32, -44, 44]) {
        spots.push([name.x + 11, name.y + dy], [name.x - 11 - w, name.y + dy], [name.x - w / 2, name.y + dy]);
      }
      const box = ([x, y]: [number, number]) => ({ x0: x - 2, x1: x + w + 2, y0: y - 6, y1: y + 6 });
      const inside = spots.filter(([x]) => x >= minX && x + w <= maxX);
      const spot =
        inside.find((at) => {
          const b = box(at);
          return !boxes.some((o) => b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0);
        }) ??
        inside[0] ??
        spots[0];
      boxes.push(box(spot));
      // Joined to its ring once it is too far off to be obvious.
      if (Math.abs(spot[1] - name.y) > 20) {
        ctx.strokeStyle = COLOUR.soft;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(name.x, name.y + Math.sign(spot[1] - name.y) * 8);
        ctx.lineTo(Math.max(spot[0], Math.min(spot[0] + w, name.x)), spot[1] - Math.sign(spot[1] - name.y) * 7);
        ctx.stroke();
      }
      // A dark edge round the letters: the roads run under them.
      ctx.textAlign = 'left';
      ctx.strokeStyle = COLOUR.solid;
      ctx.lineWidth = 4;
      ctx.strokeText(name.text, spot[0], spot[1] + 4);
      this.say(name.text, spot[0], spot[1] + 4, SIZE.label, 700, name.colour);
    }
  }

  /**
   * What everything means, and which key does it (#181).
   *
   * The one missing layer, and it lives here rather than in five places
   * because that is the decision the issue asked for: the map is already the
   * screen a lost player opens, it is already full-screen, and a legend that
   * is only readable while you are *not* driving is a legend you can actually
   * read. Everything else the game teaches, it teaches at the moment it
   * matters - a new car, a repair, being stuck.
   *
   * The colours are read from the same constants the map draws with wherever
   * there is one, because a legend that drifts out of step with the map is
   * worse than none.
   */
  private legend(world: CityWorld): void {
    const { ctx } = this;

    const rows = MAP_LEGEND;

    const keys = controlRows();

    const page = (x: number, y: number, w: number, h: number, title: string) => {
      panel(ctx, x, y, w, h, COLOUR.accent, COLOUR.solid);
      this.say(title, x + PAD, y + 19, SIZE.label, 800, COLOUR.accent);
    };

    // Down the left, where the bay is: the water is the one part of the map
    // with nothing on it worth covering.
    const lx = MAP_EDGE;
    const ly = 44;
    const lw = MAP_LEGEND_W;
    page(lx, ly, lw, 30 + rows.length * 19, 'WHAT THINGS ARE');

    rows.forEach(([label, colour, shape], i) => {
      const y = ly + 34 + i * 19;
      ctx.strokeStyle = colour;
      ctx.fillStyle = colour;
      ctx.lineWidth = 2;
      const x = lx + 18;
      if (shape === 'dot') {
        ctx.beginPath();
        ctx.arc(x, y, 4, 0, Math.PI * 2);
        ctx.fill();
      } else if (shape === 'ring') {
        ctx.beginPath();
        ctx.arc(x, y, 5, 0, Math.PI * 2);
        ctx.stroke();
      } else if (shape === 'target') {
        // A ring with a centre: cyan already means a parked car as a dot, a
        // route as a line and a go-to marker as a ring, so an event start needs
        // a shape of its own rather than a fourth use of one that is taken.
        // That cyan carries four meanings at all is #215.
        ctx.beginPath();
        ctx.arc(x, y, 6, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x, y, 2, 0, Math.PI * 2);
        ctx.fill();
      } else if (shape === 'rim') {
        // A piece of the minimap's edge: a thick arc, which nothing else is.
        ctx.beginPath();
        ctx.lineWidth = 3;
        ctx.arc(x, y + 6, 8, -Math.PI * 0.85, -Math.PI * 0.15);
        ctx.stroke();
      } else if (shape === 'line') {
        ctx.beginPath();
        ctx.moveTo(x - 7, y);
        ctx.lineTo(x + 7, y);
        ctx.stroke();
      } else if (shape === 'track') {
        track(ctx, x - 8, y, x + 8, y, 1.4, colour);
      } else {
        ctx.beginPath();
        ctx.moveTo(x - 5, y);
        ctx.lineTo(x + 5, y);
        ctx.moveTo(x, y - 5);
        ctx.lineTo(x, y + 5);
        ctx.stroke();
      }
      ctx.fillStyle = COLOUR.text;
      ctx.font = type(SIZE.label, 500);
      ctx.fillText(label.replace('ENTER', controlName('confirm')), lx + 34, y + 4);
    });

    const kw = MAP_KEYS_W;
    const kx = WIDTH - MAP_EDGE - kw;
    const ky = 44;
    // Tall enough to hold the note under the keys: a line of text hanging off
    // the bottom of a panel reads as an overflow rather than as a footnote.
    page(kx, ky, kw, 30 + keys.length * 19 + 70, 'CONTROLS');
    keys.forEach(([key, what], i) => {
      const y = ky + 34 + i * 19;
      ctx.textAlign = 'left';
      ctx.fillStyle = COLOUR.warn;
      ctx.font = type(SIZE.label, 800);
      ctx.fillText(key, kx + PAD, y + 4);
      ctx.fillStyle = COLOUR.text;
      ctx.font = type(SIZE.label, 500);
      ctx.fillText(what, kx + 118, y + 4);
    });

    // The one mechanic nobody finds by playing, said where it is relevant: it
    // is the smartest thing in the pursuit and it is invisible.
    ctx.textAlign = 'left';
    ctx.font = type(SIZE.label, 500);
    const foot = ky + 30 + keys.length * 19;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(kx + PAD, foot + 4);
    ctx.lineTo(kx + kw - 12, foot + 4);
    ctx.stroke();
    ctx.fillStyle = COLOUR.good;
    ctx.fillText('Driving through a repair shop while', kx + PAD, foot + 24);
    ctx.fillText('they are searching ends the search.', kx + PAD, foot + 40);
    ctx.fillStyle = COLOUR.soft;
    ctx.fillText(
      `${world.city.repairs.length} workshops, marked in green.`,
      kx + PAD,
      foot + 60,
    );

    // Who you are racing towards, and how a race is started at all.
    //
    // The playtest that produced #213 could not begin an event: "I don't think
    // the racing works. How would that start?" Every part of the answer already
    // existed and none of it was anywhere a player would meet it - the invite
    // is drawn only once you are parked on a start line, which is no help when
    // the problem is finding one. So the ladder gets said on the screen a lost
    // player already opens.
    const rival = world.currentRival;
    const ry = ky + 30 + keys.length * 19 + 82;
    page(kx, ry, kw, 110, 'THE LADDER');
    ctx.textAlign = 'left';
    ctx.font = type(SIZE.body, 800);
    ctx.fillStyle = COLOUR.text;
    ctx.fillText(
      rival ? `NEXT  ·  #${rival.rank} ${rival.name.toUpperCase()}` : 'RIVALS CLEARED',
      kx + PAD,
      ry + 40,
    );
    ctx.font = type(SIZE.label, 500);
    if (rival && !world.challengeReady) {
      // Rep rather than wins is the whole shape of #91, and a player who does
      // not know that reads a locked rival as a broken button.
      ctx.fillStyle = COLOUR.warn;
      ctx.fillText(
        `${world.repToNext.toLocaleString('en-US')} more Rep before they answer.`,
        kx + PAD,
        ry + 60,
      );
      ctx.fillStyle = COLOUR.soft;
      ctx.fillText('Rep comes from everything: races,', kx + PAD, ry + 78);
      ctx.fillText('billboards, cameras, outrunning police.', kx + PAD, ry + 94);
    } else if (rival) {
      ctx.fillStyle = COLOUR.good;
      ctx.fillText('Ready. Their start is the amber', kx + PAD, ry + 60);
      ctx.fillText('target on the map: race, then wreck.', kx + PAD, ry + 78);
      ctx.fillStyle = COLOUR.soft;
      ctx.fillText(`${world.beaten} of ${RIVALS.length} beaten.`, kx + PAD, ry + 94);
    }
  }

  /** The cooldown clock, and what it is waiting for. */
  private cooldown(world: CityWorld): void {
    const { ctx } = this;
    if (world.police.state !== 'cooldown') return;

    const area = world.police.search;
    const inside =
      area !== null && Math.hypot(world.x - area.x, world.z - area.z) < area.radius;
    const colour = inside ? COLOUR.warn : COLOUR.accent;
    const w = 290;
    // No bar while the clock is not running.
    const h = inside ? 36 : 48;
    const x = this.centre - w / 2;
    const y = this.fromTop(h);
    panel(ctx, x, y, w, h, colour);
    this.say(inside ? 'SEARCH AREA - GET OUT' : 'COOLING DOWN', this.centre, y + 26, 19, 800, colour, 'center');
    if (inside) return;

    const full = SEARCH_TIME + SEARCH_TIME_PER_LEVEL * (world.police.level - 1);
    meter(ctx, x + PAD, y + 35, w - PAD * 2, 6, 1 - world.police.searchLeft / full, colour);
  }

  /**
   * The way out of a car that has stopped going anywhere (#179).
   *
   * Drawn in the middle of the screen rather than down with the event prompts,
   * because it has to be read by somebody who has just concluded the game is
   * broken - and because it must not take the place of the lap counter or the
   * start-line offer, either of which can be on screen while the car is
   * wedged.
   */
  private stuck(world: CityWorld): void {
    if (!world.canRecover) return;
    this.notice('middle', COLOUR.warn, [
      { text: 'STUCK', size: 26, weight: 800, colour: COLOUR.warn },
      { text: `${controlName('confirm')}  -  back onto the road, heat and all`, size: SIZE.body, colour: COLOUR.text },
    ]);
  }

  /**
   * Where to find out what any of this means, until they have been (#181).
   *
   * Only in quiet free roam. It sits at the top of the screen, which is also
   * where the ambush clock and the roadblock warning go, and a playtest found
   * it printed straight through "AMBUSH 3.5". A hint about the map is the
   * least urgent thing on screen by definition: it yields to everything.
   */
  private hint(world: CityWorld): void {
    if (this.seenMap || this.wheel || using.device === 'touch' || world.lessons.current) return;
    if (world.busted || world.police.state !== 'clear') return;
    if (world.race.state !== 'idle' || world.ambush.state !== 'idle') return;
    if (world.claim.state !== 'idle' || world.cardLeft > 0) return;
    this.notice('top', COLOUR.accent, [
      {
        text: `${controlName('map')}  -  map, legend and controls      ${controlName('pause')}  -  pause`,
        size: 13,
        colour: COLOUR.text,
      },
    ]);
  }

  /**
   * The first minutes' one line of help (`lessons.ts`), at the top where the
   * hint sits: the middle is the road and the bottom is instruments.
   */
  private lesson(world: CityWorld): void {
    const text = world.lessons.text();
    if (!text || this.wheel || world.race.state !== 'idle') return;
    const lines = this.wrap(text, 17, 460);
    // Clear of the Rep and the pause button beside it.
    this.top = Math.max(this.top, 100);
    const words: Line[] = lines.map((line) => ({ text: line, size: 17, colour: COLOUR.text }));
    if (using.device !== 'touch') words.push({ text: `${controlName('skip')}  -  no more tips`, size: SIZE.label });
    this.notice('top', COLOUR.accent, words);
  }

  private banners(world: CityWorld): void {
    const { ctx } = this;

    // In the water. Said plainly, because the car has stopped answering and
    // the one thing a player must not conclude is that the game has hung.
    if (world.dunked > 0) {
      this.notice('middle', COLOUR.accent, [
        { text: 'IN THE DRINK', size: SIZE.big, weight: 800, colour: COLOUR.accent },
        { text: 'fishing you out', size: 18, colour: COLOUR.text },
      ]);
      return;
    }

    if (world.busted) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
      ctx.fillRect(0, 0, WIDTH, HEIGHT);
      const lines: Line[] = [{ text: 'BUSTED', size: 72, weight: 800, colour: COLOUR.bad }];
      // What it cost (#178). A bust that quietly takes the pursuit's Rep back
      // is a bust that reads as a bug in the counter, and the number is the
      // whole argument for having got away instead.
      if (world.bustCost > 0) {
        lines.push({
          text: `-${world.bustCost.toLocaleString('en-US')} REP  ·  everything that pursuit paid`,
          size: 20,
          weight: 700,
          colour: COLOUR.text,
        });
      }
      this.notice('middle', COLOUR.bad, lines);
      return;
    }

    // The way out of a jam matters more than either of these.
    if (world.canRecover) return;
    if (world.takedownFlash > 0) {
      ctx.globalAlpha = Math.min(1, world.takedownFlash);
      this.notice('middle', COLOUR.warn, [{ text: 'TAKEDOWN', size: 40, weight: 800, colour: COLOUR.warn }]);
    }
    if (world.repairFlash > 0) {
      ctx.globalAlpha = Math.min(1, world.repairFlash);
      this.notice('middle', COLOUR.good, [{ text: 'REPAIRED', size: 40, weight: 800, colour: COLOUR.good }]);
    }
    ctx.globalAlpha = 1;
  }

  /**
   * How the pursuit went, once it is over (#354).
   *
   * Under the banner rather than over the car, for a few seconds: what it paid
   * or what the bust took back, how long it ran, how hot it got and what was
   * put out of it. The Rep popups said all of this a line at a time while it
   * was happening, which is when nobody was reading them.
   */
  private pursuitCard(world: CityWorld): void {
    const card = world.lastPursuit;
    if (!card || world.cardLeft <= 0 || world.busted || this.wheel) return;
    const { ctx } = this;
    const escaped = card.outcome === 'escaped';
    const colour = escaped ? COLOUR.accent : COLOUR.bad;
    const minutes = Math.floor(card.seconds / 60);
    const seconds = (card.seconds % 60).toFixed(1).padStart(4, '0');
    const rep = `${card.rep >= 0 ? '+' : '-'}${Math.abs(card.rep).toLocaleString('en-US')}`;
    const cells: [string, string][] = [
      ['REP', rep],
      ['TIME', `${minutes}:${seconds}`],
      ['PEAK HEAT', `${card.peakLevel}`],
      ['TAKEDOWNS', `${card.takedowns}`],
      ['ROADBLOCKS', `${card.roadblocks}`],
    ];

    const cell = 96;
    const width = cell * cells.length + 24;
    const x = this.centre - width / 2;
    // Wide enough to reach the pause button, where there is one.
    if (this.touch?.active) this.top = Math.max(this.top, 94);
    const y = this.fromTop(88);
    ctx.globalAlpha = Math.min(1, world.cardLeft * 2);
    panel(ctx, x, y, width, 88, colour);
    // The banner above already says how it ended on an escape; the card says how it went.
    this.say(escaped ? 'THE PURSUIT' : 'BUSTED  ·  WHAT IT COST', this.centre, y + 22, SIZE.label, 800, colour, 'center');
    cells.forEach(([label, value], i) => {
      const cx = x + 12 + cell * i + cell / 2;
      this.say(value, cx, y + 53, SIZE.title, 800, i === 0 ? colour : COLOUR.text, 'center');
      this.say(label, cx, y + 73, SIZE.label, 600, COLOUR.soft, 'center');
    });
    ctx.globalAlpha = 1;
  }

  /** An event start's mark: a ring with a filled centre, a shape nothing else uses. */
  private target(x: number, y: number, colour: string): void {
    const { ctx } = this;
    ctx.strokeStyle = colour;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 7, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, 2.5, 0, Math.PI * 2);
    ctx.fillStyle = colour;
    ctx.fill();
  }

  /**
   * The pursuit's state changes, one line at a time across the top (#356).
   *
   * Under the cooldown's own label and bar rather than in the middle of the
   * screen, because the middle is the car - and PURSUIT EVADED took the place
   * of the ESCAPED that used to be drawn there. Red is the pursuit getting
   * worse, amber the search, cyan getting away: the same families the minimap
   * rim uses for the same things.
   */
  private pursuitBanner(world: CityWorld): void {
    const banner = world.banner;
    if (!banner || world.busted) return;
    const { ctx } = this;
    const colour =
      banner.kind === 'rival'
        ? RIVAL_COLOUR
        : banner.kind === 'cooldown'
          ? COLOUR.warn
          : banner.kind === 'heatDown' || banner.kind === 'escaped'
            ? COLOUR.accent
            : COLOUR.bad;
    ctx.globalAlpha = Math.min(1, banner.left * 4);
    this.notice('top', colour, [{ text: banner.text, size: 24, weight: 800, colour }]);
    ctx.globalAlpha = 1;
  }
}

/**
 * A stretch of railway on a map (#514): a line with sleepers across it every
 * few pixels, which is what tells it from a road at a glance. Leaves the
 * stroke style set to the railway's colour.
 */
function track(ctx: CanvasRenderingContext2D, ax: number, ay: number, bx: number, by: number, width: number, colour = RAIL_COLOUR): void {
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(ax, ay);
  ctx.lineTo(bx, by);
  const length = Math.hypot(bx - ax, by - ay);
  if (length > 0) {
    const ux = (bx - ax) / length;
    const uy = (by - ay) / length;
    const half = width * 1.8;
    for (let d = 2; d < length; d += 5) {
      const cx = ax + ux * d;
      const cy = ay + uy * d;
      ctx.moveTo(cx - uy * half, cy + ux * half);
      ctx.lineTo(cx + uy * half, cy - ux * half);
    }
  }
  ctx.stroke();
}
