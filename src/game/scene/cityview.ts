import * as THREE from 'three';
import { SceneSamples } from './scenesamples';
import { TyreSmoke } from './smoke';
import { CarMotion, poseWheels, tyreRadius } from './carmotion';
import { AirDust } from './airdust';
import { WetScene } from './wetscene';
import { WET } from './wetroad';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type { City, CityRoad } from '../city/types';
import { UNITS_PER_METRE } from '../constants';
import { segmentIntersection } from '../city/grid';
import { groundAt } from '../city/terrain';
import { CameraDirector } from './cameras';
import { screenHeight } from './onscreen';
import type { Hud } from './hud';
import { QuickWheel } from '../quickwheel';
import { TouchControls, CITY_BUTTONS, type ControlId } from '../touch';
import { using } from '../controls';
import { PadReader, rumble } from '../gamepad';
import { GameAudio } from '../audio';
import { Ears } from '../sound/ears';
import { daylightAt, overcast } from './daylight';
import { AoPass } from './ao';
import { CAR_PAINT } from './carshape';
import { makeGradePass, setGradeHour } from './grade';
import { fillWithoutReflections } from './lightmodel';
import { Governor, guessQuality, QUALITY, type QualityLevel, type QualitySpec } from './quality';
import { onSettings, type Quality } from '../settings';
import { DEFAULT_LOOK, type Look } from './look';
import { Cityscape } from './cityscape';
import { compensateForGrade, loadKestrelModel, wearPaint } from './glbcar';
import { makeCar, CarPool, COP_BODY, trafficBody, setBrakeLights, setHalos } from './cars';
import { CityTrucks } from './trucks';
import { RouteLines } from './routelines';
import { carById, type CarBody } from '../cars';
import { besides, Brakes, solidity } from './crowd';
import { steerOf, type CityWorld, type InputState } from '../cityworld';
import {
  STEP,
  COP_UNITS,
  SPIKE_REACH,
  REPAIR_RANGE,
  DAMAGE_FREE,
  BLOOM_STRENGTH,
  BLOOM_RADIUS,
  BLOOM_THRESHOLD,
  BLOOM_SCALE,
  TRUCK_COUNT,
  CAR_WIDTH_WORLD,
} from '../constants';

const M = UNITS_PER_METRE;

/**
 * What the loop is doing with the world. `title`: the city runs and nobody is
 * driving. `paused`: nothing moves, nothing sounds, and nothing is drawn that
 * is not already on the screen.
 */
export type ViewMode = 'driving' | 'title' | 'paused';

const NO_INPUT: InputState = { up: false, down: false, left: false, right: false, nitro: false, confirm: false };

/** Half-width of the sun shadow frustum (#580); its map's side is in `quality.ts`. */
const SHADOW_REACH = 220 * M;
/** How far the view moves before the city is culled again, and the slack that allows it. */
const CULL_STEP = 40 * M;

/**
 * A camera you can fly around Kestrel Bay with (#84).
 *
 * The car cannot be driven in the city yet - its motion model is still
 * road-relative until #86 - so this is how the city gets looked at in the
 * meantime, and how `npm run cityshot` screenshots it. It is scaffolding, but
 * not throwaway scaffolding: a free camera over the world stays useful as a
 * debug and photo view once there is a car down there.
 *
 * Named viewpoints exist so screenshots are comparable between runs. A shot of
 * "wherever the camera drifted to" cannot show that a change made anything
 * better or worse.
 */
export type Viewpoint = 'aerial' | 'downtown' | 'bridge' | 'street' | 'overpass';

interface Shot {
  position: THREE.Vector3;
  target: THREE.Vector3;
}

/**
 * The haze the city sits in (#75).
 *
 * Pale and cool rather than the blue-grey it was: this is a coastal city in
 * bright daylight, and the horizon is meant to wash out rather than to end in
 * a line.
 */
const HAZE = new THREE.Color('#cfe1ef');

/**
 * A checkpoint gate: two tall posts you drive between (#70).
 *
 * Tall on purpose. The thing it has to do is be visible over traffic and over
 * a rise from a couple of hundred metres away, because the moment it matters
 * is the moment you are deciding which way to take the next junction.
 */
/**
 * A repair gantry: two legs and a lit crossbar over the road (#95).
 *
 * Green, and the only green thing in the city, so what it is needs no label.
 */
function makeRepairGantry(): THREE.Group {
  const gantry = new THREE.Group();
  const M2 = UNITS_PER_METRE;
  const frame = new THREE.MeshLambertMaterial({ color: '#2f3a34' });
  const lit = new THREE.MeshBasicMaterial({ color: '#5adc82' });

  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(1.2 * M2, 9 * M2, 1.2 * M2), frame);
    leg.position.set(side * REPAIR_RANGE * 0.8, 4.5 * M2, 0);
    gantry.add(leg);
  }
  const beam = new THREE.Mesh(
    new THREE.BoxGeometry(REPAIR_RANGE * 1.6 + 1.2 * M2, 1.6 * M2, 1.6 * M2),
    lit,
  );
  beam.position.y = 9.8 * M2;
  gantry.add(beam);
  return gantry;
}

function makeGate(): THREE.Group {
  const gate = new THREE.Group();
  const M2 = UNITS_PER_METRE;
  const material = new THREE.MeshBasicMaterial({
    color: '#7fe3ff',
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
    fog: false,
  });
  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(1.4 * M2, 16 * M2, 1.4 * M2), material);
    post.position.set(side * 9 * M2, 8 * M2, 0);
    gate.add(post);
  }
  return gate;
}

export class CityView {
  private readonly renderer: THREE.WebGLRenderer;
  /** Bloom, which is most of what the look is (#75). */
  private readonly bloom: UnrealBloomPass;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly cityscape: Cityscape;
  private readonly city: City;
  /** Which look-development switches are on (#579); later phases read it. */
  readonly switches: Look;
  private readonly skyDome: THREE.Mesh;
  private readonly sun: THREE.DirectionalLight;
  private readonly sunDir = new THREE.Vector3(0, 1, 0);
  private shadowFlagTick = 0;
  /** Sky reflections for lacquered paint (#580), re-cut as the hour moves. */
  private envMap: THREE.Texture | null = null;
  private envCloud = 0;
  private readonly brakes = new Brakes();
  private warmed = false;
  private carsFlagged = 0;
  private envAt = -99;
  private pmrem?: THREE.PMREMGenerator;
  private readonly shadowTmp = new THREE.Vector3();
  private readonly shadowCentre = new THREE.Vector3();
  private readonly shadowX = new THREE.Vector3();
  private readonly shadowRight = new THREE.Vector3();
  private readonly shadowUp = new THREE.Vector3();
  private readonly gradePass = makeGradePass();
  private readonly fill: THREE.HemisphereLight;
  /**
   * The player's headlights, as a real light (#585). The only one besides the
   * sun: the beam decal lights a flat road and nothing standing on it, and
   * what a driver needs to see at night is the wall, the tree and the car.
   */
  private readonly headlights = new THREE.SpotLight('#fff0d0', 0, 140 * M, 0.5, 0.85, 0);
  /** The hour the lights were last set to, so they are not rebuilt per frame. */
  private litAt = -1;
  /** And the cloud they were set for (#585). */
  private cloudAt = 0;
  /**
   * Fog range at street level. The reference's skylines sit well inside their
   * haze (#580), so `grade` pulls the near edge in and the far edge too; the
   * aerial view still scales it up with height.
   */
  private readonly fogNear: number;
  private fogFar: number;
  /** What the picture may cost; see `quality.ts`. */
  private spec: QualitySpec = QUALITY.high;
  private level: QualityLevel = 'high';
  /** Only while the setting is `auto`. */
  private governor: Governor | null = null;
  private size = { width: 1, height: 1 };
  private readonly ao: AoPass;
  private readonly samples = new SceneSamples();
  /** Culling: where it was last done, and whether it is due whatever moved. */
  private readonly culledAt = new THREE.Vector3();
  private readonly culledCentre = new THREE.Vector3();
  private readonly culledSun = new THREE.Vector3();
  private cullDue = true;
  /** With `shadowsHeld`: the shadow map has to be drawn again. */
  private shadowDue = true;
  private readonly heldCentre = new THREE.Vector3();
  private readonly heldSun = new THREE.Vector3();
  /** How lit the streets are, so the cars can be told every frame (#221). */
  private lamps = 0;

  /** Where the camera is looking, in yaw/pitch, so flying feels like flying. */
  private yaw = 0;
  private pitch = -0.35;
  private readonly velocity = new THREE.Vector3();
  private readonly held = new Set<string>();
  private dragging = false;
  private last = performance.now();

  /** When set, the camera chases this car instead of flying free. */
  private world: CityWorld | null = null;
  private hud: Hud | null = null;
  private car = makeCar('#d8442f');
  /** Lean, dive and wheel turn for the player's car (#584). */
  private readonly motion = new CarMotion();
  /** The body the player's car mesh was built as, so a change of car rebuilds it (#434). */
  private carStyle: CarBody = 'coupe';
  /** Off the rear tyres while they spin on the spot (#360). */
  private readonly smoke = new TyreSmoke();
  /** `?look=particles` (#582): dust in the air about the camera. */
  private readonly dust: AirDust | null;
  /** Rain, spray and the lights on a wet road (#585). */
  private readonly weather: WetScene;
  /** Which profile the player's mesh is currently painted as (#67). */
  private wearing = '';
  private readonly trafficCars: CarPool;
  private readonly haulTrucks: CityTrucks;
  private readonly copCars: CarPool;
  private readonly wreckCars: CarPool;
  private readonly parkedCars: CarPool;
  private readonly rivalCars: CarPool;
  /** The next gate, as a pair of posts. Reused: there is only ever one. */
  private readonly gate = makeGate();
  /** The route ahead, on the road (#443). */
  private readonly routeLines = new RouteLines();
  /** How beaten up the mesh is currently painted, so a frame is not a repaint. */
  private wearingDamage = -1;
  /** Spike strips, reused frame to frame: they come and go with the pursuit. */
  private readonly spikePlates: THREE.Mesh[] = [];
  private readonly repairShops: THREE.Group[] = [];
  private siren = 0;
  /** The Quick Wheel (#90). Opened with L while the world runs on. */
  private readonly wheel = new QuickWheel();
  /** Keys that were down last frame, so a hold is not nine presses. */
  private readonly wasDown = new Set<string>();
  /** On-screen controls, so Kestrel Bay can be driven on a phone (#89). */
  private touch: TouchControls | null = null;
  private readonly pad = new PadReader();
  /** Hears every reading of the gamepad, running or not, for whoever has menus to work. */
  onPad: ((pad: PadReader) => void) | null = null;
  private hurtWas = 0;
  /**
   * Sound in the city (#76).
   *
   * Synthesized, never recorded: an engine that pitches with speed, a siren
   * that fades in with the pursuit, and the radio's squelch. WebAudio needs a
   * gesture, so it starts on the first key or the first touch.
   */
  private readonly audio = new GameAudio();
  private readonly ears = new Ears();
  private readonly director: CameraDirector;
  private accumulator = 0;
  private mode: ViewMode = 'driving';
  /** The picture is out of date although the world has not moved: a resize. */
  private stale = true;
  /** How far round the title's camera has gone. */
  private orbit = 0;
  /** A frame threw. The loop has stopped; this is the last thing it does. */
  onCrash: ((error: unknown) => void) | null = null;
  /** Confirm as of last frame, so a flyover skips on a press and not on the hold that started the race (#359). */
  private confirmWas = false;

  constructor(canvas: HTMLCanvasElement, city: City, look: Look = DEFAULT_LOOK) {
    this.city = city;
    this.switches = look;
    this.fogNear = 120 * M;
    this.fogFar = 2000 * M;

    // A 5 km city seen from 2 km up spans a depth range a normal buffer cannot
    // hold: road markings 6 cm above the asphalt z-fight into streaks by the
    // far side of the map. A logarithmic buffer spends its precision where the
    // geometry actually is.
    // `outputBufferType` is what lets the renderer run post-processing effects
    // at all (#75): it renders into a half-float buffer, applies the effects,
    // and then does the tone mapping and the colour conversion once at the end.
    CAR_PAINT.clearcoat = look.has('pbr');
    // Authored car bodies (#584): fetched in the background, then the car is rebuilt.
    if (look.has('models')) void loadKestrelModel().then(() => { this.carStyle = '' as CarBody; });
    if (CAR_PAINT.clearcoat) this.car = makeCar('#d8442f');
    fillWithoutReflections();
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      logarithmicDepthBuffer: true,
      outputBufferType: THREE.HalfFloatType,
    });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, this.spec.pixelRatio));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    // Up from 1.25 (#75). ACES rolls the highlights off on its own, so a
    // brighter exposure gives sunlight rather than a clipped white sky.
    this.renderer.toneMappingExposure = 1.28;

    this.scene.background = HAZE;
    // The map has an edge, and fog is what stops you seeing it end. Its range
    // is set per frame from how high the camera is: fog tuned for a street is
    // an opaque wall from 2 km up, and fog tuned for altitude does nothing at
    // street level.
    this.scene.fog = new THREE.Fog(HAZE, 400 * M, 2600 * M);

    // A city 5 km across needs a far plane to match. The near plane is kept
    // well off zero so the depth buffer still has precision left at distance.
    // Far enough to reach the sea drawn beyond the map edge, or the horizon
    // gets clipped away and the bay ends in mid-air.
    this.camera = new THREE.PerspectiveCamera(60, 1, 2 * M, 14000 * M);

    // A hard warm sun low enough to throw the buildings' faces into relief.
    // Kept, along with the fill, because both of them move through the day now
    // (#180): `daylight.ts` decides what they are at an hour and `lighting`
    // below applies it. These are the values it hands back at one in the
    // afternoon, so nothing about midday changed.
    this.sun = new THREE.DirectionalLight('#fff0cf', 3.3);
    this.sun.position.set(-0.55, 0.78, 0.35).multiplyScalar(1000 * M);
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.setScalar(this.spec.shadowMap);
    const shadowCam = this.sun.shadow.camera;
    shadowCam.left = shadowCam.bottom = -SHADOW_REACH;
    shadowCam.right = shadowCam.top = SHADOW_REACH;
    shadowCam.near = 1;
    shadowCam.far = 2400 * M;
    // Slope-scaled by the normal, because a city of boxes and flat ground
    // acnes on every face at a low sun.
    this.sun.shadow.normalBias = 0.35 * M;
    this.sun.shadow.bias = -0.0004;
    // Generous fill: under a single hard sun every face turned away goes black
    // and the city reads as silhouettes rather than as buildings. Cooler than
    // the sun and warmer off the ground, which is what daylight by the sea
    // actually does to a wall.
    this.fill = new THREE.HemisphereLight('#dcefff', '#a2937c', 1.4);
    this.scene.add(this.fill);

    this.scene.add(this.headlights, this.headlights.target);

    this.skyDome = this.sky();
    this.scene.add(this.skyDome);

    this.cityscape = new Cityscape(city, undefined, { photo: this.switches.has('materials'), leaves: this.switches.has('trees'), wires: this.switches.has('clutter'), kit: this.switches.has('buildings') });
    this.scene.add(this.cityscape.group);

    this.weather = new WetScene(this.scene, this.cityscape.group);

    this.car.visible = false;
    this.scene.add(this.car);
    this.scene.add(this.smoke.group);
    this.dust = this.switches.has('particles') ? new AirDust() : null;
    if (this.dust) this.scene.add(this.dust.points);
    this.trafficCars = new CarPool(this.scene);
    this.haulTrucks = new CityTrucks(TRUCK_COUNT);
    this.scene.add(this.haulTrucks.group);
    this.copCars = new CarPool(this.scene, true);
    // Wrecks come out of their own pool rather than the one they were in: a
    // wrecked cruiser has stopped being a cop car, lightbar included.
    this.wreckCars = new CarPool(this.scene);
    // The cars still waiting to be found (#67). Their own pool, because they
    // are neither traffic nor police and they must not flash a lightbar.
    this.parkedCars = new CarPool(this.scene);
    this.rivalCars = new CarPool(this.scene);
    this.gate.visible = false;
    this.scene.add(this.gate);
    this.scene.add(this.routeLines.mesh);
    // Honour the same preference the Canvas game does: no orbit, no cuts, no
    // shake, just a camera behind the car.
    this.director = new CameraDirector(
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
    );

    // Bloom, through the renderer's own effect pipeline rather than through
    // `EffectComposer`. The legacy composer applies tone mapping in its output
    // pass *and* leaves the renderer applying it too, which double-maps the
    // frame: pale sky, dark buildings, and no obvious cause. `three/examples/jsm`
    // ships inside the three.js package, so this is not a new dependency -
    // ADR-0004 already bought it.
    this.bloom = new UnrealBloomPass(
      new THREE.Vector2(1, 1),
      BLOOM_STRENGTH,
      BLOOM_RADIUS,
      BLOOM_THRESHOLD,
    );
    this.ao = new AoPass(this.camera);
    this.renderer.setEffects([this.samples, this.ao, this.bloom, this.gradePass]);

    this.look('aerial');
    this.listen(canvas);
  }

  /**
   * Drive `world` instead of flying. The camera becomes a chase camera and the
   * car appears; #88 is where cameras become a first-class concept, so this is
   * the simplest thing that lets the city be driven in the meantime.
   */
  drive(world: CityWorld, hud: Hud | null = null, overlay?: HTMLCanvasElement): void {
    this.world = world;
    this.hud = hud;
    this.car.visible = true;
    let asked: Quality | null = null;
    onSettings((settings) => {
      this.audio.setLevels(settings);
      // Only when it changed: a volume must not start `auto` over.
      if (settings.quality === asked) return;
      asked = settings.quality;
      // In dev `auto` is `high`: a tool's picture must not depend on how busy
      // the machine is.
      this.setQuality(import.meta.env.DEV && asked === 'auto' ? 'high' : asked);
    });

    // Bound to the HUD canvas rather than the WebGL one: the HUD is the layer
    // the buttons are drawn on, and hit-testing has to happen in the same
    // coordinates as the drawing or the buttons are not where they look.
    if (overlay && hud) {
      this.touch = new TouchControls(overlay, () => this.audio.start(), CITY_BUTTONS());
      hud.touch = this.touch;
    }
  }

  /** A gradient dome, so the horizon is a horizon and not a flat wall of colour. */
  private sky(): THREE.Mesh {
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(5000 * M, 24, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {
          top: { value: new THREE.Color('#3f7fd0') },
          bottom: { value: HAZE },
          // The sun's glow in the haze (#580).
          sunDir: { value: new THREE.Vector3(0, 1, 0) },
          sunTint: { value: new THREE.Color('#ffd9a0') },
          glow: { value: 0 },
          // Clouds (#580): how much of the day they are, and how dark the night
          // leaves them.
          cover: { value: 0.5 },
          dayness: { value: 1 },
          overcast: { value: 0 },
        },
        vertexShader: `
          varying vec3 vWorld;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorld = wp.xyz - cameraPosition;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }`,
        fragmentShader: `
          uniform vec3 top;
          uniform vec3 bottom;
          uniform vec3 sunDir;
          uniform vec3 sunTint;
          uniform float glow;
          uniform float cover;
          uniform float dayness;
          uniform float overcast;
          varying vec3 vWorld;

          float hash(vec2 p) {
            p = fract(p * vec2(123.34, 456.21));
            p += dot(p, p + 45.32);
            return fract(p.x * p.y);
          }
          float vnoise(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
                       mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
          }
          // Five octaves, each rotated so the grid does not show.
          float fbm(vec2 p) {
            float sum = 0.0;
            float amp = 0.5;
            mat2 rot = mat2(0.8, -0.6, 0.6, 0.8);
            for (int i = 0; i < 5; i++) {
              sum += amp * vnoise(p);
              p = rot * p * 2.03;
              amp *= 0.5;
            }
            return sum;
          }
          // Cloud density along a direction, from a flat deck overhead: the
          // projection is what makes the clouds crowd together toward the
          // horizon, which is most of what makes them read as far away.
          float clouds(vec3 dir) {
            vec2 uv = dir.xz / (dir.y + 0.12) * 0.9;
            float d = fbm(uv + vec2(3.7, 1.3));
            // Wide soft masses with a ragged edge, not scattered puffs.
            return smoothstep(1.0 - cover, 1.0 - cover + 0.32, d);
          }
          void main() {
            // A flatter curve than before, so the sky holds its blue overhead
            // and blows out over a wide band at the horizon rather than in a
            // thin strip (#75).
            float h = clamp(pow(max(normalize(vWorld).y, 0.0), 0.42), 0.0, 1.0);
            vec3 dir = normalize(vWorld);
            // The haze is brightest and warmest toward the sun and hugs the
            // horizon, which is what lets a skyline sit in it (#580).
            float toSun = pow(max(dot(dir, normalize(sunDir)), 0.0), 2.0);
            vec3 col = mix(bottom, top, h);
            col = mix(col, sunTint, glow * toSun * (1.0 - h) * 0.9);
            // Clouds: lit from the sun's side and shaded on the other, thinning
            // into the haze at the horizon so none of them has an edge there.
            if (dir.y > 0.0) {
              float c = clouds(dir);
              if (c > 0.0) {
                vec3 sd = normalize(sunDir);
                float c2 = clouds(normalize(dir + vec3(sd.x, 0.0, sd.z) * 0.06));
                float lit = clamp(1.0 - (c2 - c) * 2.5, 0.0, 1.0);
                vec3 bright = mix(vec3(1.0), sunTint, 0.35);
                vec3 shade = mix(top, bottom, 0.55) * 0.85;
                vec3 cc = mix(shade, bright, lit * 0.8 + 0.1);
                // Night keeps them, dark.
                cc *= mix(0.12, 1.0, dayness);
                float edge = smoothstep(0.0, 0.2, dir.y);
                col = mix(col, cc, c * edge * mix(0.92, 0.15, overcast));
              }
            }
            gl_FragColor = vec4(col, 1.0);
          }`,
      }),
    );
    sky.frustumCulled = false;
    return sky;
  }

  /** The average centre of every superblock of one district. */
  private districtCentre(kind: string): THREE.Vector3 {
    const cells = this.city.superblocks.filter((s) => s.district === kind);
    const at = new THREE.Vector3();
    for (const cell of cells) {
      at.x += (cell.bounds.minX + cell.bounds.maxX) / 2 / cells.length;
      at.z += (cell.bounds.minZ + cell.bounds.maxZ) / 2 / cells.length;
    }
    return at;
  }

  /** Put the camera at a named viewpoint, so two runs can be compared. */
  look(where: Viewpoint): void {
    const shot = this.shotFor(where);
    this.camera.position.copy(shot.position);

    const to = shot.target.clone().sub(shot.position);
    this.yaw = Math.atan2(-to.x, -to.z);
    this.pitch = Math.asin(to.clone().normalize().y);
    this.aim();
  }

  private shotFor(where: Viewpoint): Shot {
    const centre = new THREE.Vector3(
      (this.city.bounds.minX + this.city.bounds.maxX) / 2,
      0,
      (this.city.bounds.minZ + this.city.bounds.maxZ) / 2,
    );

    if (where === 'aerial') {
      // From the south, so north is at the top and the shot lines up with the
      // map `npm run city` draws. Two pictures of the same city that disagree
      // about which way is up are worth less than either alone.
      return {
        position: new THREE.Vector3(centre.x, 2200 * M, centre.z - 2900 * M),
        target: centre.clone().setY(this.groundY(centre.x, centre.z)),
      };
    }

    if (where === 'downtown') {
      const at = this.districtCentre('downtown');
      const y = this.groundY(at.x, at.z);
      return { position: new THREE.Vector3(at.x - 700 * M, y + 280 * M, at.z + 900 * M), target: at.clone().setY(y) };
    }

    if (where === 'overpass') {
      // Look along a street at the point the interstate crosses over it. This
      // is the shot that shows what ADR-0004 bought: two roads, one map
      // position, no way to turn from one onto the other. It has to be taken
      // from the street below, so find a real crossing rather than guessing at
      // a spot - guessing puts the camera inside a building.
      const shot = this.underAnOverpass();
      if (shot) return shot;
      return { position: new THREE.Vector3(centre.x, 200 * M, centre.z), target: centre };
    }

    if (where === 'bridge') {
      const span = this.city.roads.find((road) => road.bridge);
      if (!span) return { position: new THREE.Vector3(centre.x, 200 * M, centre.z), target: centre };
      // Stand off the end of the crossing and look along it, so the shot is of
      // the bridge rather than of the water near one.
      const a = this.city.nodes[span.a].pos;
      const b = this.city.nodes[span.b].pos;
      const at = new THREE.Vector3((a.x + b.x) / 2, 0, (a.z + b.z) / 2);
      const along = new THREE.Vector3(b.x - a.x, 0, b.z - a.z).normalize();
      const eye = at.clone().addScaledVector(along, -320 * M);
      return {
        position: eye.setY(this.groundY(eye.x, eye.z) + 70 * M),
        target: at,
      };
    }

    // Street level, looking down a downtown street: the view the game will
    // have. Standing on a road matters - the middle of a district is a block,
    // and a camera put there is inside a building looking at its own wall.
    // Any road if there is no downtown one. The map has been rebuilt around the
    // roads that were drawn (ADR-0009) and the districts a road carries are not
    // guaranteed to include one - and a viewpoint that throws is a black
    // rectangle with a stack trace behind it, which is what this was.
    const downtown = this.city.roads.filter((road) => road.district === 'downtown' && !road.bridge);
    const streets = downtown.length > 0 ? downtown : this.city.roads.filter((road) => !road.bridge);
    if (streets.length === 0) return { position: new THREE.Vector3(centre.x, 200 * M, centre.z), target: centre };
    const street = streets.reduce((best, road) => (road.length > best.length ? road : best), streets[0]);
    const from = this.city.nodes[street.a].pos;
    const to = this.city.nodes[street.b].pos;
    const along = new THREE.Vector3(to.x - from.x, 0, to.z - from.z).normalize();
    const eye = new THREE.Vector3(from.x, this.groundY(from.x, from.z) + 5 * M, from.z);
    const at = eye.clone().addScaledVector(along, 600 * M);
    return { position: eye, target: at.setY(this.groundY(at.x, at.z) + 24 * M) };
  }

  /**
   * How high the land is under a point (#254).
   *
   * Every fixed viewpoint was written against a world whose ground was a plane
   * at zero, so on a landscape they stand inside the hill they were meant to be
   * looking at: the street shot came out as a black rectangle.
   */
  private groundY(x: number, z: number): number {
    return groundAt(this.city.terrain, x, z);
  }

  /** Stand on a street, looking at the deck passing over it. */
  private underAnOverpass(): Shot | null {
    const { nodes, roads } = this.city;
    const deck = roads.filter((r) => r.class === 'interstate' && nodes[r.a].y > 4 * M);
    // Boulevards too: the authored network is almost all boulevard (ADR-0009),
    // and a shot that only looks under streets and arterials finds nothing.
    const streets = roads.filter(
      (r) => (r.class === 'street' || r.class === 'arterial' || r.class === 'boulevard'),
    );

    // The drawn network is a chain of short pieces (ADR-0009), so standing back
    // means walking along the street, not to the far end of one road.
    const STAND = 60 * M;
    const at = new Map<number, CityRoad[]>();
    for (const road of streets) {
      for (const end of [road.a, road.b]) at.set(end, [...(at.get(end) ?? []), road]);
    }
    const walk = (from: { x: number; z: number }, first: CityRoad, toward: number) => {
      let road = first;
      let node = toward;
      let was = from;
      for (let n = 0; n < 30; n++) {
        const pos = nodes[node].pos;
        if (Math.hypot(pos.x - from.x, pos.z - from.z) >= STAND) {
          // Part of the way down this piece: where the stand-off is reached.
          const near = Math.hypot(was.x - from.x, was.z - from.z);
          const t = (STAND - near) / Math.max(1, Math.hypot(pos.x - from.x, pos.z - from.z) - near);
          return { x: was.x + (pos.x - was.x) * t, z: was.z + (pos.z - was.z) * t };
        }
        const head = Math.atan2(pos.x - was.x, pos.z - was.z);
        let next: { road: CityRoad; node: number; turn: number } | null = null;
        for (const other of at.get(node) ?? []) {
          if (other === road) continue;
          const far = other.a === node ? other.b : other.a;
          const to = nodes[far].pos;
          const turn = Math.abs(Math.sin((Math.atan2(to.x - pos.x, to.z - pos.z) - head) / 2));
          if (turn < 0.35 && (!next || turn < next.turn)) next = { road: other, node: far, turn };
        }
        if (!next) return null;
        was = pos;
        road = next.road;
        node = next.node;
      }
      return null;
    };

    // The crossing with the most room under it: the deck is 12 m above sea
    // level, not above the ground (ADR-0007 rule 11), so on a hillside it can
    // be at the street's own height or under it.
    let best: { shot: Shot; room: number } | null = null;
    for (const span of deck) {
      const ia = nodes[span.a].pos;
      const ib = nodes[span.b].pos;
      for (const road of streets) {
        if (road.bridge) continue;
        const cross = segmentIntersection(ia, ib, nodes[road.a].pos, nodes[road.b].pos);
        if (!cross) continue;
        const ground = this.groundY(cross.x, cross.z);
        const room = nodes[span.a].y - ground;
        if (room < 5 * M || (best && room <= best.room)) continue;
        const eye = walk(cross, road, road.a) ?? walk(cross, road, road.b);
        if (!eye) continue;
        best = {
          room,
          shot: {
            // Eye height on the ground where it stands, not a fixed height: a
            // fixed one is under the hill as often as it is over the road.
            position: new THREE.Vector3(eye.x, this.groundY(eye.x, eye.z) + 3 * M, eye.z),
            target: new THREE.Vector3(cross.x, ground + room * 0.65, cross.z),
          },
        };
      }
    }
    if (best) return best.shot;
    return null;
  }

  private aim(): void {
    const forward = new THREE.Vector3(
      -Math.sin(this.yaw) * Math.cos(this.pitch),
      Math.sin(this.pitch),
      -Math.cos(this.yaw) * Math.cos(this.pitch),
    );
    this.camera.lookAt(this.camera.position.clone().add(forward));
  }

  private listen(canvas: HTMLCanvasElement): void {
    addEventListener('keydown', (e) => {
      // Only a real press. The Enter that picked Play in a menu goes on
      // repeating into the game, and would skip a flyover or start an event.
      if (e.repeat) {
        if (e.key === 'Tab') e.preventDefault();
        return;
      }
      // WebAudio will not start without a gesture, and this is the first one
      // most players make. Safe to call repeatedly.
      this.audio.start();
      using.device = 'keys';
      if (e.key.toLowerCase() === 'm') this.audio.toggleMute();
      // Tab holds the collection map open (#93), so it must not also walk the
      // browser's focus off the canvas.
      if (e.key === 'Tab') e.preventDefault();
      this.held.add(e.key.toLowerCase());
    });
    addEventListener('keyup', (e) => this.held.delete(e.key.toLowerCase()));

    canvas.addEventListener('pointerdown', () => (this.dragging = true));
    addEventListener('pointerup', () => (this.dragging = false));
    addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      this.yaw -= e.movementX * 0.003;
      this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch - e.movementY * 0.003));
    });
  }

  /** How much of the screen's height a vehicle takes up: `screenHeight` in `onscreen.ts`. */
  screenHeight(x: number, y: number, z: number, heading: number, w: number, l: number, h: number): number {
    return screenHeight(this.camera, x, y, z, heading, w, l, h);
  }

  resize(width: number, height: number): void {
    this.size = { width, height };
    this.stale = true;
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    // The bloom buffers are a blur, not detail: at half size they cost a
    // quarter as much and look the same.
    this.bloom.setSize(width * BLOOM_SCALE, height * BLOOM_SCALE);
  }

  /** The level being drawn now, which under `auto` can be lower than it began. */
  get quality(): QualityLevel {
    return this.level;
  }

  /**
   * Change the quality, live. `auto` guesses from the graphics chip and then
   * steps down if the frames come slowly.
   */
  setQuality(quality: Quality): void {
    const level = quality === 'auto' ? guessQuality(this.gpuName()) : quality;
    this.governor = quality === 'auto' ? new Governor(level) : null;
    this.apply(level);
  }

  private gpuName(): string {
    const gl = this.renderer.getContext();
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    return String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '');
  }

  private apply(level: QualityLevel): void {
    if (level === this.level) return;
    this.level = level;
    const spec = (this.spec = QUALITY[level]);
    // `low` keeps the beam decal: a light is paid for on every pixel.
    this.headlights.visible = level !== 'low';
    this.fogFar = spec.fogFar * M;

    const shadow = this.sun.shadow;
    if (shadow.mapSize.x !== spec.shadowMap) {
      shadow.map?.dispose();
      shadow.map = null;
      shadow.mapSize.setScalar(spec.shadowMap);
    }
    this.renderer.shadowMap.autoUpdate = !spec.shadowsHeld;
    this.shadowDue = true;
    // Flag every mesh again: what may cast depends on `shadowsHeld`.
    this.scene.traverse((o) => {
      if (o.userData.shadowFlagged && !o.userData.culled) o.userData.shadowFlagged = false;
    });
    this.shadowFlagTick = 0;

    this.renderer.setEffects([
      this.samples,
      ...(spec.ao ? [this.ao] : []),
      ...(spec.bloom ? [this.bloom] : []),
      this.gradePass,
    ]);
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, spec.pixelRatio));
    this.resize(this.size.width, this.size.height);
    this.cullDue = true;
  }

  /**
   * Repack the city's instances when the view has moved on (`instanceculler.ts`).
   * The slack is what lets a repack hold until the next one is due.
   */
  private cull(): void {
    const at = this.camera.position;
    const moved =
      Math.hypot(at.x - this.culledAt.x, at.z - this.culledAt.z) > CULL_STEP ||
      this.sun.target.position.distanceToSquared(this.culledCentre) > CULL_STEP * CULL_STEP ||
      this.sunDir.dot(this.culledSun) < 0.99995;
    if (!moved && !this.cullDue) return;
    this.cullDue = false;
    this.culledAt.copy(at);
    this.culledCentre.copy(this.sun.target.position);
    this.culledSun.copy(this.sunDir);
    // From high up the haze is pushed back (`fog.far` below), so the reach is too.
    const fog = this.scene.fog as THREE.Fog;
    this.cityscape.setPieces.cull({
      x: at.x,
      z: at.z,
      reach: Math.max(this.spec.reach * M, this.spec.reach === Infinity ? 0 : fog.far) + CULL_STEP,
      shadow: { centre: this.culledCentre, right: this.shadowRight, up: this.shadowUp, reach: SHADOW_REACH + 2 * CULL_STEP },
    });
  }

  /** Drive, sit at the title, or stop (`ViewMode`). */
  setMode(mode: ViewMode): void {
    this.mode = mode;
    // Whatever was held is not held any more: the key will come up over a menu
    // or another window, where nobody here hears it.
    this.held.clear();
    this.wasDown.clear();
    this.pad.forget();
    this.dragging = false;
    this.accumulator = 0;
    this.audio.hush(mode === 'paused');
  }

  /** From a key or a click on a menu, which never reaches this class's own listeners. */
  wakeAudio(): void {
    this.audio.start();
  }

  /** A press in a menu, which sounds although the game behind it is silent. */
  clickAudio(name: 'move' | 'pick' | 'back'): void {
    this.audio.click(name);
  }

  /**
   * Ask the browser for its gamepads, which is the only way to hear from one:
   * there is no event for a button. Before the frame, so that a press which
   * opens or closes a menu does it before anything is stepped.
   */
  private readPad(now: number): void {
    let pads: readonly (Gamepad | null)[] = [];
    try {
      pads = navigator.getGamepads?.() ?? [];
    } catch {
      // Forbidden to an embedded page. The keys still work.
    }
    this.pad.read(pads, now);
    if (this.pad.touched) {
      using.device = 'pad';
      using.padId = this.pad.id;
      this.audio.start();
    }
    this.onPad?.(this.pad);
    if (this.pad.lost && using.device === 'pad') using.device = 'keys';
  }

  /** Draw once more although nothing has moved, for a change that shows while paused. */
  redraw(): void {
    this.stale = true;
  }

  /** Fly, then draw. Speed scales with height, so the whole map is reachable. */
  frame(): void {
    const now = performance.now();
    if (this.governor?.frame((now - this.last) / 1000)) this.apply(this.governor.level);
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;

    if (this.world) {
      this.readPad(now / 1000);
      this.driveFrame(dt, this.world);
      return;
    }

    const held = (...keys: string[]) => keys.some((k) => this.held.has(k));
    const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));

    const push = new THREE.Vector3();
    if (held('w', 'arrowup')) push.add(forward);
    if (held('s', 'arrowdown')) push.sub(forward);
    if (held('d', 'arrowright')) push.add(right);
    if (held('a', 'arrowleft')) push.sub(right);
    if (held('e', ' ')) push.y += 1;
    if (held('q', 'shift')) push.y -= 1;

    // Faster the higher you are, or crossing 5 km at street speed is a chore.
    const speed = (60 + this.camera.position.y * 0.9) * (held('control') ? 4 : 1);
    this.velocity.lerp(push.normalize().multiplyScalar(speed), 0.18);
    this.camera.position.addScaledVector(this.velocity, dt);
    this.camera.position.y = Math.max(2 * M, this.camera.position.y);

    // The dome has to travel with the camera. Centred on the world origin it
    // is a finite ball you can see the edge of as soon as you are not standing
    // in the middle of the map.
    this.skyDome.position.copy(this.camera.position);

    // Held further off with altitude than it used to be (#75). Fog tuned for a
    // street turns a city seen from two kilometres up into a white sheet, and
    // the aerial view exists to be looked at.
    const fog = this.scene.fog as THREE.Fog;
    fog.near = Math.max(this.fogNear, this.camera.position.y * 1.3);
    fog.far = Math.max(this.fogFar, this.camera.position.y * 7);

    this.aim();
    this.shadows();
    this.cull();
    this.samples.want(this.spec.samples);
    this.renderer.render(this.scene, this.camera);
  }

  /**
   * Sun shadows (#580): one orthographic frustum around
   * the camera's ground point, pushed forward by half its reach so most of it
   * lies in front of the view. The centre is snapped to the shadow texel grid
   * in light space, or the shadow edges crawl as the camera moves.
   */
  private shadows(): void {
    // At once for a car just built: drawn without its reflections first, its
    // paint is compiled twice, and the second time is a second later in play.
    const fresh = CarPool.built !== this.carsFlagged;
    this.carsFlagged = CarPool.built;
    if (++this.shadowFlagTick % 60 === 1 || fresh) this.flagMeshes();
    const dir = this.sunDir;
    const cam = this.camera;
    const fwd = cam.getWorldDirection(this.shadowTmp);
    fwd.y = 0;
    fwd.normalize();
    const centre = this.shadowCentre.copy(cam.position);
    centre.y = 0;
    centre.addScaledVector(fwd, SHADOW_REACH * 0.55);
    if (this.spec.shadowsHeld) {
      const still = centre.distanceToSquared(this.heldCentre) < CULL_STEP * CULL_STEP && dir.dot(this.heldSun) > 0.99995;
      if (still && !this.shadowDue) return;
      this.heldCentre.copy(centre);
      this.heldSun.copy(dir);
      this.shadowDue = false;
      this.cullDue = true;
      this.renderer.shadowMap.needsUpdate = true;
    }
    // Light-space grid: project onto the two axes perpendicular to the sun.
    const texel = (2 * SHADOW_REACH) / this.sun.shadow.mapSize.x;
    const up = Math.abs(dir.y) > 0.99 ? this.shadowX.set(1, 0, 0) : this.shadowX.set(0, 1, 0);
    const right = this.shadowRight.crossVectors(up, dir).normalize();
    const above = this.shadowUp.crossVectors(dir, right).normalize();
    const r = Math.round(centre.dot(right) / texel) * texel;
    const u = Math.round(centre.dot(above) / texel) * texel;
    const d = centre.dot(dir);
    centre.copy(right).multiplyScalar(r).addScaledVector(above, u).addScaledVector(dir, d);
    this.sun.target.position.copy(centre);
    this.sun.position.copy(centre).addScaledVector(dir, 1000 * M);
    this.sun.target.updateMatrixWorld();
  }

  /** New meshes (traffic, props) turn up all game; mark each one once. */
  private flagMeshes(): void {
    const physical = this.switches.has('pbr') && this.switches.has('env');
    this.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mat = mesh.material as THREE.Material;
      if (physical && mat instanceof THREE.MeshPhysicalMaterial && mat.envMap !== this.envMap) {
        mat.envMap = this.envMap;
        mat.needsUpdate = true;
      }
      if (mesh.userData.shadowFlagged) return;
      mesh.userData.shadowFlagged = true;
      let root: THREE.Object3D | null = mesh;
      while (root && root !== this.cityscape.group) root = root.parent;
      const standing = root !== null;
      if (mat instanceof THREE.ShaderMaterial || mat instanceof THREE.MeshBasicMaterial) return;
      if (mat.transparent) return;
      mesh.castShadow = !this.spec.shadowsHeld || standing;
      mesh.receiveShadow = true;
    });
  }

  /**
   * Step the sim on its fixed timestep, then follow the car.
   *
   * The accumulator is not optional: physics has to run at `STEP` regardless
   * of frame rate, or the car behaves differently on different machines and
   * every number the playtests assert on is a number about this machine.
   */
  private driveFrame(dt: number, world: CityWorld): void {
    if (this.mode === 'paused') {
      // The last frame stays on the screen by itself, so a paused laptop can
      // rest. A resize clears the canvas, and that is the one redraw needed.
      if (this.stale) {
        this.stale = false;
        this.renderer.render(this.scene, this.camera);
        this.hud?.draw(world);
      }
      return;
    }
    const title = this.mode === 'title';
    // One reading of "is this control held", whether it came from a key, a
    // thumb or a gamepad. Everything below asks this and nothing below knows which it was.
    const touch = this.touch;
    const pad = this.pad;
    const pushed = (id: ControlId, ...keys: string[]) =>
      keys.some((k) => this.held.has(k)) || (touch !== null && touch.pressed(id));
    // Not at the title: a menu takes its keys before they get here, but the pad
    // is read in one place and its D-pad would work the Quick Menu behind.
    const held = (id: ControlId, ...keys: string[]) => pushed(id, ...keys) || (!title && pad.pressed(id));

    const input: InputState = title ? NO_INPUT : {
      up: held('up', 'w', 'arrowup'),
      down: held('down', 's', 'arrowdown'),
      left: held('left', 'a', 'arrowleft'),
      right: held('right', 'd', 'arrowright'),
      nitro: held('nitro', 'shift'),
      confirm: held('confirm', 'enter', ' '),
    };
    // How far, when it is only the pad asking. A key is all the way, so with
    // one down as well there is nothing for a stick to add.
    if (!title) {
      if (pad.steer !== 0 && !pushed('left', 'a', 'arrowleft') && !pushed('right', 'd', 'arrowright')) {
        input.steer = pad.steer;
      }
      if (pad.throttle > 0 && !pushed('up', 'w', 'arrowup')) input.throttle = pad.throttle;
      if (pad.brake > 0 && !pushed('down', 's', 'arrowdown')) input.brake = pad.brake;
    }

    if (input.confirm && !this.confirmWas) this.director.skipFlyover();
    this.confirmWas = input.confirm;

    // Slow motion is a multiplier on how much time the accumulator is fed, not
    // a change to the timestep: physics still runs at STEP, there is just less
    // of it per frame (#94).
    this.accumulator = Math.min(this.accumulator + dt * this.director.timeScale, 0.25);
    while (this.accumulator >= STEP) {
      world.step(STEP, input);
      this.accumulator -= STEP;
    }
    // Damage is the one number every kind of hit ends up in.
    const hurtBy = world.damage - this.hurtWas;
    this.hurtWas = world.damage;
    if (hurtBy > 0.002 && using.device === 'pad' && !title) {
      rumble(navigator.getGamepads()[pad.index], 0.25 + hurtBy * 6);
    }

    // A car with a different body is a different mesh, not a repaint (#434).
    if (world.car.body !== this.carStyle) {
      const was = this.car;
      this.car = makeCar(world.car.colour, false, world.car.body);
      this.car.visible = was.visible;
      this.scene.remove(was);
      this.scene.add(this.car);
      this.carStyle = world.car.body;
      this.motion.reset();
      this.wearing = '';
    }
    this.car.position.set(world.x, world.y, world.z);
    this.smoke.update(dt, world);
    // Yaw, then pitch about the car's own axle (#307): nose up the ramp, and
    // along its line of flight once it leaves it. Negative because a positive
    // turn about x tips the nose down.
    this.car.rotation.order = 'YXZ';
    this.car.rotation.y = world.heading;
    // Lean, dive and wheel turn (#584): view-side, read off the sim's own
    // speed and heading, so nothing here can reach back into it.
    const wheels = this.car.children.filter((c) => c.userData.wheel) as THREE.Mesh[];
    this.motion.update(dt, {
      speed: world.speed,
      heading: world.heading,
      steer: steerOf(input),
      airborne: world.airborne,
      maxSpeed: world.maxSpeed,
    });
    if (wheels.length > 0) {
      this.motion.advanceWheel(dt, world.speed, tyreRadius(wheels[0]));
      poseWheels(wheels, this.motion.steerAngle, this.motion.spin);
    }
    this.car.rotation.x = -world.pitch + this.motion.pitch;
    this.car.rotation.z = this.motion.roll;
    // Repaint and resize only when the car actually changed. A Street Find
    // swaps the profile mid-drive, and the mesh has to follow it.
    // Repainted when the car changes, and dulled as it gets beaten up (#95):
    // the damage bar says how bad it is and the paint says it without being
    // read. Both are rounded, so a steady drive is not a repaint every frame.
    const wear = Math.round(world.damage * 10) / 10;
    if (this.wearing !== `${world.car.id}${world.paint}` || this.wearingDamage !== wear) {
      this.wearing = `${world.car.id}${world.paint}`;
      this.wearingDamage = wear;
      const body = this.car.children[0] as THREE.Mesh;
      const paint = (body.material as THREE.MeshLambertMaterial).color;
      // What it is painted now, which after a workshop in a search (#338) is
      // not the colour it was found in.
      paint.set(world.paint);
      const hurt = Math.max(0, (wear - DAMAGE_FREE) / (1 - DAMAGE_FREE));
      paint.lerp(new THREE.Color('#4a4038'), hurt * 0.7);
      if ((body.material as THREE.Material).userData.wear) compensateForGrade(paint);
      wearPaint(body.material as THREE.Material, hurt);
      this.car.scale.setScalar(world.car.scale);
    }
    if (held('look', 'b')) this.director.glanceBack();
    // Tab holds the collection map open: what has been found, and where the
    // rest of it is. Held rather than toggled, so it cannot be left up.
    if (this.hud) this.hud.showMap = held('map', 'tab');
    world.lessons.map(held('map', 'tab'));
    if (held('skip', 'h')) world.lessons.skip();
    if (this.hud) this.hud.flyover = this.director.mode === 'flyover';
    this.quickWheel(world, held);

    this.trafficCars.begin();
    for (const car of world.traffic.cars) {
      const drawn = this.trafficCars.place(car.x, car.y, car.z, car.colour, 1, 1, trafficBody(car));
      drawn.rotation.y = car.heading;
      setBrakeLights(drawn, this.brakes.read(car, dt));
    }
    this.trafficCars.end();
    this.haulTrucks.update(world.trucks.cars);

    this.copCars.begin();
    // Patrols first, so everything placed after them is a car with its lights
    // on (#177). Sorting the pool this way is cheaper than a second pool, and
    // it is the only thing the renderer needs to know about the role.
    let lit = 0;
    const drawnCops: { x: number; y: number; z: number; heading: number }[] = [];
    for (const cop of world.police.cops) {
      if (cop.role !== 'patrol') continue;
      const unit = COP_UNITS[cop.kind];
      const drawn = this.copCars.place(cop.x, cop.y, cop.z, unit.colour, unit.scale, 1, COP_BODY[cop.kind]);
      drawn.rotation.y = cop.heading;
      setBrakeLights(drawn, this.brakes.read(cop, dt));
      lit++;
    }
    for (const cop of world.police.cops) {
      if (cop.role === 'patrol') continue;
      const unit = COP_UNITS[cop.kind];
      // Beside the car it is stopping and the unit in front, not in them.
      const room = (1 + unit.scale) / 2;
      let at: { x: number; z: number } = cop;
      for (const other of [...drawnCops, world]) {
        if (Math.abs(other.y - cop.y) > 2 * M) continue;
        at = besides({ ...at, heading: cop.heading }, other, CAR_WIDTH_WORLD * 0.95 * room, CAR_WIDTH_WORLD * 1.8 * room);
      }
      drawnCops.push({ ...at, y: cop.y, heading: cop.heading });
      const drawn = this.copCars.place(at.x, cop.y, at.z, unit.colour, unit.scale, 1, COP_BODY[cop.kind]);
      drawn.rotation.y = cop.heading;
      setBrakeLights(drawn, this.brakes.read(cop, dt));
    }
    // Parked cruisers come out of the same pool: they are cop cars, lightbars
    // and all, and a roadblock reads at distance because the lights do (#59).
    for (const block of world.police.roadblocks) {
      for (const car of block.cars) {
        const unit = COP_UNITS[car.kind];
        this.copCars.place(car.x, car.y, car.z, unit.colour, unit.scale, 1, COP_BODY[car.kind]).rotation.y = car.heading;
      }
    }
    this.siren += dt;
    this.copCars.flashLightbars(this.siren, lit);
    this.copCars.end();

    this.wreckCars.begin();
    for (const wreck of world.wrecks) {
      const car = this.wreckCars.place(wreck.x, wreck.y, wreck.z, wreck.colour, wreck.scale, 0.34, wreck.scale >= 1.2 ? 'suv' : 'saloon');
      // Rolled onto its side rather than sitting level, so a wreck reads as a
      // wreck from the far end of the street.
      car.rotation.set(0, wreck.heading, wreck.roll);
    }
    this.wreckCars.end();

    this.parkedCars.begin();
    for (const find of world.finds.waiting) {
      const profile = carById(find.car);
      const parked = this.parkedCars.place(
        find.at.x,
        find.y,
        find.at.z,
        profile.colour,
        profile.scale,
        1,
        profile.body,
      );
      parked.rotation.y = find.angle;
    }
    this.parkedCars.end();

    this.rivalCars.begin();
    if (world.race.state !== 'idle') {
      for (const racer of world.race.field) {
        // A car taken out is its wreck now (#350), and the wreck is drawn.
        if (racer.out) continue;
        const drawn = this.rivalCars.place(racer.x, racer.y, racer.z, racer.rival.color, 1, 1, carById(racer.rival.carId).body);
        drawn.rotation.y = racer.heading;
        setBrakeLights(drawn, this.brakes.read(racer, dt));
      }
    }
    // The one running for it (#66), in their own colour and their own car's
    // size, so the thing you are chasing is the thing you are about to own.
    const runner = world.claim.runner;
    if (runner) {
      const prize = carById(runner.rival.carId);
      const drawn = this.rivalCars.place(runner.x, runner.y, runner.z, prize.colour, prize.scale, 1, prize.body);
      drawn.rotation.y = runner.heading;
      setBrakeLights(drawn, this.brakes.read(runner, dt));
    }
    this.rivalCars.end();

    // Headlights on, at the same hour the street lamps come on (#221).
    for (const pool of [
      this.trafficCars,
      this.copCars,
      this.wreckCars,
      this.parkedCars,
      this.rivalCars,
    ]) {
      pool.setNight(this.lamps);
    }
    // Brake lights: the pedal down while rolling forward. Held at a standstill
    // it is reverse or a burnout, and a reversing car does not show red.
    setBrakeLights(this.car, input.down && !input.up && world.speed > 1);
    this.setCarNight(this.car, this.lamps);
    // Off by strength and not by `visible`, which would compile every shader
    // again at dusk. No decay: `distance` alone ends it.
    const nose = { x: Math.sin(world.heading), z: Math.cos(world.heading) };
    this.headlights.intensity = 2.4 * this.lamps;
    this.headlights.position.set(world.x + nose.x * 2 * M, world.y + 1.3 * M, world.z + nose.z * 2 * M);
    this.headlights.target.position.set(world.x + nose.x * 60 * M, world.y, world.z + nose.z * 60 * M);

    // The gate stands at the next checkpoint, so the route is something you
    // drive at rather than something you read off the minimap (#70).
    const gate = world.race.target;
    this.routeLines.update(world);
    this.gate.visible = gate !== null;
    if (gate) {
      this.gate.position.set(gate.x, world.y, gate.z);
      // The last one is a different colour, so the finish is something you can
      // see coming rather than something that has happened (#219). White, and
      // it is the only white gate: the chequered flag without the chequers,
      // which at this geometry budget would be a grey smear at the distance a
      // gate is actually read from.
      for (const post of this.gate.children) {
        ((post as THREE.Mesh).material as THREE.MeshBasicMaterial).color.set(
          world.race.onFinalGate ? '#ffffff' : '#7fe3ff',
        );
      }
    }

    this.spikes(world);
    this.shops(world);
    // The board comes off a smashed billboard; the frame stays standing (#93).
    this.cityscape.collectibles.setSmashed(world.collectibles.smashed);
    this.cityscape.breakables.setBroken(world.broken);

    // The camera is the director's business now (#88), not this loop's.
    this.audio.update(this.ears.read(world, input, dt, !title), dt);

    // The director is not asked at the title, so its opening pass is still to
    // come when the player picks Play.
    const shot = title ? this.titleShot(dt, world) : this.director.update(dt, world);
    this.camera.position.copy(shot.position);
    this.camera.lookAt(shot.target);
    if (Math.abs(this.camera.fov - shot.fov) > 0.01) {
      this.camera.fov = shot.fov;
      this.camera.updateProjectionMatrix();
    }

    // Nothing may stand between a player and the road, and the police live
    // exactly where a chase camera does.
    const eye = this.camera.position;
    const seen = { x: world.x, y: world.y + 1.6 * M, z: world.z };
    for (const pool of [this.trafficCars, this.copCars, this.wreckCars, this.rivalCars]) {
      pool.seeThrough((car) => {
        const k = car.scale.x;
        return solidity(
          { x: car.position.x, y: car.position.y, z: car.position.z, heading: car.rotation.y },
          eye, seen, CAR_WIDTH_WORLD * 0.5 * k, CAR_WIDTH_WORLD * 0.42 * k, CAR_WIDTH_WORLD * 0.95 * k,
        );
      });
    }

    const fog = this.scene.fog as THREE.Fog;
    fog.near = this.fogNear;
    fog.far = this.fogFar;
    this.lighting(world.hour, world.weather.cloud);
    // No dust in the rain.
    this.dust?.update(dt, this.camera.position, this.sun.intensity * (1 - world.weather.wet));
    this.weather.update(dt, world, this.camera.position, fog.color, this.lamps, this.level, this.renderer.domElement.height);
    this.skyDome.position.copy(this.camera.position);
    this.shadows();
    this.cull();
    this.samples.want(this.spec.samples);
    if (!this.warmed) this.warm();
    this.renderer.render(this.scene, this.camera);
    if (!title) this.hud?.draw(world);
    this.stale = false;
  }

  /**
   * Draw one of everything a drive brings on later, once, before the first
   * frame anybody sees: a cruiser, its lights, a car in the way, a gate.
   *
   * A material's shader is compiled the first time it is drawn, which was in
   * the middle of a race start or a pursuit. Drawn for real rather than with
   * `renderer.compile`, because the program depends on the buffer it is drawn
   * into and that is the effects' own.
   */
  private warm(): void {
    this.warmed = true;
    const pools = [this.trafficCars, this.copCars, this.wreckCars];
    const ahead = this.camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(30 * M).add(this.camera.position);
    for (const pool of pools) {
      pool.begin();
      // Two: one solid, and one as it is when it is in the way of the camera.
      for (const thin of [false, true]) {
        const car = pool.place(ahead.x, ahead.y, ahead.z, '#808080', 1, 1, 'saloon');
        car.userData.thin = thin;
        setBrakeLights(car, true);
      }
      pool.setNight(1);
      pool.seeThrough((car) => (car.userData.thin ? 0.6 : 1));
    }
    // And whatever is waiting its turn: the gate, the route, rain, smoke.
    const was: [THREE.Object3D, boolean, boolean][] = [];
    const show = (o: THREE.Object3D) => {
      was.push([o, o.visible, o.frustumCulled]);
      o.visible = true;
      o.frustumCulled = false;
    };
    for (const top of this.scene.children) if (top !== this.cityscape.group) top.traverse(show);
    // The city is far too much to draw at once, so one thing in each material:
    // the parts of it that cannot be seen from here have shaders of their own.
    const materials = new Set<THREE.Material>();
    this.cityscape.group.traverse((o) => {
      const material = (o as THREE.Mesh).material;
      if (!material || Array.isArray(material) || materials.has(material)) return;
      materials.add(material);
      for (let up: THREE.Object3D | null = o; up && up !== this.scene; up = up.parent) show(up);
    });
    this.flagMeshes();
    this.renderer.render(this.scene, this.camera);
    // Backwards, because a parent can be in there twice.
    for (const [o, visible, culled] of was.reverse()) {
      o.visible = visible;
      o.frustumCulled = culled;
    }
    for (const pool of pools) {
      pool.seeThrough(() => 1);
      pool.begin();
      pool.end();
    }
  }

  /** A slow turn round the parked car, with the street going about its day. */
  private titleShot(dt: number, world: CityWorld): { position: THREE.Vector3; target: THREE.Vector3; fov: number } {
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) this.orbit += dt * 0.06;
    const angle = world.heading + 0.7 + this.orbit;
    const x = world.x + Math.sin(angle) * 24 * M;
    const z = world.z + Math.cos(angle) * 24 * M;
    // Aimed to the left of the car, which puts it right of the words.
    const aside = 6 * M;
    return {
      position: new THREE.Vector3(x, Math.max(world.y, this.groundY(x, z)) + 6 * M, z),
      target: new THREE.Vector3(world.x - Math.cos(angle) * aside, world.y + 2 * M, world.z + Math.sin(angle) * aside),
      fov: 50,
    };
  }

  /**
   * Put the sky where the clock says it is (#180).
   *
   * Only when the hour has actually moved. A day takes half an hour of play,
   * so at sixty frames a second the light is the same for hundreds of frames
   * at a time, and setting eight colours from strings every one of them is
   * work for nothing.
   *
   * The city's own lights come up with `lamps`: the street lamps stop being
   * pale boxes on poles and the windows come on, which is most of what makes a
   * city of boxes read as a city after dark.
   */
  private lighting(hour: number, cloud = 0): void {
    if (Math.abs(hour - this.litAt) < 0.01 && Math.abs(cloud - this.cloudAt) < 0.01) return;
    this.litAt = hour;
    this.cloudAt = cloud;
    const light = overcast(daylightAt(hour), cloud);

    this.sun.color.set(light.sun);
    this.sun.intensity = light.sunStrength;
    this.sun.position
      .set(
        Math.sin(light.sunBearing) * Math.sqrt(Math.max(0, 1 - light.sunHeight ** 2)),
        Math.max(0.05, light.sunHeight),
        Math.cos(light.sunBearing) * Math.sqrt(Math.max(0, 1 - light.sunHeight ** 2)),
      )
      .multiplyScalar(1000 * M);
    this.sunDir.copy(this.sun.position).normalize();

    this.fill.color.set(light.fill);
    this.fill.groundColor.set(light.bounce);
    this.fill.intensity = light.fillStrength;

    const haze = new THREE.Color(light.haze);
    (this.scene.background as THREE.Color).copy(haze);
    (this.scene.fog as THREE.Fog).color.copy(haze);
    const dome = this.skyDome.material as THREE.ShaderMaterial;
    dome.uniforms.top.value.set(light.skyTop);
    dome.uniforms.bottom.value.copy(haze);
    dome.uniforms.sunDir.value.copy(this.sun.position).normalize();
    dome.uniforms.sunTint.value.set(light.sun);
    dome.uniforms.glow.value = 1 - 0.85 * cloud;
    dome.uniforms.dayness.value = 1 - light.lamps;
    dome.uniforms.overcast.value = cloud;
    WET.uWetTop.value.set(light.skyTop);
    WET.uWetHaze.value.copy(haze);
    setGradeHour(this.gradePass, light);

    if (this.switches.has('env') && (Math.abs(hour - this.envAt) > 0.25 || Math.abs(cloud - this.envCloud) > 0.2)) this.cutEnvironment();

    this.cityscape.setNight(light.lamps);
    // Kept, because the car pools have to be told every frame rather than only
    // when the hour moves: `CarPool.setNight` reaches the cars *placed this
    // frame*, and which cars those are changes constantly as traffic comes and
    // goes around the player.
    this.lamps = light.lamps;
  }

  /** Bake the sky dome as it is now into a reflection map (#580). */
  private cutEnvironment(): void {
    this.envAt = this.litAt;
    this.envCloud = this.cloudAt;
    this.pmrem ??= new THREE.PMREMGenerator(this.renderer);
    const probe = new THREE.Scene();
    probe.add(new THREE.Mesh(this.skyDome.geometry, this.skyDome.material));
    // What a clear coat shows is structure: a dark ground under the horizon and a broken
    // skyline on it. A bare gradient gives a flank one flat tone; this gives it the dark
    // lower band and the streaks along the shoulder that read as lacquer in a photograph.
    const ground = new THREE.Color(this.fill.groundColor).multiplyScalar(0.55);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(6000 * M, 32), new THREE.MeshBasicMaterial({ color: ground }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -2 * M;
    probe.add(floor);
    const block = new THREE.MeshBasicMaterial({ color: ground.clone().multiplyScalar(0.8) });
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      const h = (14 + ((i * 37) % 23) * 3) * M;
      const b = new THREE.Mesh(new THREE.BoxGeometry(40 * M, h, 40 * M), block);
      b.position.set(Math.cos(a) * 420 * M, h / 2 - 2 * M, Math.sin(a) * 420 * M);
      b.rotation.y = -a;
      probe.add(b);
    }
    const old = this.envMap;
    this.envMap = this.pmrem.fromScene(probe, 0.02, 1 * M, 8000 * M).texture;
    old?.dispose();
    this.shadowFlagTick = 0;
  }

  /**
   * Headlights on one car (#221).
   *
   * The player's car is a `Group` of its own rather than one out of a pool, so
   * it does not get `CarPool.setNight` and would otherwise be the only car in
   * Kestrel Bay driving at night with its lights off.
   */
  private setCarNight(car: THREE.Object3D, amount: number): void {
    const lit = Math.max(0, Math.min(1, amount));
    const beam = car.getObjectByName('beam') as THREE.Mesh | undefined;
    if (beam) {
      (beam.material as THREE.MeshBasicMaterial).opacity = lit * 0.5;
      beam.visible = lit > 0.02;
    }
    setHalos(car, lit);
    for (const part of car.children) {
      if (part.name !== 'headlight') continue;
      ((part as THREE.Mesh).material as THREE.MeshBasicMaterial).color.set(
        lit > 0.02 ? '#fff2cf' : '#6f7481',
      );
    }
  }

  /**
   * Lay the spike strips on the road (#60).
   *
   * A flat plate rather than modelled teeth: what has to read at speed is a
   * dark band across the road you are about to be on, and at this geometry
   * budget anything finer is a smear. Sat a few centimetres above the asphalt
   * so it does not z-fight with the road markings.
   */
  private spikes(world: CityWorld): void {
    const strips = world.police.spikes;
    while (this.spikePlates.length < strips.length) {
      const plate = new THREE.Mesh(
        // Rotating by `atan2(ax, az)` sends local +z along the strip and local
        // +x down the road, so the unit side is the one that gets scaled to
        // the span and the deep side is the strip's own width.
        new THREE.BoxGeometry(SPIKE_REACH * 2, 0.35 * M, 1),
        // Amber, not black. A dark band on dark asphalt at 20 m is invisible,
        // and a hazard you cannot see is not a hazard, it is a punishment.
        new THREE.MeshLambertMaterial({ color: '#e0a33a' }),
      );
      this.spikePlates.push(plate);
      this.scene.add(plate);
    }

    for (let i = 0; i < this.spikePlates.length; i++) {
      const plate = this.spikePlates[i];
      const strip = strips[i];
      plate.visible = strip !== undefined;
      if (!strip) continue;

      const middle = (strip.from + strip.to) / 2;
      plate.position.set(
        strip.x + strip.ax * middle,
        strip.y + 0.12 * M,
        strip.z + strip.az * middle,
      );
      plate.rotation.y = Math.atan2(strip.ax, strip.az);
      plate.scale.set(1, 1, Math.max(1, strip.to - strip.from));
    }
  }

  /**
   * The repair shops, as gantries you drive under (#95).
   *
   * Built once and left standing: unlike the spikes and the roadblocks they
   * are part of the city rather than part of a pursuit. A gantry rather than a
   * building because it has to be something you go *through* at speed - a
   * repair you have to park for is housekeeping.
   */
  private shops(world: CityWorld): void {
    if (this.repairShops.length > 0) return;
    for (const shop of world.city.repairs) {
      const gantry = makeRepairGantry();
      gantry.position.set(shop.at.x, shop.y, shop.at.z);
      gantry.rotation.y = shop.angle;
      this.repairShops.push(gantry);
      this.scene.add(gantry);
    }
  }

  /**
   * The Quick Menu (#90, #420), driven like a D-pad on I J K L: L opens, goes
   * deeper and selects, J backs out and closes, I and K move the cursor.
   *
   * Its own four keys rather than the arrows, because the arrows and WASD are
   * steering, and the point of the menu is that it is used without letting go
   * of the car. It stays open until it is backed out of, as the reference's
   * does, rather than being held.
   */
  private quickWheel(
    world: CityWorld,
    held: (id: ControlId, ...keys: string[]) => boolean,
  ): void {
    // Edges, not levels: a key held for a fifth of a second is one press.
    const edge = (name: string, down: boolean) => {
      const was = this.wasDown.has(name);
      if (down) this.wasDown.add(name);
      else this.wasDown.delete(name);
      return down && !was;
    };

    if (edge('l', held('quick:in', 'l'))) this.wheel.right(world);
    if (edge('j', held('quick:out', 'j'))) this.wheel.left();
    if (edge('i', held('quick:up', 'i'))) this.wheel.move(world, -1);
    if (edge('k', held('quick:down', 'k'))) this.wheel.move(world, 1);

    // By thumb (#89): the menu button opens and closes it, a row is a tap on
    // it, and the path at the top is the way back. The HUD publishes where it
    // drew each of them, because only it knows.
    if (this.touch) {
      if (edge('touch-menu', this.touch.on('wheel'))) {
        if (this.wheel.open) this.wheel.open = false;
        else this.wheel.right(world);
      }
      if (edge('touch-back', this.touch.on('wheel:branch'))) this.wheel.left();
      for (let i = 0; i < 9; i++) {
        if (edge(`touch-row-${i}`, this.touch.on(`wheel:${i}`))) this.wheel.tap(world, i);
      }
    }

    world.lessons.covered = this.wheel.open;
    if (this.hud) this.hud.wheel = this.wheel.open ? this.wheel : null;
  }

  start(): void {
    const loop = () => {
      try {
        this.frame();
      } catch (error) {
        // Not retried: a frame that throws once throws sixty times a second.
        this.audio.hush(true);
        this.onCrash?.(error);
        throw error;
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  dispose(): void {
    this.cityscape.dispose();
    this.dust?.dispose();
    this.haulTrucks.dispose();
    this.renderer.dispose();
  }
}
