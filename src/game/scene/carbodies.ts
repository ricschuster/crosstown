import type { CarBody } from '../cars';
import type { Rim } from './carsurface';

/**
 * What each body style is cut to (#434, #584). Metres, on a car whose drawn
 * width is `REFERENCE_WIDTH`: `carshape.ts` scales it to the game. Positions
 * along the car are shares of its length, tail -0.5 to nose 0.5.
 *
 * Proportions follow the class a body stands for (how long a coupe is, how far
 * back a muscle car's cabin sits), from general rules and never from a real
 * car's drawings. What tells one body from another at chase distance is, in
 * order: the roofline, the height, how the tail is lit and where the wheels
 * are, so those are what differ most below.
 */
export type FrontEnd = 'sport' | 'round' | 'band' | 'box' | 'slash';
export type RearEnd = 'bar' | 'block' | 'tall' | 'wide' | 'triple' | 'quad' | 'round' | 'slash';

export interface BodySpec {
  length: number;
  width: number;
  /** Underside of the sills. */
  sill: number;
  /** Tyre radius and width. */
  tyre: number;
  tread: number;
  axles: { front: number; rear: number };
  /** The line of the boot, the belt and the bonnet, tail to nose. */
  deck: [number, number][];
  /** How far the wings stand over the wheels: sideways, then up. */
  flare: { front: number; rear: number };
  haunch: { front: number; rear: number };
  /** How much the plan narrows at the two ends, how far the ends bow, how far they lean back. */
  nose: { plan: number; bow: number; rake: number };
  tail: { plan: number; bow: number; rake: number };
  /**
   * The cabin: the screen's foot, the roof's two ends and the foot of the rear
   * glass, then the roof's height, the half width at the belt, how much the
   * sides lean in per metre of height, and how much it narrows to the rear.
   */
  cabin: { at: [number, number, number, number]; roof: number; base: number; lean: number; taper: number };
  /** Where the side glass ends along the rear slope (0 roof, 1 foot), and its slant. */
  quarter: number;
  slant: number;
  /** How much of the rear slope is glass. */
  backlight: number;
  /** Door lines, and a black pillar at each entry of `pillars`. */
  doors: number[];
  pillars: number[];
  /** No roof: a screen, two seats and a hole to sit in. */
  open: boolean;
  /** A load bed or a cockpit: from, to, and how high its floor is. */
  well: [number, number, number] | null;
  front: FrontEnd;
  rear: RearEnd;
  rim: Rim;
  /** Unpainted black along the sills and over the wheels. */
  cladding: boolean;
  stripe: boolean;
  /** A wing: height over the deck, chord, and how far across. */
  wing: [number, number, number] | null;
  scoop: boolean;
  /** An intake in the flank ahead of the rear wheel, or a vent behind the front one. */
  gill: 'intake' | 'vent' | null;
  exhausts: number[];
  /** The wheels stand outside a narrow body, this far out. */
  outrigger: number;
}

/** The width of a car that would fill the sim's `CAR_WIDTH_WORLD` exactly. */
export const REFERENCE_WIDTH = 2.08;

const ALLOY: Rim = { spokes: 5, wide: [0.34, 0.26], metal: 0.62, size: 0.74 };
const FINE: Rim = { spokes: 10, wide: [0.13, 0.11], metal: 0.55, size: 0.76 };
const DARK: Rim = { spokes: 7, wide: [0.2, 0.16], metal: 0.2, size: 0.77 };
const STEEL: Rim = { spokes: 8, wide: [0.3, 0.2], metal: 0.38, size: 0.66 };
const CHUNKY: Rim = { spokes: 6, wide: [0.36, 0.24], metal: 0.42, size: 0.62 };

const COUPE: BodySpec = {
  length: 4.25, width: 1.78, sill: 0.19, tyre: 0.33, tread: 0.23, axles: { front: 0.305, rear: -0.3 },
  deck: [[-0.5, 0.9], [-0.43, 0.95], [-0.2, 0.92], [0.17, 0.9], [0.36, 0.8], [0.47, 0.67], [0.5, 0.62]],
  flare: { front: 0.03, rear: 0.045 }, haunch: { front: 0.02, rear: 0.025 },
  nose: { plan: 0.15, bow: 0.2, rake: 0.12 }, tail: { plan: 0.1, bow: 0.1, rake: 0.12 },
  cabin: { at: [0.17, -0.02, -0.2, -0.4], roof: 1.31, base: 0.76, lean: 0.42, taper: 0.1 },
  quarter: 0.42, slant: -0.12, backlight: 0.85, doors: [0.12, -0.17], pillars: [], open: false, well: null,
  front: 'sport', rear: 'block', rim: ALLOY, cladding: false, stripe: false, wing: null, scoop: false, gill: null,
  exhausts: [0.5], outrigger: 0,
};

export const BODIES: Record<CarBody, BodySpec> = {
  coupe: COUPE,
  // Short, upright, with the glass running to a cut-off tail.
  hatch: {
    ...COUPE, length: 3.9, width: 1.74, tyre: 0.31, tread: 0.2, axles: { front: 0.32, rear: -0.325 },
    deck: [[-0.5, 0.9], [-0.46, 0.97], [-0.2, 0.95], [0.2, 0.93], [0.36, 0.86], [0.47, 0.74], [0.5, 0.68]],
    nose: { plan: 0.13, bow: 0.18, rake: 0.1 }, tail: { plan: 0.07, bow: 0.07, rake: 0.05 },
    flare: { front: 0.025, rear: 0.025 }, haunch: { front: 0.01, rear: 0 },
    cabin: { at: [0.235, 0.05, -0.4, -0.485], roof: 1.49, base: 0.77, lean: 0.27, taper: 0.06 },
    quarter: 0.05, slant: 0.1, backlight: 0.92, doors: [0.16, -0.17], pillars: [-0.17], rear: 'tall', rim: STEEL,
  },
  // Three boxes and four doors.
  saloon: {
    ...COUPE, length: 4.6, width: 1.8, tyre: 0.33, axles: { front: 0.305, rear: -0.295 },
    deck: [[-0.5, 0.96], [-0.46, 1.02], [-0.25, 1.0], [0.18, 0.95], [0.36, 0.87], [0.47, 0.76], [0.5, 0.7]],
    nose: { plan: 0.12, bow: 0.16, rake: 0.08 }, tail: { plan: 0.08, bow: 0.08, rake: 0.08 },
    flare: { front: 0.015, rear: 0.015 }, haunch: { front: 0.01, rear: 0 },
    cabin: { at: [0.2, 0.05, -0.18, -0.33], roof: 1.47, base: 0.79, lean: 0.31, taper: 0.06 },
    quarter: 0.5, slant: -0.1, doors: [0.165, -0.035, -0.2], pillars: [-0.035], front: 'box', rear: 'block', rim: FINE,
  },
  roadster: {
    ...COUPE, length: 3.95, width: 1.72, tyre: 0.31, tread: 0.21,
    deck: [[-0.5, 0.8], [-0.42, 0.87], [-0.2, 0.86], [0.12, 0.85], [0.34, 0.77], [0.47, 0.62], [0.5, 0.56]],
    haunch: { front: 0.035, rear: 0.04 }, nose: { plan: 0.18, bow: 0.24, rake: 0.16 }, tail: { plan: 0.15, bow: 0.16, rake: 0.16 },
    cabin: { at: [0.13, 0.03, 0.0, -0.14], roof: 1.17, base: 0.72, lean: 0.4, taper: 0 },
    doors: [0.08, -0.15], open: true, well: [-0.19, 0.07, 0.5], front: 'round', rear: 'round', exhausts: [0.4],
  },
  // Big wheels under swollen wings, side pipes and stripes.
  speedster: {
    ...COUPE, length: 3.9, width: 1.8, tyre: 0.345, tread: 0.27, axles: { front: 0.29, rear: -0.29 },
    deck: [[-0.5, 0.68], [-0.4, 0.83], [-0.22, 0.86], [0.1, 0.87], [0.33, 0.84], [0.45, 0.72], [0.5, 0.6]],
    flare: { front: 0.07, rear: 0.1 }, haunch: { front: 0.05, rear: 0.07 },
    nose: { plan: 0.24, bow: 0.26, rake: 0.2 }, tail: { plan: 0.24, bow: 0.22, rake: 0.3 },
    cabin: { at: [0.07, -0.01, -0.03, -0.15], roof: 1.13, base: 0.68, lean: 0.25, taper: 0 },
    doors: [0.03, -0.14], open: true, well: [-0.2, 0.02, 0.45], front: 'round', rear: 'round', rim: { ...CHUNKY, spokes: 6, metal: 0.6, size: 0.68 },
    stripe: true, gill: 'vent', exhausts: [], scoop: true,
  },
  // A featherweight: a tub with the wheels hung off it.
  frame: {
    ...COUPE, length: 3.45, width: 1.06, sill: 0.14, tyre: 0.32, tread: 0.24, axles: { front: 0.33, rear: -0.31 },
    deck: [[-0.5, 0.72], [-0.4, 0.8], [-0.2, 0.78], [0.05, 0.74], [0.3, 0.6], [0.46, 0.45], [0.5, 0.4]],
    flare: { front: 0, rear: 0 }, haunch: { front: 0, rear: 0 },
    nose: { plan: 0.42, bow: 0.14, rake: 0.1 }, tail: { plan: 0.12, bow: 0.05, rake: 0.05 },
    cabin: { at: [0.08, 0.02, 0.01, -0.1], roof: 0.92, base: 0.42, lean: 0.3, taper: 0 },
    doors: [], open: true, well: [-0.24, 0.04, 0.34], front: 'slash', rear: 'round', rim: DARK, exhausts: [0.3], outrigger: 0.74,
  },
  // One straight line from the nose to the top of the screen.
  wedge: {
    ...COUPE, length: 4.3, width: 1.86, sill: 0.16, tyre: 0.33, tread: 0.25, axles: { front: 0.3, rear: -0.29 },
    deck: [[-0.5, 0.88], [-0.44, 0.93], [-0.2, 0.9], [0.18, 0.79], [0.36, 0.65], [0.48, 0.52], [0.5, 0.48]],
    flare: { front: 0.02, rear: 0.03 }, haunch: { front: 0.09, rear: 0.02 },
    nose: { plan: 0.08, bow: 0.1, rake: 0.35 }, tail: { plan: 0.05, bow: 0.04, rake: 0.05 },
    cabin: { at: [0.21, -0.02, -0.16, -0.38], roof: 1.16, base: 0.78, lean: 0.55, taper: 0.08 },
    quarter: 0.12, slant: -0.16, backlight: 0.75, doors: [0.12, -0.15], front: 'slash', rear: 'bar', rim: DARK,
    wing: [0.2, 0.26, 0.86], gill: 'intake',
  },
  suv: {
    ...COUPE, length: 4.55, width: 1.88, sill: 0.36, tyre: 0.395, tread: 0.26, axles: { front: 0.31, rear: -0.31 },
    deck: [[-0.5, 1.06], [-0.47, 1.14], [-0.2, 1.13], [0.2, 1.12], [0.37, 1.07], [0.475, 0.98], [0.5, 0.9]],
    flare: { front: 0.03, rear: 0.03 }, haunch: { front: 0, rear: 0 },
    nose: { plan: 0.09, bow: 0.12, rake: 0.05 }, tail: { plan: 0.05, bow: 0.05, rake: 0.03 },
    cabin: { at: [0.215, 0.09, -0.425, -0.492], roof: 1.8, base: 0.84, lean: 0.2, taper: 0.03 },
    quarter: 0.0, slant: 0.06, backlight: 0.92, doors: [0.17, -0.03, -0.215], pillars: [-0.03, -0.235], front: 'box', rear: 'tall', rim: CHUNKY,
    cladding: true, exhausts: [],
  },
  // Rear-engined: a round nose, broad hips and one slope from roof to tail.
  fastback: {
    ...COUPE, length: 4.3, width: 1.84, sill: 0.17, tyre: 0.34, tread: 0.26, axles: { front: 0.3, rear: -0.28 },
    deck: [[-0.5, 0.86], [-0.455, 0.94], [-0.3, 0.93], [0.17, 0.88], [0.34, 0.79], [0.46, 0.65], [0.5, 0.57]],
    flare: { front: 0.035, rear: 0.075 }, haunch: { front: 0.045, rear: 0.045 },
    nose: { plan: 0.19, bow: 0.25, rake: 0.2 }, tail: { plan: 0.13, bow: 0.14, rake: 0.18 },
    cabin: { at: [0.185, 0.015, -0.11, -0.45], roof: 1.29, base: 0.75, lean: 0.46, taper: 0.17 },
    quarter: 0.42, slant: -0.14, backlight: 0.62, doors: [0.125, -0.15], front: 'sport', rear: 'bar', rim: ALLOY,
    exhausts: [0.42, 0.56],
  },
  // A long flat bonnet, a cabin set back, a short square tail.
  muscle: {
    ...COUPE, length: 4.75, width: 1.9, sill: 0.2, tyre: 0.35, tread: 0.27, axles: { front: 0.305, rear: -0.275 },
    deck: [[-0.5, 0.92], [-0.47, 0.98], [-0.25, 0.96], [0.08, 0.95], [0.34, 0.92], [0.47, 0.85], [0.5, 0.78]],
    flare: { front: 0.02, rear: 0.05 }, haunch: { front: 0.02, rear: 0.045 },
    nose: { plan: 0.06, bow: 0.08, rake: -0.06 }, tail: { plan: 0.06, bow: 0.06, rake: 0.08 },
    cabin: { at: [0.085, -0.06, -0.2, -0.36], roof: 1.35, base: 0.79, lean: 0.36, taper: 0.08 },
    quarter: 0.2, slant: -0.1, doors: [0.045, -0.19], front: 'band', rear: 'wide', rim: { ...ALLOY, wide: [0.42, 0.3], size: 0.7 },
    stripe: true, scoop: true, exhausts: [0.56],
  },
  // Long and low, the cabin over the rear axle, the tail drawn out.
  gt: {
    ...COUPE, length: 4.65, width: 1.9, sill: 0.17, tyre: 0.35, tread: 0.27, axles: { front: 0.325, rear: -0.28 },
    deck: [[-0.5, 0.87], [-0.45, 0.93], [-0.25, 0.91], [0.07, 0.89], [0.32, 0.81], [0.46, 0.67], [0.5, 0.59]],
    flare: { front: 0.035, rear: 0.06 }, haunch: { front: 0.04, rear: 0.045 },
    nose: { plan: 0.17, bow: 0.24, rake: 0.14 }, tail: { plan: 0.13, bow: 0.13, rake: 0.16 },
    cabin: { at: [0.09, -0.07, -0.2, -0.43], roof: 1.26, base: 0.75, lean: 0.48, taper: 0.15 },
    quarter: 0.4, slant: -0.14, backlight: 0.8, doors: [0.045, -0.2], front: 'sport', rear: 'slash', rim: FINE, gill: 'vent',
    exhausts: [0.44, 0.6],
  },
  // Heavy and square-shouldered, with four round lamps.
  brute: {
    ...COUPE, length: 4.65, width: 1.94, sill: 0.18, tyre: 0.355, tread: 0.28, axles: { front: 0.305, rear: -0.29 },
    deck: [[-0.5, 0.94], [-0.46, 1.0], [-0.25, 0.96], [0.16, 0.94], [0.35, 0.87], [0.47, 0.75], [0.5, 0.69]],
    flare: { front: 0.05, rear: 0.06 }, haunch: { front: 0.02, rear: 0.02 },
    nose: { plan: 0.09, bow: 0.14, rake: 0.06 }, tail: { plan: 0.05, bow: 0.06, rake: 0.06 },
    cabin: { at: [0.155, -0.01, -0.18, -0.38], roof: 1.37, base: 0.79, lean: 0.4, taper: 0.1 },
    quarter: 0.3, slant: -0.12, doors: [0.11, -0.16], front: 'box', rear: 'quad', rim: { ...DARK, metal: 0.3 },
    wing: [0.13, 0.17, 0.8], exhausts: [0.46, 0.62],
  },
  pony: {
    ...COUPE, length: 4.4, width: 1.86, sill: 0.19, tyre: 0.345, tread: 0.26, axles: { front: 0.315, rear: -0.29 },
    deck: [[-0.5, 0.92], [-0.465, 0.99], [-0.28, 0.96], [0.1, 0.94], [0.35, 0.88], [0.47, 0.78], [0.5, 0.71]],
    flare: { front: 0.025, rear: 0.055 }, haunch: { front: 0.03, rear: 0.04 },
    nose: { plan: 0.08, bow: 0.12, rake: -0.05 }, tail: { plan: 0.07, bow: 0.06, rake: 0.05 },
    cabin: { at: [0.115, -0.045, -0.17, -0.43], roof: 1.35, base: 0.78, lean: 0.4, taper: 0.12 },
    quarter: 0.12, slant: -0.12, backlight: 0.8, doors: [0.07, -0.18], front: 'band', rear: 'triple', rim: { ...ALLOY, metal: 0.3 },
    stripe: true, exhausts: [0.56],
  },
  // The longest bonnet and the smallest cabin of the lot.
  longnose: {
    ...COUPE, length: 4.5, width: 1.95, sill: 0.16, tyre: 0.35, tread: 0.3, axles: { front: 0.315, rear: -0.3 },
    deck: [[-0.5, 0.82], [-0.44, 0.9], [-0.25, 0.88], [0.0, 0.88], [0.3, 0.82], [0.46, 0.63], [0.5, 0.53]],
    flare: { front: 0.06, rear: 0.09 }, haunch: { front: 0.055, rear: 0.055 },
    nose: { plan: 0.18, bow: 0.26, rake: 0.22 }, tail: { plan: 0.12, bow: 0.14, rake: 0.1 },
    cabin: { at: [0.02, -0.12, -0.22, -0.4], roof: 1.19, base: 0.72, lean: 0.48, taper: 0.12 },
    quarter: 0.1, slant: -0.12, backlight: 0.75, doors: [-0.02, -0.2], front: 'slash', rear: 'wide', rim: DARK,
    stripe: true, gill: 'vent', scoop: true, wing: [0.17, 0.2, 0.82], exhausts: [0.1],
  },
  // Mid-engined and flat: the cabin forward, intakes behind the doors, a big wing.
  hyper: {
    ...COUPE, length: 4.5, width: 2.0, sill: 0.12, tyre: 0.335, tread: 0.3, axles: { front: 0.295, rear: -0.295 },
    deck: [[-0.5, 0.74], [-0.45, 0.82], [-0.25, 0.83], [0.24, 0.71], [0.38, 0.62], [0.48, 0.45], [0.5, 0.39]],
    flare: { front: 0.05, rear: 0.06 }, haunch: { front: 0.13, rear: 0.08 },
    nose: { plan: 0.12, bow: 0.3, rake: 0.4 }, tail: { plan: 0.07, bow: 0.08, rake: -0.1 },
    cabin: { at: [0.26, 0.04, -0.06, -0.4], roof: 1.1, base: 0.68, lean: 0.55, taper: 0.38 },
    quarter: 0.12, slant: -0.18, backlight: 0.55, doors: [0.15, -0.09], front: 'slash', rear: 'slash', rim: { ...DARK, spokes: 10, wide: [0.12, 0.1] },
    wing: [0.24, 0.3, 0.9], gill: 'intake', exhausts: [0.12],
  },
  pickup: {
    ...COUPE, length: 5.0, width: 1.9, sill: 0.4, tyre: 0.405, tread: 0.27, axles: { front: 0.315, rear: -0.295 },
    deck: [[-0.5, 1.12], [-0.48, 1.14], [-0.2, 1.14], [0.19, 1.13], [0.38, 1.09], [0.48, 1.02], [0.5, 0.95]],
    flare: { front: 0.035, rear: 0.035 }, haunch: { front: 0, rear: 0 },
    nose: { plan: 0.07, bow: 0.1, rake: 0.02 }, tail: { plan: 0.02, bow: 0.02, rake: 0 },
    cabin: { at: [0.2, 0.09, -0.09, -0.125], roof: 1.8, base: 0.84, lean: 0.21, taper: 0.02 },
    quarter: -0.1, slant: 0.02, backlight: 0.9, doors: [0.16, -0.085], front: 'box', rear: 'tall', rim: CHUNKY,
    cladding: true, well: [-0.482, -0.14, 0.66], exhausts: [0.6],
  },
};
