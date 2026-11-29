// The segment counts of the shared builders and their lower detail levels (LOD-05). `geometry.ts` re-exports what a builder needs.
import { CylinderGeometry, Vector3 } from 'three';
import type * as threeTypes from 'three';

/**
 * The segment table (docs/3D_STYLE.md "Asset standard" §4, ASR10): the one place a builder takes its segment count from. A builder never
 * writes its own count. Round parts: one side per 4–8 px of circumference on screen (6 px is the design value).
 */
export const SEG = {
  /** Default sides of `post`, `drum`, `tube` and `rod`. */
  post: 16,
  drum: 24,
  tube: 7,
  rod: 10,
  /** Edge bevels: case and card edges (`softBox`), the monitor (one value for the room overview). */
  bevel: 2,
  monitorBevel: 6,
  /** A solder joint: sides round it, rings up it (about 36 triangles). */
  joint: 6,
  jointRings: 3,
  /** A solder joint's lower level (LOD-05): one band up the fillet, so a cone on the same sides and the same outer size. */
  jointRingsLow: 1,
  /** Lathe props (the teacup, the bedside lantern): sides round the axis, and the most profile points. The cup's sides are 24 (ASR7). */
  lathe: 28,
  latheProfile: 12,
  cupLathe: 24,
  /** The floor lantern's profile points (two a rib, 16 ribs, and the top; about 1,800 triangles at `lathe` sides; ASR11). */
  floorLanternProfile: 33,
  /** A round flange next to a case wall; a plug's round. */
  flangeWall: 6,
  plug: 4,
  /** RAM outline curves (`curveSegments`). */
  ramCurve: 10,
  /** Extrude outlines (`curveSegments`): a straight edge, a flat case, PCB or board outline, an outline with holes, a rounded bezel. */
  curveFlat: 1,
  caseCurve: 6,
  holeCurve: 8,
  curveRound: 12,
  /** Small round parts (sides): an LED, a grommet or hole; a cap or standoff; a mid-size disc; a large bracket or base. */
  smallDisc: 8,
  part: 12,
  disc: 20,
  bigDisc: 32,
  /** Thin tubes and turned or cut parts: a cable or wire, a pipe, a hex nut, a knob. */
  cord: 6,
  pipe: 14,
  hexNut: 6,
  knob: 18,
  /** Flat edge bevels (one side): a case lid, a card bracket, a steel plate. */
  bevelFlat: 1,
  /** Thin round parts (sides): a low disc (a cap, a heat-sink plate); a thin tube (a lamp's cord); a bag's zip; a frame bar or cable tube; a mid-size round part. */
  lowDisc: 6,
  thinTube: 4,
  zip: 5,
  frameBar: 8,
  midRound: 10,
  /** Round parts of a board or a room (sides): a chip's cap or a coil; a round cap or a tyre; a lamp or chair arm; a can or sleeve; a rim or a heat-sink head; a wide disc (a cooler rim). */
  chipRound: 14,
  roundCap: 18,
  arm: 12,
  canister: 28,
  ring: 40,
  wideDisc: 48,
  /** Car bodies (`curveSegments`, `bevelSegments`): the arcs of a rounded car side, and its bevel. */
  carCurve: 4,
  carBevel: 3,
  /** Screw and rivet parts (sides): a rivet's dome; a rivet's mandrel hole; a cap screw's hex socket; a rubber pad's flat top. */
  rivetDome: 16,
  rivetHole: 10,
  capSocket: 6,
  padTop: 14,
  /** Large rounds seen close (sides): a speaker, a power button or a display floor; a fan-guard wire ring or the Build floor. */
  fineDisc: 64,
  fineRing: 72,
  /** A fan-guard ring's lower level (LOD-05): its sides along the ring, and round its wire. */
  fineRingLow: 24,
  ringTubeLow: 4,
  /** A braided sleeve's sides round (the full level), its lower level's sides, and its fewest steps along (LOD-05). */
  sleeve: 14,
  sleeveLow: 6,
  sleeveStepsLow: 8,
  /** A pin coil's lower level (LOD-05): its steps along the coil (four a turn, so the peaks fall on steps and `lowOf` keeps it), and its sides round the wire. */
  coilStepsLow: 16,
  coilSidesLow: 4,
  /** A ball's or a dome's rings (pole to pole): a small ball; a mid ball; a lamp bulb; a bare bulb; the sky dome. */
  rings: 8,
  ringsMid: 10,
  ringsBulb: 12,
  ringsFine: 14,
  skyRings: 24,
  /** Plant stems (sides): a trunk, a branch, a stalk, a thin stem. */
  trunk: 9,
  branch: 7,
  stalk: 5,
  stem: 4,
  /** Heat pipes (ASR6): sides and steps along the pipe, at High and at the cheap tiers. */
  heatPipe: 12,
  heatPipeLow: 8,
  heatPipeSteps: 96,
  heatPipeStepsLow: 40,
  /** A heat pipe's lower detail level (LOD-05): its steps along the pipe, and its sides round it. */
  heatPipeLevelSteps: 24,
  heatPipeLevelSides: 6,
  /** A rounded corner of a point path or an outline (steps a corner): the default, a soft one, a coarse one. */
  corner: 5,
  cornerSoft: 8,
  cornerCoarse: 2,
  cornerMid: 6,
  cornerTight: 4,
  /** A furniture board's edge bevel (steps), softer than `bevel`. */
  softBevel: 4,
  /** A rolled rim's sides (the cloth bake's hem tube); a spire's band of sides (its flats face the walls). */
  rimSides: 8,
  spireSides: 8,
  /** Tree limbs (sides, and steps along the limb): a sparse bole; a bole; a far bole or limb; a near leader; a near bole; a near branch; a far branch; a near twig. */
  limbSparse: 3,
  limbSparseSteps: 1,
  limbBole: 6,
  limbBoleSteps: 2,
  limbFar: 8,
  limbFarSteps: 8,
  limbLeader: 10,
  limbLeaderSteps: 16,
  limbNear: 10,
  limbNearSteps: 8,
  limbNearBranch: 6,
  limbNearBranchSteps: 8,
  limbBranch: 4,
  limbBranchSteps: 4,
  limbTwig: 4,
  limbTwigSteps: 3,
  /** Icosahedron detail levels (subdivisions, not sides): a tree's crown ball, coarse to fine near the window; a leaf node; a bark chip. */
  ballDetail: 0,
  ballDetailMid: 1,
  ballDetailFine: 2,
  nodeDetail: 1,
  chipDetail: 0,
  /** A car's wheel arch (steps over its half turn); a leaf blade's steps along it and across it: the fig's, the aloe's lance. */
  wheelArch: 8,
  figLong: 14,
  lanceLong: 8,
  lanceWide: 4,
} as const;

/** Fan sides by diameter, mm -> sides (ASR4). Points between two entries are linear. */
const FAN_SIDE_TABLE: readonly [readonly [number, number], ...(readonly [number, number])[]] = [
  [40, 16],
  [80, 24],
  [92, 24],
  [120, 32],
  [140, 40],
  [200, 48],
];

/**
 * The sides of a round fan part (flange, housing, hub, rings) from the fan's diameter in mm: 16 at 40 mm, 24 at 80 to 92 mm, 32 at 120 mm,
 * 40 at 140 mm and 48 from 200 mm. Always even, never under 16 or over 48, and never fewer for a wider fan.
 */
export const fanSides = (mm: number): number => {
  const [first, ...wider] = FAN_SIDE_TABLE;
  let [x0, y0] = first;
  if (mm <= x0) {
    return y0;
  }
  for (const [x1, y1] of wider) {
    if (mm <= x1) {
      return 2 * Math.round((y0 + ((y1 - y0) * (mm - x0)) / (x1 - x0)) / 2);
    }
    [x0, y0] = [x1, y1];
  }
  return y0;
};

/**
 * The sides of a round shape's lower detail level (LOD-05): half, a multiple of 4 (so it is as wide as the full shape on both axes), 8 at
 * least. The level is the geometry's `userData.low` (`lowOf`, palettemesh.ts): a stand-in seen from far draws it (the machine at the room's
 * overview, where a part is a few pixels across). It is in the geometry's own space, so a caller that moves the vertices afterwards loses
 * it (`lowOf` checks the bounds). A shape with no fewer sides to give has no lower level.
 */
export const lowSides = (sides: number): number => Math.max(8, 4 * Math.round(sides / 8));
/** Sets `g`'s lower detail level (`userData.low`) to `low()`, when `has`. Returns `g`. */
export const withLow = <T extends threeTypes.BufferGeometry>(
  g: T,
  low: () => threeTypes.BufferGeometry,
  has = true,
): T => {
  if (has) {
    g.userData['low'] = low();
  }
  return g;
};
/** A cylinder with its lower level: `post`, `drum` and `rod` make theirs with this. */
export const lowCylinder = ([rTop, r]: readonly [number, number], h: number, sides: number): CylinderGeometry =>
  withLow(
    new CylinderGeometry(rTop, r, h, sides),
    () => new CylinderGeometry(rTop, r, h, lowSides(sides)),
    lowSides(sides) < sides,
  );

/**
 * The most a lower detail level's outline may stand off the full shape's (LOD-05), in world units: half a millimetre. The overview's
 * stand-in draws the level at 0.05 px a unit at most (`LOD_OVERVIEW`), so this is 0.6 px there; `lodreach.test.ts` holds every level of
 * the maxed machine within 1 px.
 */
export const LOW_TOL = 12;

/** The 26 directions of a cube's faces, edges and corners: `outlineOff` measures the reach along them. */
const REACH = [-1, 0, 1]
  .flatMap((x) => [-1, 0, 1].flatMap((y) => [-1, 0, 1].map((z) => new Vector3(x, y, z))))
  .filter((d) => d.lengthSq() > 0)
  .map((d) => d.normalize());

/** The reach of a geometry along each of `REACH`: its farthest vertex that way. */
function reachOf(g: threeTypes.BufferGeometry): number[] {
  const p = g.getAttribute('position'),
    v = new Vector3(),
    reach = REACH.map((way) => ({ way, far: -Infinity }));
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    for (const r of reach) {
      r.far = Math.max(r.far, v.dot(r.way));
    }
  }
  return reach.map((r) => r.far);
}

/** How far `low`'s outline stands off `g`'s: the most their reach differs along the 26 directions of `REACH`. */
function outlineOff(g: threeTypes.BufferGeometry, low: threeTypes.BufferGeometry): number {
  const b = reachOf(low);
  return Math.max(...reachOf(g).map((r, k) => Math.abs(r - (b[k] ?? r))));
}

/** Sets `g`'s lower level to the first of `tries` (cheapest first) whose outline stays within `LOW_TOL` of `g`'s; when none does, no level. Returns `g`. */
export function fitLow<T extends threeTypes.BufferGeometry>(
  g: T,
  tries: readonly (() => threeTypes.BufferGeometry)[],
): T {
  for (const t of tries) {
    const low = t();
    if (outlineOff(g, low) <= LOW_TOL) {
      g.userData['low'] = low;
      break;
    }
    low.dispose();
  }
  return g;
}
