import * as THREE from 'three';
import { CAR_WIDTH_WORLD } from '../constants';
import { carParts, CAR_PAINT } from './carshape';
import type { CarBody } from '../cars';
import type { CopKind } from '../constants';
import { lampGlowTexture } from './signage';
import { compensateForGrade, kestrelParts } from './glbcar';

/**
 * What each police unit is drawn as (#584). Drawing only, and kept here rather
 * than in `COP_UNITS`: the sim reads that table and nothing in it should change
 * for a look. A cruiser is a saloon, the heavy ones are what they scale like.
 */
export const COP_BODY: Record<CopKind, CarBody> = {
  cruiser: 'saloon',
  unmarked: 'saloon',
  state: 'muscle',
  suv: 'suv',
  federal: 'fastback',
  elite: 'gt',
  enforcer: 'suv',
};

/**
 * The shapes of ambient traffic, as a pick list: mostly saloons and hatches,
 * a few of everything else. A traffic car has a colour and no kind (the sim
 * does not care what it is), so the view deals the shapes out as cars first
 * appear and remembers which each got.
 */
const TRAFFIC_BODIES: CarBody[] = ['saloon', 'hatch', 'saloon', 'coupe', 'hatch', 'suv', 'saloon', 'pickup', 'hatch', 'coupe', 'saloon', 'suv'];
const dealt = new WeakMap<object, CarBody>();
let dealtCount = 0;
export function trafficBody(car: object): CarBody {
  let body = dealt.get(car);
  if (!body) {
    body = TRAFFIC_BODIES[dealtCount++ % TRAFFIC_BODIES.length];
    dealt.set(car, body);
  }
  return body;
}

const BODY_W = CAR_WIDTH_WORLD;
const BODY_L = CAR_WIDTH_WORLD * 1.9;

/**
 * One car, built out of `carshape`'s parts.
 *
 * The body goes in first and stays first: `CarPool.place` repaints
 * `children[0]` every frame for every car on screen, and a name lookup there
 * would be a scene-graph walk per car per frame for no gain.
 */
export function makeCar(color: string, cop = false, style: CarBody = 'coupe'): THREE.Group {
  const car = new THREE.Group();
  // An authored body (`?look=models`, glbcar.ts), once it has loaded: it brings
  // its own wheels, glass and lamps, so none of the procedural fittings below.
  const authored = style === 'fastback' && !cop ? kestrelParts() : null;
  if (authored) {
    (authored[0].material as THREE.MeshStandardMaterial).color.set(color);
    for (const part of authored) car.add(part);
    addLampHalos(car);
    return addGlows(car);
  }
  const parts = carParts(BODY_W, style, cop);
  (parts.body.material as THREE.MeshLambertMaterial).color.set(
    cop ? '#15171d' : color,
  );
  car.add(parts.body, parts.glass, ...parts.wheels, ...parts.extras);

  if (cop) {
    const bar = new THREE.Mesh(
      new THREE.BoxGeometry(BODY_W * 0.5, BODY_W * 0.05, BODY_W * 0.11),
      new THREE.MeshBasicMaterial({ color: '#3b6bff' }),
    );
    bar.name = 'lightbar';
    // On the roof the shape actually has, over the foot `carshape` stands it on.
    bar.position.set(0, parts.roof + BODY_W * 0.062, parts.roofAt);
    car.add(bar);
    // The lights washing over the road round the car, after dark (#585). A
    // decal, as every other pool of light here is: ten cruisers, ten quads.
    const wash = new THREE.Mesh(
      new THREE.PlaneGeometry(BODY_W * 5.5, BODY_L * 3.4).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        map: lampGlowTexture(),
        color: '#000000',
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    wash.name = 'siren-wash';
    // Over the kerb as well: any lower and the pavement cut it off in a line.
    wash.position.y = 30;
    wash.visible = false;
    car.add(wash);
  }

  // Unlit, both ends (#221): a lens reads as lit because it is brighter than
  // the paint, not because the sun is on it. Both sides are one mesh, and the
  // tail is named as an authored car's light bar is, so `setBrakeLights` works
  // on every body.
  parts.tailLights.name = 'tail_bar';
  (parts.tailLights.material as THREE.MeshBasicMaterial).color.set(TAIL_RUNNING);
  parts.headlights.name = 'headlight';
  (parts.headlights.material as THREE.MeshBasicMaterial).color.set(HEADLIGHT_OFF);
  car.add(parts.tailLights, parts.headlights);
  for (const side of [-1, 1]) {
    for (const head of [true, false]) {
      const [x, y, z] = head ? parts.lamps.head : parts.lamps.tail;
      addHalo(car, head, new THREE.Vector3(side * x, y, z), parts.lamps.size);
    }
  }

  return addGlows(car);
}

/**
 * A glow round each lamp of an authored body, which turns on with the night.
 *
 * The lenses are flat unlit colour, which is all a procedural lamp is, but an
 * authored car is looked at closely enough that a lit lamp with no bloom reads
 * as a painted one. An additive sprite on the lamp's centre does what the
 * street lamps' pools do (`lampGlowTexture`), and `setNight` fades it.
 */
function addLampHalos(car: THREE.Group): void {
  const lamps = car.children.filter((c) => c.name === 'headlight' || /^lamp_tail_[lr]$/.test(c.name));
  for (const lamp of lamps) {
    const geometry = (lamp as THREE.Mesh).geometry;
    geometry.computeBoundingBox();
    const box = geometry.boundingBox!;
    const head = lamp.name === 'headlight';
    addHalo(car, head, box.getCenter(new THREE.Vector3()).add(lamp.position), (box.max.x - box.min.x) * (head ? 1.9 : 1.6) + BODY_W * 0.04);
  }
}

const TO_EYE = new THREE.Vector3();
const LAMP = new THREE.Vector3();
function addHalo(car: THREE.Group, head: boolean, at: THREE.Vector3, size: number): void {
  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: lampGlowTexture(),
      color: head ? '#fff4dc' : '#ff2412',
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: true,
    }),
  );
  halo.name = 'halo';
  halo.userData.strength = head ? 0.8 : 0.55;
  halo.userData.tail = !head;
  halo.position.copy(at);
  halo.scale.set(size, size * 0.7, 1);
  halo.visible = false;
  // A lamp glows at whoever it points at. A sprite faces the camera from
  // anywhere, so without this it stood out past the corner of the car seen
  // from the side or the far end: the red haze beside the tail in #620.
  const full = halo.material.color.clone();
  halo.onBeforeRender = (_renderer, _scene, camera) => {
    const e = car.matrixWorld.elements;
    TO_EYE.setFromMatrixPosition(camera.matrixWorld).sub(LAMP.setFromMatrixPosition(halo.matrixWorld)).normalize();
    const along = (TO_EYE.x * e[8] + TO_EYE.y * e[9] + TO_EYE.z * e[10]) / Math.hypot(e[8], e[9], e[10]);
    halo.material.color.copy(full).multiplyScalar(THREE.MathUtils.smoothstep(head ? along : -along, 0.1, 0.6));
  };
  car.add(halo);
}

/**
 * Fade a car's lamp halos with the night. A tail halo is also lit by the brake
 * (`setBrakeLights`), which shows by day as well: it is the one signal a chase
 * camera gets of what the car in front is doing.
 */
export function setHalos(car: THREE.Object3D, lit: number): void {
  const brake = (car.userData.brake as number | undefined) ?? 0;
  for (const part of car.children) {
    if (part.name !== 'halo') continue;
    const strength = part.userData.strength as number;
    const glow = part.userData.tail ? Math.max(lit * strength, brake * BRAKE_HALO) : lit * strength;
    (part as THREE.Sprite).material.opacity = glow;
    part.visible = glow > 0.02;
  }
}

/** Tail lens on a lit car, and braking: the second is the brighter. */
const TAIL_RUNNING = '#b8301f';
const TAIL_BRAKING = '#ff5a44';
const BRAKE_HALO = 0.85;

/**
 * Brake lights: the lens brightens and the tail halos come on, day or night.
 * Read-only from the view's side, the sim never hears of it.
 */
export function setBrakeLights(car: THREE.Object3D, on: boolean): void {
  if (!!car.userData.brake === on) return;
  car.userData.brake = on ? 1 : 0;
  for (const part of car.children) {
    if (!/^lamp_tail_[lr]$/.test(part.name) && part.name !== 'tail_bar') continue;
    ((part as THREE.Mesh).material as THREE.MeshBasicMaterial).color.set(on ? TAIL_BRAKING : TAIL_RUNNING);
  }
}

/** The contact shadow and the headlight beam, which any body wears. */
function addGlows(car: THREE.Group): THREE.Group {
  // Contact shadow (#580, behind `?look=pbr` with the car paint): the sun's
  // shadow map does not reach the dark crease under a car, which is what stops
  // it floating. A black quad on the road under it, made of the lamp glow's
  // radial falloff (black times a warm alpha texture is a soft black blot),
  // a little bigger than the footprint. Under the beam's height, over the road.
  if (CAR_PAINT.clearcoat) {
    const blot = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: '#000000',
        map: lampGlowTexture(),
        transparent: true,
        opacity: 0.8,
        depthWrite: false,
        fog: true,
      }),
    );
    blot.name = 'contact';
    blot.position.y = 4;
    blot.scale.set(BODY_W * 1.9, 1, BODY_L * 1.45);
    blot.castShadow = false;
    blot.receiveShadow = false;
    car.add(blot);
  }

  // The light the headlights actually throw, which is the half that makes a
  // night street drivable rather than merely occupied.
  //
  // A quad on the road rather than a spotlight, for `lamp-glow`'s reason
  // (#180): a real light per car is a slideshow and a quad is nothing. It uses
  // the same radial texture the lamps do, stretched down the road ahead, so
  // the two kinds of light on the tarmac are made of the same thing.
  // Built whether or not the texture is: `lampGlowTexture` needs a canvas and
  // returns null without one, and a beam that exists only in a browser is a
  // beam nothing can test. Without the map this is a flat quad, which is
  // exactly what a headless run never draws.
  const beam = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      map: lampGlowTexture(),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: true,
    }),
  );
  beam.name = 'beam';
  // Just off the deck, ahead of the nose. Any higher and it floats over a
  // kerb; any lower and it z-fights the road it is lighting.
  // Far enough ahead that the pool begins at the nose: centred any nearer, the
  // car stood in a puddle of its own light.
  beam.position.set(0, 6, BODY_L * 4.4);
  beam.scale.set(BODY_W * 4.2, 1, BODY_L * 8);
  beam.castShadow = false;
  beam.receiveShadow = false;
  beam.visible = false;
  car.add(beam);

  return car;
}

/** A headlight lens with nothing behind it: pale, but not a lamp. */
const HEADLIGHT_OFF = '#6f7481';
/** Lit. Warm rather than white, or it reads as another police light. */
const HEADLIGHT_ON = '#fff2cf';

/**
 * A pool of car meshes reused frame to frame. Traffic comes and goes as the
 * player moves, and allocating meshes per frame would churn the heap.
 */
export class CarPool {
  /** Every mesh made, with the body it was made as (#434). */
  private readonly pool: { car: THREE.Group; style: CarBody }[] = [];
  /** This frame's cars, in the order they were placed. */
  private placed: THREE.Group[] = [];
  private readonly taken = new Set<THREE.Group>();
  /** Cars built so far by every pool, so the view knows when one is new. */
  static built = 0;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly cop = false,
  ) {}

  /**
   * Take a car from the pool, placed, coloured and sized for this frame.
   *
   * `dim` darkens the body without needing a second material: a wreck is the
   * same car with the paint burnt off it (#94).
   */
  place(
    x: number,
    y: number,
    z: number,
    color: string,
    scale = 1,
    dim = 1,
    style: CarBody = 'coupe',
  ): THREE.Group {
    // A free mesh of the same body, or a new one: a pickup cannot be repainted
    // into a coupe, so the pool keeps them apart.
    let car = this.pool.find((entry) => entry.style === style && !this.taken.has(entry.car))?.car;
    if (!car) {
      car = makeCar(color, this.cop, style);
      this.pool.push({ car, style });
      CarPool.built++;
      this.scene.add(car);
    }
    this.taken.add(car);
    this.placed.push(car);
    car.visible = true;
    car.position.set(x, y, z);
    car.scale.setScalar(scale);
    // Cops are coloured too now that there are six kinds of them (#58): a
    // heavy SUV has to be readable as one before it is alongside you.
    const body = car.children[0] as THREE.Mesh;
    const paint = (body.material as THREE.MeshLambertMaterial).color;
    paint.set(color);
    // The grade veils a lacquer (scene/grade.ts); `compensateForGrade` gives it back
    // so a red car is still red on screen.
    if ((body.material as THREE.Material).userData.wear) compensateForGrade(paint);
    if (dim !== 1) paint.multiplyScalar(dim);
    return car;
  }

  /**
   * Fade whatever stands between the camera and the player, `solid` saying how
   * much of each car is left (`crowd.ts`). The paint goes thin and the glass
   * and wheels, whose materials every car shares, go at the halfway mark. The
   * lamps and the light it throws stay, so a cruiser on your bumper is felt.
   */
  seeThrough(solid: (car: THREE.Object3D) => number): void {
    for (const car of this.placed) {
      const share = solid(car);
      if (share === (car.userData.solid ?? 1)) continue;
      car.userData.solid = share;
      const body = car.children[0] as THREE.Mesh;
      const paint = body.material as THREE.Material;
      if (paint.transparent !== share < 1) {
        paint.transparent = share < 1;
        paint.depthWrite = share === 1;
        paint.needsUpdate = true;
      }
      paint.opacity = 0.16 + 0.84 * share;
      for (const part of car.children) {
        if (part === body || (part.name !== '' && part.name !== 'lightbar') || !(part instanceof THREE.Mesh)) continue;
        part.visible = share > 0.5;
      }
    }
  }

  /** Call before placing this frame's cars. */
  begin(): void {
    this.placed = [];
    this.taken.clear();
  }

  /** Hide whatever was not used this frame. */
  end(): void {
    for (const entry of this.pool) if (!this.taken.has(entry.car)) entry.car.visible = false;
  }

  /**
   * Turn the lights on as the city's do (#221).
   *
   * Driven by the same `lamps` figure `Cityscape.setNight` takes, so the cars
   * and the street agree about what time it is - the whole reason #180 put one
   * number behind both.
   *
   * Only over cars placed this frame: the pool holds meshes for the busiest
   * moment of the session and most of them are hidden most of the time.
   */
  setNight(amount: number): void {
    const lit = Math.max(0, Math.min(1, amount));
    for (const car of this.placed) {
      const beam = car.getObjectByName('beam') as THREE.Mesh | undefined;
      if (beam) {
        const material = beam.material as THREE.MeshBasicMaterial;
        // Well under 1, for `lamp-glow`'s reason, and under the lamps' own
        // strength as well: a beam brighter than the street lighting reads as a
        // spotlight sheet laid on the tarmac rather than as headlights.
        // A third of the player's, and wider for its length so its edge is
        // soft: from the chase camera a follower's pool is the nearest road
        // there is, and at the player's own strength it was the brightest.
        material.opacity = lit * 0.1;
        // Dipped, unlike the player's: at full length an oncoming car lit the
        // road behind you from forty metres in front.
        beam.position.z = BODY_L * 2.1;
        beam.scale.set(BODY_W * 3.4, 1, BODY_L * 3.5);
        beam.visible = lit > 0.02;
      }
      const wash = car.getObjectByName('siren-wash') as THREE.Mesh | undefined;
      if (wash) {
        // Black on a patrol, whose lights are off: `flashLightbars`.
        // At twice this it was one flat sheet of blue from kerb to kerb.
        (wash.material as THREE.MeshBasicMaterial).opacity = lit * 0.3;
        wash.visible = lit > 0.02;
      }
      setHalos(car, lit);
      for (const part of car.children) {
        if (part.name !== 'headlight') continue;
        ((part as THREE.Mesh).material as THREE.MeshBasicMaterial).color.set(
          lit > 0.02 ? HEADLIGHT_ON : HEADLIGHT_OFF,
        );
      }
    }
  }

  /**
   * Flash lightbars in step; `phase` is seconds.
   *
   * `from` skips the cars placed before it, which is how a patrol car keeps
   * its lights off (#177): a marked car going about its business with the
   * lightbar running is a pursuit as far as anyone glancing at it is
   * concerned, and the whole point of a patrol is that it is not one yet.
   */
  flashLightbars(phase: number, from = 0): void {
    const blue = Math.floor(phase * 6) % 2 === 0;
    for (let i = 0; i < this.placed.length; i++) {
      // What the lights throw on the road around the car (#585): nothing, for
      // one that is only on patrol. Pooled cars change role, so it is said.
      const wash = this.placed[i].getObjectByName('siren-wash') as THREE.Mesh | undefined;
      if (wash) (wash.material as THREE.MeshBasicMaterial).color.set(i < from ? '#000000' : blue ? '#2f5cff' : '#ff2a20');
      if (i < from) continue;
      const bar = this.placed[i].getObjectByName('lightbar') as
        THREE.Mesh | undefined;
      if (bar)
        (bar.material as THREE.MeshBasicMaterial).color.set(
          blue ? '#3b6bff' : '#ff3b30',
        );
    }
  }
}
