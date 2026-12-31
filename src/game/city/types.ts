/**
 * Kestrel Bay's data model.
 *
 * The city is data before it is anything else: `World` needs it for collision
 * and routing, the renderer needs it for geometry, and the playtests need to
 * build one without a canvas. Nothing in here knows about three.js.
 */
import type { Terrain } from './terrain';

/** A point on the ground plane: a map position, with no height in it. */
export interface Vec2 {
  x: number;
  z: number;
}

/** An axis-aligned rectangle on the ground plane. */
export interface Rect {
  minX: number;
  minZ: number;
  maxX: number;
  maxZ: number;
}

/** Which axis a road runs along: 'x' varies in x at a fixed z, and vice versa. */
export type Axis = 'x' | 'z';

/**
 * What a piece of the city is like to drive through.
 *
 * `park` joins the four with the authored plan (ADR-0009 rule 5): parkland
 * that is *chosen* - the hill park is on the highest ground on the map, a third
 * of it too steep for any street - which is a different thing from #185's
 * parks, the land the street grid failed to claim. Both should exist.
 */
export type DistrictKind = 'downtown' | 'midtown' | 'waterfront' | 'industrial' | 'park';

/**
 * Arterials cross the whole city and carry the traffic; streets fill a
 * district. A boulevard is the one that bends: laid over the finished grid as
 * a curve and spliced into it, because a pure grid has no line that sweeps.
 * The interstate runs above (or below) all of them, and ramps are the only
 * thing joining the two levels - which is what makes an overpass a route
 * choice rather than scenery.
 */
export type RoadClass = 'arterial' | 'street' | 'boulevard' | 'interstate' | 'ramp';

/**
 * What a road is paved with, independent of `RoadClass` (#294): a road's
 * class sets its lane count and speed, and its surface is a separate axis - a
 * `street` can be asphalt or dirt, the same way a two-lane road can be a
 * street or a boulevard. Defaults to `asphalt` everywhere until something
 * asks for dirt. Gravel is the third: pale crushed stone, what a quarry's own
 * roads are laid with, and a little better to drive than packed earth.
 *
 * `rail` is a railway (#489): a double track on a ballast bed, drivable the
 * way the reference game's railway is - off the freeway past a roadblock and
 * along the tracks - and driven like gravel, because ballast is gravel. It is
 * a surface rather than a road kind so a line is drawn, synced and routed
 * like any other road, and only the drawing and who may use it change.
 */
export type RoadSurface = 'asphalt' | 'dirt' | 'gravel' | 'rail';

/**
 * What makes a district read as a place. Block size and how much it varies do
 * most of the work: a tight regular grid downtown, long shallow blocks facing
 * the water, and sprawling lots out in the industrial edge.
 */
export interface DistrictCharacter {
  /** Target block size across (x) and along (z), in world units, before jitter. */
  blockX: number;
  blockZ: number;
  /** How much block sizes vary, as a fraction of the target. 0 = a perfect grid. */
  jitter: number;
  /** Chance a local street is left out, merging the blocks either side of it. */
  skip: number;
  /** Lanes on a local street here. */
  lanes: number;
  /** The speed this district's streets are built for, in world units per second. */
  speed: number;
  /**
   * Chance a quarter of this district comes out winding rather than gridded.
   * A grid is right for a downtown and wrong for everywhere else, and the
   * variation belongs between quarters, like density.
   */
  winding: number;
}

/**
 * A junction. Roads meet here, and this is what routing walks.
 *
 * `y` is why ADR-0004 exists. Two roads at the same map position and different
 * heights are two different places, so node identity includes height: the
 * interstate crossing a street overhead shares no node with it, and you cannot
 * turn from one onto the other. That is the thing a projected ribbon or a
 * ground plane cannot represent at all.
 */
/**
 * Which network a node belongs to, which is *not* the same question as how high
 * it is (#250).
 *
 * `y === 0` has been standing in for "on the street network" in a dozen places -
 * where a park may go, where a lamp goes, where the police may spawn, which
 * junctions an ambush or a race may use. That works only while the ground is
 * flat. Relief (ADR-0007) puts streets at 40 m on a hill and leaves the
 * interstate deck at 12 m, and every one of those tests then reads a hillside
 * street as an overpass.
 *
 * Today the level is derived from the height and the two agree exactly, so this
 * changes nothing. The point of the field is the day they stop agreeing.
 */
export type NodeLevel = 'surface' | 'elevated' | 'tunnel';

export interface CityNode {
  id: number;
  pos: Vec2;
  /** Height above the surface. 0 on the street, positive elevated, negative in a tunnel. */
  y: number;
  /** Which network this belongs to. Ask this, not `y`, when you mean "a street". */
  level: NodeLevel;
  /** Ids of the roads meeting at this node. */
  roads: number[];
}

/**
 * One stretch of road between two junctions: a straight piece, but not
 * necessarily an axis-aligned one. A bend is a chain of these.
 *
 * There used to be an `axis` here, and every geometric test in the codebase
 * leant on it. ADR-0005 rule 4 made it a lie, so it is gone: direction comes
 * from the two endpoints, and "is this point on this road" is a distance to a
 * segment rather than a rectangle test.
 */
export interface CityRoad {
  id: number;
  /** Endpoint node ids. */
  a: number;
  b: number;
  class: RoadClass;
  district: DistrictKind;
  lanes: number;
  /** Kerb to kerb, in world units. */
  width: number;
  /** The speed this road is built for, in world units per second. */
  speed: number;
  /** What it is paved with (#294). Independent of `class`. */
  surface: RoadSurface;
  /** Length across the map. A ramp's slope makes its real length a shade longer. */
  length: number;
  /** True where the road crosses water. Bridges are the chokepoints (ADR-0005). */
  bridge: boolean;
  /**
   * True on the roads that run *along* the water rather than across it (#241).
   * Marked rather than inferred: an embankment is a boulevard in the waterfront
   * district and so is many an ordinary street there, and the two are told
   * apart when the scraps of street left between the road and the bank are
   * trimmed away.
   */
  embankment?: boolean;
  /**
   * True on a pier's deck (#410, `piers.ts`): out over the water and back, not
   * across it. It is `bridge` too, because everything that asks about a deck -
   * drawing it, railing it, keeping clutter and roadblocks off it - means a
   * pier as well; what it is not is a crossing.
   */
  pier?: boolean;
  /**
   * True on the roads inside a yard (#451): Sablet Wharf's, inside its apron.
   * A working port is closed to the public, the way the quarry's gravel is, so
   * civilian traffic keeps off - measured, with it on the quay loop the lap
   * took twice as long as without, because traffic is kept round the player
   * and on the wharf every road near the player is the loop.
   */
  yard?: boolean;
  /** Its surface was drawn on it (#454), and does not spread to the roads that reach it. */
  ownSurface?: boolean;
}

/**
 * Water as a polygon for #84 to build from.
 *
 * With a lobed landmass (ADR-0008) there is no longer "a bay" to draw: there is
 * everywhere the land is not. So the sea is one polygon reaching past the map,
 * and each body of land is a **hole** in it.
 */
export interface WaterBody {
  kind: 'bay' | 'river' | 'pond';
  /**
   * The height the surface sits at, for water that is not at sea level: a pond
   * on a quarry floor (#329). Absent means the sea's own level.
   */
  level?: number;
  outline: Vec2[];
  /** Land inside the polygon. Closed loops, each one a body of land. */
  holes?: Vec2[][];
}

/**
 * What a building is, from the city's point of view. Kinds exist so the
 * renderer can choose a mesh per kind (#84): today every kind is a scaled box,
 * later some become modelled and the rest stay boxes, and nothing about the
 * generator changes.
 */
export type BuildingKind = 'tower' | 'block' | 'shed' | 'mansion';

/**
 * One building, as a description rather than as geometry. The generator emits
 * these and never constructs a mesh: that seam is what lets the art be
 * upgraded without a rewrite, and it is also what lets #86 collide with the
 * city without a renderer in the room.
 */
export interface Building {
  /** Ground footprint, axis-aligned like the block it stands in. */
  footprint: Rect;
  height: number;
  kind: BuildingKind;
  district: DistrictKind;
  /** Seeded 0..1, so the provider can vary colour and detail deterministically. */
  variant: number;
  /** Weathered and unlit rather than the district's own palette (#295). */
  derelict?: boolean;
}

/** How tall the buildings on a block are, and how the land is divided into lots. */
export interface BuildingCharacter {
  /** Target lot size along each axis, before jitter. */
  lot: number;
  /** How far a building stands back from its lot edge. */
  setback: number;
  minHeight: number;
  maxHeight: number;
  /** Chance a lot is left open: a yard, a car park, a scrap of park. */
  empty: number;
  /** Chance a lot gets something much taller than its neighbours. */
  landmark: number;
  kind: BuildingKind;
}

/** Street furniture: the same idea as the old roadside props, on real streets. */
export type FurnitureKind = 'lamp' | 'sign' | 'barrier' | 'fence' | 'weed';

/** One piece of street furniture, described rather than built. */
export interface StreetProp {
  at: Vec2;
  /** Height of the road it stands on: a lamp on the interstate is up there too. */
  y: number;
  /** Facing, in radians about y: along the road it stands beside. */
  angle: number;
  /**
   * Which way the road is, across the prop's facing: -1 or 1.
   *
   * A lamp reaches over the carriageway rather than standing straight up, and
   * nothing on the drawing side can work out which way that is - a prop knows
   * where it is but not what it is beside. The generator does know, because it
   * put the lamp a kerb's width off a centreline it was holding at the time,
   * so it says. Zero for props with no side to them.
   */
  reach: -1 | 0 | 1;
  kind: FurnitureKind;
  variant: number;
}

/**
 * Something to find in the city (#93).
 *
 * A billboard is smashed by driving into it. A speed camera clocks whatever
 * passes it and keeps your best. Both are city *data* for the same reason
 * buildings are: the sim has to be able to collide with one without a renderer
 * in the room, and the playtests have to be able to build a city headlessly.
 */
export type CollectibleKind = 'billboard' | 'camera';

export interface Collectible {
  /** What a save file records, so written down in `foundplaces.ts` and never reused (#469). */
  id: number;
  kind: CollectibleKind;
  at: Vec2;
  /** Height of the road it stands beside. */
  y: number;
  /** Facing, in radians about y. A billboard faces the traffic; a camera watches it. */
  angle: number;
  /** Which road it belongs to, so a camera knows what road it is clocking. */
  road: number;
  /**
   * Placed by hand in the prop editor (#295) rather than by `collectiblesFor`,
   * whose spacing and kerb rules are about its own picks: four boards stacked
   * behind a jump's landing are a judgement, not a placement mistake.
   */
  placed?: boolean;
}

/**
 * A car parked in the city, waiting to be found (#67).
 *
 * City data like everything else here: the sim has to be able to say "you have
 * driven into the Ardent" without a renderer in the room, and a seed has to
 * put the same car in the same lot every time.
 */
export interface StreetFind {
  /** Which car is parked here, by `CarProfile.id`. */
  car: string;
  at: Vec2;
  y: number;
  /** Which way it is parked. */
  angle: number;
}

/**
 * A circuit through the city (#70).
 *
 * A closed loop of real streets, generated from the road graph. `points` is
 * the line to drive; `checkpoints` are the gates you have to pass through in
 * order, which is what stops a lap being a straight line between two corners.
 */
/**
 * What kind of event a route hosts (#70, #72).
 *
 * A circuit is three laps against a field, won on position. A speed run is one
 * lap alone, won on the average speed you held over it.
 */
/**
 * A circuit is laps of a loop against a field; a speed run is one lap of a
 * loop on average speed; a sprint (#397) is one run from a start to a finish
 * somewhere else, against a field, and its points do not close back on
 * themselves.
 */
export type RouteKind = 'circuit' | 'speedrun' | 'sprint';

export interface CityRoute {
  id: number;
  name: string;
  kind: RouteKind;
  points: Vec2[];
  /**
   * The road's height at each point, where the route was laid through the graph:
   * what the field reads the hill off (#454), since it is positions along the
   * line rather than cars on the road.
   */
  heights?: number[];
  checkpoints: Vec2[];
  /** Where the lap starts and finishes. */
  start: Vec2;
  /** One lap, in world units. */
  length: number;
  laps: number;
  /**
   * How hard its ordinary race is, 0..1 on the ladder's scale (#419), when it
   * has been chosen. A rival race brings the rival's own instead.
   */
  difficulty?: number;
  /**
   * Laid by hand through a place (#311) rather than found by `routesFor`'s
   * search, whose rules - a set of six, a length band, spread apart - are
   * about its own picks.
   */
  placed?: boolean;
}

/**
 * A place the police will jump you (#92).
 *
 * Not a route and not a lot: an ambush needs nothing but a spot to be
 * stationary in and a heat level to be surrounded at, so that is all it is.
 */
export interface AmbushSpot {
  at: Vec2;
  /** The heat it springs at, 1 to 6. Picking a spot is picking a difficulty. */
  level: number;
}

/**
 * A pillar under the freeway deck (#487): solid, from the ground up to the
 * deck. Its height is the deck's above the surface there.
 */
export interface Pillar {
  at: Vec2;
  height: number;
}

/**
 * A drive-through repair shop (#95).
 *
 * A position on a road and nothing else. It has to be something you go
 * *through* rather than something you stop at: a repair you have to park for
 * is housekeeping, and a repair you take at a hundred and eighty during a
 * pursuit is a decision.
 */
export interface RepairShop {
  at: Vec2;
  /** Facing, along the road it sits beside. */
  angle: number;
  y: number;
}

/**
 * Something that breaks when you drive through it (#57).
 *
 * A gate across a yard entrance or a stack of pallets on an industrial kerb.
 * City data like everything else here: the sim has to be able to bring one
 * down without a renderer in the room.
 */
export type BreakableKind = 'gate' | 'stack' | 'cafe-tables' | 'picnic-shelter';

export interface Breakable {
  id: number;
  kind: BreakableKind;
  at: Vec2;
  y: number;
  /** Facing: a gate stands across this, a stack sits along it. */
  angle: number;
  /** Half its width, so the sim knows what "through it" means. */
  half: number;
  /**
   * Placed by hand in the prop editor (#295) rather than picked by
   * `breakablesFor`. The generator's rules for where one goes - spaced out, by
   * a road, off parkland - are for its own picks; a stack of drums in a
   * scrapyard is a judgement, and the editor checks those instead.
   */
  placed?: boolean;
}

/** A city block: the land between the roads, for #84 to put buildings on. */
export interface CityBlock {
  bounds: Rect;
  district: DistrictKind;
  /** Nothing is built here: a park, a yard, a lot. Some of a city has to be gaps. */
  open: boolean;
  /**
   * Green space the street grid never claimed (#185), rather than a lot inside
   * it. Both are `open`; the difference is that a lot is somewhere content
   * goes - a street find is a car parked in a yard, and a riverside park is
   * not a yard.
   */
  park?: boolean;
}

/** The area bounded by four arterials. One district, one street pattern. */
export interface Superblock {
  bounds: Rect;
  district: DistrictKind;
  /** True where the local streets bend instead of running straight across. */
  winding: boolean;
  /**
   * How built up this one is, around 1. Variation belongs *between* places
   * rather than within them: a district where every block is equally thinned
   * reads as noise, where a thin district next to a dense one reads as two
   * places.
   */
  density: number;
}

/**
 * A prop placed by hand in the Marrow Field Props editor (#295), as the editor
 * saves it: metres, and a heading in the generator's own convention - the
 * prop's length runs along (sin angle, cos angle) and its span across that.
 * `w` overrides the kind's span, which only a gate uses, to reach across the
 * road it was snapped to.
 */
export interface AuthoredProp {
  kind: AuthoredPropKind;
  x: number;
  z: number;
  angle: number;
  w?: number;
  variant?: string;
  note?: string;
}

/**
 * Everything the prop editor can place. Gates, stacks, café tables and picnic
 * shelters become `Breakable`s and billboards `Collectible`s, which already
 * exist; a jump becomes a `Jump` (#307); a lawn is ground, a pocket of grass
 * left in downtown's paving (`city/downtownground.ts`), and so are Tidewater
 * Park's paths, plaza and beach (`city/tidewaterground.ts`); the rest are set
 * pieces.
 */
export type AuthoredPropKind = BreakableKind | SetPieceKind | GroundPropKind | 'jump' | 'billboard';

/** The props that are ground rather than things: drawn on it, never stood on it. */
export type GroundPropKind = 'lawn' | 'path' | 'plaza' | 'beach';

/** The set pieces: things that stand somewhere and are driven round, not through. */
export type SetPieceKind =
  | 'plane-belly'
  | 'plane-nose'
  | 'fuselage'
  | 'fuselage-hung'
  | 'helicopter'
  | 'silo'
  | 'water-tower'
  | 'crane'
  | 'mast'
  | 'bunker'
  | 'blast-wall'
  | 'shed'
  | 'cone'
  | 'tree'
  | 'stockpile'
  | 'conveyor'
  | 'haul-truck'
  | 'excavator'
  | 'cabin'
  | 'crusher'
  | 'rubble'
  | 'outcrop'
  | 'container-block'
  | 'sts-crane'
  | 'warehouse'
  | 'straddle-carrier'
  | 'reach-stacker'
  | 'rampart'
  | 'bastion'
  | 'fort-gate'
  | 'signal-tower'
  | 'cannon'
  | 'keep'
  | 'palas'
  | 'chapel'
  | 'wall-tower'
  | 'ruin-house'
  | 'masonry'
  | 'well'
  | 'picnic-table'
  | 'bench'
  | 'telescope'
  | 'bandstand'
  | 'toilet-block'
  | 'cafe'
  | 'house'
  | 'apartment'
  | 'shop'
  | 'flat'
  | 'villa'
  | 'manor'
  | 'chimney'
  | 'tank'
  | 'gantry'
  | 'rails'
  | 'wagon'
  | 'hedge'
  | 'street-tree'
  // Downtown (#268): its ordinary buildings, then its landmarks, drawn from
  // Vancouver's downtown as originals rather than copies.
  | 'townhouse'
  | 'loft'
  | 'midrise'
  | 'tower'
  | 'lookout-tower'
  | 'twist-tower'
  | 'chateau-hotel'
  | 'stadium'
  | 'library'
  | 'gallery'
  | 'cathedral'
  | 'city-hall'
  | 'cruise-terminal'
  | 'geodesic-dome'
  | 'flatiron'
  // Downtown's once-over (2026-10-02): its streets' furniture, its squares'
  // centrepieces, and the clutter of a working city centre.
  | 'bus-shelter'
  | 'bollard'
  | 'planter'
  | 'bin'
  | 'fountain'
  | 'statue'
  | 'kiosk'
  | 'dumpster'
  | 'food-truck'
  // Tidewater Park's once-over (2026-10-02): a playground, a boathouse with
  // its jetty and boats on the big pond, pitches, the seafront's huts and
  // lifeguard tower, a lighthouse on the point, and the promenade's railing.
  | 'playground'
  | 'boathouse'
  | 'jetty'
  | 'rowing-boat'
  | 'football-pitch'
  | 'tennis-court'
  | 'beach-hut'
  | 'lifeguard-tower'
  | 'lighthouse'
  | 'railing'
  // Highmoor Park's once-over (2026-10-03): waymarkers and a field gate with a
  // stile where the paths leave the car park, dry-stone walls along the
  // meadow, logs, log piles and boulders in the woods, a ranger's hut and a
  // timber lookout, a campsite's tents, fire ring and camper vans, and a
  // radio mast fenced in on the summit.
  | 'waymarker'
  | 'field-gate'
  | 'stone-wall'
  | 'log'
  | 'log-pile'
  | 'boulder'
  | 'ranger-hut'
  | 'timber-lookout'
  | 'tent'
  | 'campfire'
  | 'camper-van'
  | 'radio-mast'
  // Industrial's once-over (2026-10-03): the plant that joins a works up, and
  // the landmarks that make its skyline.
  | 'pipe-rack'
  | 'cooling-tower'
  | 'fence-line'
  | 'flare-stack'
  | 'gas-holder';

/**
 * A set piece in the world (#295): a crashed plane, a silo, a tree. Placed by
 * hand rather than generated, and turned to any angle, which is why it is not
 * a `Building` - a building's footprint is an axis-aligned `Rect` (#268).
 */
export interface SetPiece {
  kind: SetPieceKind;
  at: Vec2;
  /** The ground under it. */
  y: number;
  /** Heading, as `AuthoredProp.angle`. */
  angle: number;
  /** What the editor saved for it, where a kind has more than one look: a stockpile's rock. */
  variant?: string;
}

/** The kinds of jump (#307): built, dug, or a slab of apron that has lifted. */
export type JumpKind = 'ramp' | 'mound' | 'slab';

/**
 * Something to launch off (#307). Ground with a shape, not a road: the car
 * rides its surface up to the lip and leaves it there. Its size and profile
 * come from its kind (`city/jumps.ts`).
 */
export interface Jump {
  kind: JumpKind;
  at: Vec2;
  /** The ground under its centre. */
  y: number;
  /** Heading, as `AuthoredProp.angle`: the lip is at the +heading end. */
  angle: number;
}

/**
 * Paved ground that is not a road (#410): the land inside `outline`, and
 * `margin` past it, is paved rather than grass, and drives like it
 * (`city/aprons.ts`). Concrete at Sablet Wharf; cobbles in Kestrel Head's
 * castle (#454). A `yard` is closed to civilian traffic, roads and all - the
 * wharf is a working port; a castle courtyard is a place anyone drives into.
 */
export interface Apron {
  outline: Vec2[];
  margin: number;
  /**
   * `flags` is downtown's paving, concrete laid in smaller slabs; `grass`
   * takes paving back off, for a lawn left in it (`city/downtownground.ts`).
   * `sand` is a beach (`city/tidewaterground.ts`): drawn like paving, driven
   * like grass.
   */
  look: 'concrete' | 'cobbles' | 'gravel' | 'flags' | 'grass' | 'sand';
  yard: boolean;
}

/** A generated city. A pure function of `seed`, and the same one every time. */
export interface City {
  seed: number;
  bounds: Rect;
  /** The bay and the river, as outlines. Everything else is land. */
  water: WaterBody[];
  /** The height of the ground, as data both the sim and the renderer read (ADR-0007). */
  terrain: Terrain;
  nodes: CityNode[];
  roads: CityRoad[];
  blocks: CityBlock[];
  superblocks: Superblock[];
  buildings: Building[];
  furniture: StreetProp[];
  collectibles: Collectible[];
  finds: StreetFind[];
  routes: CityRoute[];
  ambushes: AmbushSpot[];
  repairs: RepairShop[];
  /** What holds the freeway deck up (#487), pairs under its edges. */
  pillars: Pillar[];
  breakables: Breakable[];
  /** Hand-placed set dressing (#295). */
  setPieces: SetPiece[];
  /** Paved ground that is not a road: Sablet Wharf's yard, Kestrel Head's courtyards. */
  aprons: Apron[];
  /**
   * Ashford Point's drives and forecourts (#293): paved ground like an apron,
   * but drawn as a thin mesh over the ground rather than in the ground's
   * shader, which tests every fragment against every apron - a hundred drives
   * there made the ground too slow to render.
   */
  drives: Apron[];
  /**
   * Downtown's pavements and squares (#268), drawn the way the drives are and
   * paved the way an apron is, but their own list: the estates' gardens and
   * lamps read the drives as somebody's drive, which a pavement is not.
   */
  pavements: Apron[];
  /** Things to launch off (#307). */
  jumps: Jump[];
  /** Where a railway crosses a street on the level (#514): see `levelcrossings.ts`. */
  crossings: LevelCrossing[];
}

/**
 * A railway crossing a street on the level (#514). Drawing only: the sim
 * drives it as the street it is, and this says how the renderer should cut
 * the ballast round the street and where the warning posts stand.
 */
export interface LevelCrossing {
  /** The node the line and the street share. */
  node: number;
  at: Vec2;
  /** Height of that node: 0 on the street. */
  y: number;
  /** The `rail` roads meeting at it. */
  rails: number[];
  /** The street's roads meeting at it. */
  streets: number[];
  /** Which way the street runs through it, as a unit vector. */
  through: Vec2;
  /** The street's width: the band the ballast stops either side of. */
  width: number;
  /** Warning posts, one each side of the street on each side of the line, facing the traffic coming at it. */
  posts: { at: Vec2; angle: number }[];
}
