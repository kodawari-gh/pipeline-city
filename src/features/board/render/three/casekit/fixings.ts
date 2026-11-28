// The case kit's fixings (casekit3d.ts), at their real size: 23 units per mm, so a case screw's head is 6 mm across, r 65.
import { BoxGeometry, BufferGeometry, CircleGeometry, Group, LatheGeometry, Shape, Vector2 } from 'three';
import type * as threeTypes from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { instanced, lowSides, SEG, withLow } from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { extruded } from './slabs';

/** Which way a fixing's head looks, along a world axis. */
export type Facing = 'x+' | 'x-' | 'y+' | 'y-' | 'z+' | 'z-';
/** A fixing's place on the surface its head stands on (world: y up). */
export interface Spot {
  x: number;
  y: number;
  z: number;
}

/** The turn that makes a part modelled round +z look along each way. */
const TURNS: Record<Facing, (g: threeTypes.BufferGeometry) => void> = {
  'z+': () => {
    /* modelled this way */
  },
  'z-': (g) => {
    g.rotateX(Math.PI);
  },
  'x+': (g) => {
    g.rotateY(Math.PI / 2);
  },
  'x-': (g) => {
    g.rotateY(-Math.PI / 2);
  },
  'y+': (g) => {
    g.rotateX(-Math.PI / 2);
  },
  'y-': (g) => {
    g.rotateX(Math.PI / 2);
  },
};

/** Turn a part modelled round +z to look along `f`. Its lower detail level (`userData.low`) turns with it. */
export function turned<T extends threeTypes.BufferGeometry>(g: T, f: Facing): T {
  const low: unknown = g.userData['low'];
  if (low instanceof BufferGeometry) {
    turned(low, f);
  }
  TURNS[f](g);
  return g;
}

type Profile = readonly (readonly [number, number])[];

const turnOnLathe = (p: Profile, n: number): threeTypes.BufferGeometry =>
  new LatheGeometry(
    p.map(([r, h]) => new Vector2(r, h)),
    n,
  ).rotateX(Math.PI / 2);

/**
 * A solid turned round +z from its profile, [radius, height] from the foot up. Its lower detail level (LOD-05): `lowSides` sides, and of the
 * profile only its two ends, the first and the last point at its widest, and the first at its top. So the level has the same outer size; a
 * head's recess closes to a dimple.
 */
function lathe(pts: Profile, sides: number = SEG.disc): threeTypes.BufferGeometry {
  const rs = pts.map((p) => p[0]),
    hs = pts.map((p) => p[1]),
    widest = Math.max(...rs),
    top = Math.max(...hs);
  const keep = new Set([0, rs.indexOf(widest), rs.lastIndexOf(widest), hs.indexOf(top), pts.length - 1]);
  return withLow(turnOnLathe(pts, sides), () =>
    turnOnLathe(
      pts.filter((_, i) => keep.has(i)),
      lowSides(sides),
    ),
  );
}
const driveM = () => mat(0x05_06_08, { roughness: 0.8 });

/** Pan-head screws: a low head with a cross recess in its flat crown. */
// oxlint-disable-next-line eslint/max-params -- the kit's call shape: its tests and many part files give these positionally
export function screws(spots: readonly Spot[], f: Facing, r: number, m: threeTypes.Material): Group {
  const g = new Group(),
    h = r * 0.38,
    arm = r,
    w = r * 0.2,
    t = Math.max(1, r * 0.03);
  if (spots.length === 0) {
    return g;
  }
  const arms = [new BoxGeometry(arm, w, t), new BoxGeometry(w, arm, t)];
  const cross = mergeGeometries(arms).translate(0, 0, h);
  const head = lathe([
    [r, 0],
    [r, r * 0.14],
    [r * 0.86, r * 0.28],
    [r * 0.6, h],
    [0, h],
  ]);
  g.add(instanced(turned(head, f), m, spots), instanced(turned(cross, f), driveM(), spots));
  return g;
}

/** Blind rivets: a shallow dome with the mandrel's hole in its centre. */
// oxlint-disable-next-line eslint/max-params -- the kit's call shape: its tests and many part files give these positionally
export function rivets(spots: readonly Spot[], f: Facing, r: number, m: threeTypes.Material): Group {
  const g = new Group();
  if (spots.length === 0) {
    return g;
  }
  const floor = r * 0.2;
  const dome = lathe(
    [
      [r, 0],
      [r, r * 0.1],
      [r * 0.82, r * 0.26],
      [r * 0.5, r * 0.38],
      [r * 0.26, r * 0.4],
      [r * 0.23, floor],
      [0, floor],
    ],
    SEG.rivetDome,
  );
  g.add(instanced(turned(dome, f), m, spots));
  const hole = new CircleGeometry(r * 0.24, SEG.rivetHole).translate(0, 0, floor + 0.5);
  g.add(instanced(turned(hole, f), driveM(), spots));
  return g;
}

const TEETH = 24;

/** A thumbscrew's knurled outline round the circle `r`. */
function knurl(r: number): Shape {
  const s = new Shape();
  for (let i = 0; i < TEETH * 2; i++) {
    const a = (i / (TEETH * 2)) * Math.PI * 2,
      q = i % 2 === 1 ? r * 0.94 : r;
    if (i === 0) {
      s.moveTo(Math.cos(a) * q, Math.sin(a) * q);
    } else {
      s.lineTo(Math.cos(a) * q, Math.sin(a) * q);
    }
  }
  s.closePath();
  return s;
}

/** A thumbscrew's knurled head from the washer's top to `len`. Its lower level is `extruded`'s: the teeth go, an octagon of the same width stays. */
function thumbHead(r: number, len: number, washer: number): threeTypes.BufferGeometry {
  const b = Math.min(r * 0.06, len * 0.1);
  return extruded(
    knurl(r),
    {
      depth: len - washer - 2 * b,
      bevelEnabled: true,
      bevelSize: b,
      bevelThickness: b,
      bevelOffset: -b,
      bevelSegments: SEG.bevelFlat,
    },
    (x) => x.translate(0, 0, washer + b),
  );
}

/** Thumbscrews: a knurled head `len` tall over a washer, with a slot across its crown. */
// oxlint-disable-next-line eslint/max-params -- the kit's call shape: its tests give these positionally
export function thumbscrews(spots: readonly Spot[], f: Facing, r: number, len: number, m: threeTypes.Material): Group {
  const g = new Group();
  if (spots.length === 0) {
    return g;
  }
  const washer = r * 0.16;
  const head = turned(thumbHead(r, len, washer), f);
  const disc = lathe([
    [r * 1.1, 0],
    [r * 1.1, washer * 0.8],
    [r * 0.9, washer],
    [0, washer],
  ]);
  g.add(instanced(head, m, spots), instanced(turned(disc, f), m, spots));
  const slot = new BoxGeometry(r * 1.3, r * 0.2, Math.max(1, r * 0.03)).translate(0, 0, len + 0.5);
  g.add(instanced(turned(slot, f), driveM(), spots));
  return g;
}

/** Soft rubber pads: a flat-topped button (the bumpers a side panel closes on). */
// oxlint-disable-next-line eslint/max-params -- the kit's call shape: its tests and many part files give these positionally
export function pads(spots: readonly Spot[], f: Facing, r: number, m: threeTypes.Material): Group {
  const g = new Group();
  if (spots.length === 0) {
    return g;
  }
  const button = lathe(
    [
      [r, 0],
      [r, r * 0.26],
      [r * 0.82, r * 0.4],
      [0, r * 0.4],
    ],
    SEG.padTop,
  );
  g.add(instanced(turned(button, f), m, spots));
  return g;
}
