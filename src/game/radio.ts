import { RADIO_GAP, RADIO_HOLD, RADIO_LINES, RADIO_QUEUE } from './constants';

/**
 * The police radio (#76).
 *
 * Most of why a pursuit feels alive, and deliberately not decoration: dispatch
 * calls a roadblock before you can see it and an Enforcer before it is round
 * the corner, so the radio is a *tell* for hazards rather than atmosphere over
 * the top of them.
 *
 * It works by watching the pursuit rather than by being told. Every system
 * that could raise a callout - the roadblocks, the spikes, the Enforcers -
 * already exposes what it is doing, and asking them each step is
 * one place that can be wrong instead of eight places that can forget to
 * speak.
 *
 * Subtitles, not speech: voice assets are a whole production this project does
 * not have and would not be original if it did.
 */
export type RadioVoice = 'dispatch' | 'unit' | 'command';

export interface RadioMessage {
  from: RadioVoice;
  text: string;
  /** Seconds since it was said. Dropped past `RADIO_HOLD`. */
  age: number;
}

/** What the radio can react to. Everything here is read off the pursuit. */
export interface PursuitReport {
  /** 1..6. */
  level: number;
  cops: number;
  roadblocks: number;
  spikes: number;
  enforcers: number;
  /** 'clear' | 'pursuit' | 'cooldown'. */
  state: string;
  busted: boolean;
  /** How many police cars the player has wrecked, in total. */
  takedowns: number;
  /** How many things the player has brought down, in total. */
  broken: number;
  /**
   * What set the pursuit off, or null (#177).
   *
   * The radio is where a trigger becomes legible. A pursuit that opens with
   * "we have a runner" tells you one has started; one that opens with "vehicle
   * at speed, unit is moving in" tells you what you did, which is the whole
   * difference between a rule and a mood.
   */
  reason: string | null;
  /**
   * What they are chasing, as a witness would put it (#339): the car's name
   * and its colour's. A radio that says what you are driving is about *you*,
   * and a description is what a respray (#338) has to be able to update.
   */
  car: string;
  colour: string;
  /**
   * The event running, if any (#339). A pursuit through a race is the police
   * working out that you are on a route, not stumbling on a speeder, and the
   * radio should sound like it knows which.
   */
  event: 'race' | 'ambush' | 'claim' | null;
  /**
   * The rival who will race you now, if one will (#419), by name. The street
   * hears about it before you do, so dispatch says so.
   */
  rival?: string | null;
  /** Whether the car is in a tunnel (#257), which is the way they lost it if they did. */
  underground: boolean;
}

type Callout = { from: RadioVoice; lines: string[] };

/**
 * A callout can have a variant per event, `key:event`, tried before the plain
 * one: `lost:race` is what dispatch says on losing a racer, and anything
 * without one falls back to what it says about anybody. Lines may name the car
 * with `{car}` and `{colour}`, filled in from the report when they are said.
 */

/**
 * What gets said, and who says it.
 *
 * Written as a table because it is content: the tone of a pursuit is in these
 * lines as much as it is in the heat curve, and both should be editable
 * without reading any code.
 */
const CALLOUTS: Record<string, Callout> = {
  opened: {
    from: 'dispatch',
    lines: [
      'All units, we have a street racer running. Engage.',
      'Dispatch to all units - pursuit is active.',
      'We have a runner. All available units respond.',
    ],
  },
  // One per trigger (#177). Whichever line opens the pursuit is the only
  // explanation the player gets of what they did, so each of these has to name
  // the offence rather than announce the chase.
  'opened:speeding': {
    from: 'unit',
    lines: [
      'Vehicle at speed past my position. Moving in.',
      'Got one flying through here. In pursuit.',
      'Clocked that one well over. Going after them.',
    ],
  },
  'opened:rammed': {
    from: 'unit',
    lines: [
      'They just hit my unit! In pursuit.',
      'Suspect has struck a patrol car. Engaging.',
      'I have been rammed. All units, this one is running.',
    ],
  },
  'opened:crashed': {
    from: 'dispatch',
    lines: [
      'Collision in view of a unit. They are not stopping.',
      'Reckless driving, contact made. Units engage.',
      'They put somebody off the road and kept going.',
    ],
  },
  'opened:damage': {
    from: 'dispatch',
    lines: [
      'Criminal damage in progress. Nearest unit respond.',
      'They are wrecking the place. Get on them.',
      'Property damage witnessed. All units, engage.',
    ],
  },
  // Right after the opener, from dispatch: the description every later
  // update to it (#338) is an update *to*.
  described: {
    from: 'dispatch',
    lines: [
      'Suspect vehicle is a {colour} {car}.',
      'Be advised, they are in a {colour} {car}.',
      'Looking for a {colour} {car}. All units.',
    ],
  },
  // A workshop during a search (#338): the car they described is not the
  // car on the road any more, and dispatch says so.
  resprayed: {
    from: 'dispatch',
    lines: [
      'Vehicle description update: suspect is now {colour}.',
      'Update on the suspect vehicle - it is {colour} now.',
      'All units, the {car} has been resprayed. Now {colour}.',
    ],
  },
  // Lost into a tunnel (#257): the one kind of losing them the player can
  // aim for, so the radio says what happened rather than that it did.
  'lost:tunnel': {
    from: 'unit',
    lines: [
      'They have gone into the tunnel. I have no visual.',
      'Lost them underground. Cover both ends.',
      'Suspect is in the tunnel. Somebody get to the far mouth.',
    ],
  },
  // The event variants (#339). Original lines on the pattern the reference
  // game's dispatch follows: a race is a route, and the police say so.
  'opened:race': {
    from: 'unit',
    lines: [
      'They are racing. Whole pack of them. Engaging.',
      'Street race in progress, I am on the tail of it.',
      'Got racers through here, going after them.',
    ],
  },
  'escalated:race': {
    from: 'command',
    lines: [
      'They are on a route. Get ahead of them.',
      'These drivers are good. More units.',
      'Somebody work out where this race goes.',
    ],
  },
  'lost:race': {
    from: 'dispatch',
    lines: [
      'Lost the racers. They have to come back round - watch the route.',
      'No visual. A race goes somewhere; find the finish.',
      'They are gone for now. Cover the roads ahead of them.',
    ],
  },
  'opened:ambush': {
    from: 'command',
    lines: [
      'That is them. Close it up, nobody gets out.',
      'Suspect is in the trap. Box them in.',
      'All units, move now. They are surrounded.',
    ],
  },
  'opened:claim': {
    from: 'unit',
    lines: [
      'Two of them, one running from the other. Engaging both.',
      'Somebody is chasing somebody. Going after them.',
      'A pair of racers, one on the other. In pursuit.',
    ],
  },
  joined: {
    from: 'unit',
    lines: ['Unit joining the pursuit.', 'I have visual, joining.', 'Falling in behind.'],
  },
  escalated: {
    from: 'command',
    lines: [
      'Escalating the response. Bring more units in.',
      'This one is not stopping. Step it up.',
      'Command: raise the response level.',
    ],
  },
  roadblock: {
    from: 'dispatch',
    lines: [
      'Roadblock going up on their route. Push them into it.',
      'Units setting up a block ahead of the suspect.',
      'Block is in place. Do not let them round it.',
    ],
  },
  spikes: {
    from: 'unit',
    lines: [
      'Spike strip deploying ahead of the suspect.',
      'Strips are down. Back off the bumper.',
      'Laying strips - watch your own tyres.',
    ],
  },
  enforcer: {
    from: 'command',
    lines: [
      'Enforcer inbound, head on. End it.',
      'Heavy unit going in from the front.',
      'Enforcer is committed. Brace.',
    ],
  },
  unitDown: {
    from: 'unit',
    lines: [
      'Unit down! They put a car out.',
      'We have lost a unit. Suspect is ramming.',
      'Officer needs assistance - unit is off the road.',
    ],
  },
  debris: {
    from: 'dispatch',
    lines: [
      'They have brought something down on us. Units blocked.',
      'Debris across the road, units are stuck.',
      'Route is blocked. Find a way round.',
    ],
  },
  lost: {
    from: 'dispatch',
    lines: [
      'Lost visual. Setting up a search of the area.',
      'No eyes on the suspect. Sweep the sector.',
      'They are out of sight. Contain the area.',
    ],
  },
  clear: {
    from: 'command',
    lines: [
      'We have lost them. All units stand down.',
      'Search is called off. Return to patrol.',
      'Suspect is gone. Stand down.',
    ],
  },
  // A rival will race you now (#419). {rival} is their name.
  rivalReady: {
    from: 'dispatch',
    lines: [
      'Word on the street is {rival} is looking for a race. Keep your eyes open.',
      'All units, a racer calling themselves {rival} has been asking around. Heads up.',
      '{rival} is out and wants a race. Nobody gives them one.',
    ],
  },
  busted: {
    from: 'dispatch',
    lines: ['Suspect is stopped. Good work.', 'We have them. Pursuit over.'],
  },
};

export class Radio {
  /** What is on screen, oldest first. */
  readonly recent: RadioMessage[] = [];
  /** True on the step a line is said, so the renderer can key a squelch off it. */
  justSpoke = false;

  private readonly queue: { key: string; index: number }[] = [];
  private sinceSpoke = RADIO_GAP;
  /** Which line of each callout comes next, so a repeat is not the same words. */
  private readonly rotation = new Map<string, number>();
  private was: PursuitReport | null = null;
  /** This pursuit ended with a bust, so it does not also end with an escape. */
  private caught = false;
  /** The latest report, which is what `{car}` and `{colour}` are filled from. */
  private now: PursuitReport | null = null;

  /** Clear everything: a new pursuit does not carry the last one's traffic. */
  reset(): void {
    this.recent.length = 0;
    this.queue.length = 0;
    this.caught = false;
    this.was = null;
  }

  update(dt: number, now: PursuitReport): void {
    this.justSpoke = false;
    this.sinceSpoke += dt;

    for (let i = this.recent.length - 1; i >= 0; i--) {
      this.recent[i].age += dt;
      if (this.recent[i].age > RADIO_HOLD) this.recent.splice(i, 1);
    }

    this.now = now;
    this.watch(now);
    this.was = { ...now };

    if (this.queue.length === 0 || this.sinceSpoke < RADIO_GAP) return;
    const next = this.queue.shift();
    if (!next) return;
    this.say(next.key, next.index);
  }

  /** Compare against the last step and queue whatever changed. */
  private watch(now: PursuitReport): void {
    const was = this.was;
    if (!was) return;

    if (was.state !== 'pursuit' && now.state === 'pursuit') {
      // The event first, since it is what the pursuit is about; then the
      // trigger; the generic line is the fallback for a pursuit nobody
      // triggered - an ambush you drove onto, or the heat a ladder rival
      // brings with them.
      const trigger = `opened:${now.reason}`;
      const opener =
        now.event && CALLOUTS[`opened:${now.event}`]
          ? `opened:${now.event}`
          : now.reason && CALLOUTS[trigger]
            ? trigger
            : 'opened';
      this.call(opener);
      // Described once, when it starts: a search that finds you again is the
      // same pursuit, and they already know what they are looking for.
      if (was.state === 'clear') this.call('described');
    }
    else if (now.cops > was.cops && now.state === 'pursuit') this.call('joined');

    if (now.level > was.level && now.state === 'pursuit') this.call(this.variant('escalated', now));
    if (now.roadblocks > was.roadblocks) this.call('roadblock');
    if (now.spikes > was.spikes) this.call('spikes');
    if (now.enforcers > was.enforcers) this.call('enforcer');
    if (now.takedowns > was.takedowns) this.call('unitDown');
    if (now.broken > was.broken && now.state === 'pursuit') this.call('debris');

    if (was.state === 'pursuit' && now.state === 'cooldown') {
      this.call(now.underground ? 'lost:tunnel' : this.variant('lost', now));
    }
    // The same car, a different colour, with a pursuit on (#338). The same car,
    // because driving off in a different one is a swap, not a respray.
    if (was.state !== 'clear' && now.car === was.car && now.colour !== was.colour) this.call('resprayed');
    if (was.state !== 'clear' && now.state === 'clear') {
      // A bust stands the pursuit down as well, and nobody has lost anybody.
      if (!this.caught) this.call('clear');
      this.caught = false;
    }
    if (!was.busted && now.busted) {
      // Whatever was still waiting to be said is about a chase that is over.
      this.queue.length = 0;
      this.caught = true;
      this.call('busted');
    }
    if (now.rival && now.rival !== was.rival) this.call('rivalReady');
  }

  /** The event's own version of a callout, where it has one. */
  private variant(key: string, now: PursuitReport): string {
    return now.event && CALLOUTS[`${key}:${now.event}`] ? `${key}:${now.event}` : key;
  }

  /** Queue a line, and drop the back of the queue rather than let it grow. */
  private call(key: string): void {
    const index = this.rotation.get(key) ?? 0;
    this.rotation.set(key, index + 1);
    this.queue.push({ key, index });
    // Anything still waiting behind four other callouts is stale news by the
    // time it would be read, and a radio that is always a sentence behind is
    // worse than one that skipped a line.
    while (this.queue.length > RADIO_QUEUE) this.queue.shift();
  }

  private say(key: string, index: number): void {
    const callout = CALLOUTS[key];
    if (!callout) return;

    const line = callout.lines[index % callout.lines.length];
    this.recent.push({
      from: callout.from,
      text: line
        .replace('{car}', this.now?.car ?? 'car')
        .replace('{colour}', this.now?.colour ?? '')
        .replace('{rival}', this.now?.rival ?? 'somebody')
        // "a orange Emberline" is the one way this reads as a machine talking.
        .replace(/\ba ([aeiou])/gi, 'an $1'),
      age: 0,
    });
    while (this.recent.length > RADIO_LINES) this.recent.shift();
    this.sinceSpoke = 0;
    this.justSpoke = true;
  }
}
