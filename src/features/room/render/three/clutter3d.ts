// The room's few things about in 3D, kept tidy: a backpack set down against the desk's drawer unit, the power strip in the cable tray under the
// desk (its leads up through the grommet, its own lead down the column to a socket), two books on the bench by the glass. Plain scenery at real sizes
// (layout x and y, y down from the ceiling side; z out of the back wall), nothing answers a click.
import { Box3, Group, Mesh, Vector3 } from 'three';
import type * as threeTypes from 'three';
import { ParametricGeometry } from 'three/addons/geometries/ParametricGeometry.js';
import { SEG, drum, healNormals, place, rectBox, rounded, softBox, tube } from '@/core/render/three/geometry';
import { cloth, mat } from '@/core/render/three/materials';
import { PAPER } from './palette';
import { weave } from './furniture/textures';
import { BENCH, FLOOR_Y, PIER, TRAY } from './roomplan';

/** Room units per millimetre. */
const MM = 18.7;

/** A point in room units or millimetres. */
type V3 = readonly [number, number, number];

/** A soft bag's form in mm: half its width, its height, how far its front and its back stand off its middle, how far its top flops forward. */
interface BagForm {
  w: number;
  h: number;
  front: number;
  back: number;
  sag: number;
}
const bag = (f: BagForm): BagForm => f;
/** |c|^e, the sign kept: the superellipse's way round. */
const sp = (c: number, e: number): number => Math.sign(c) * Math.abs(c) ** e;
/**
 * A point on a bag at `t` round it (0 at +x, the front at +z) and `p` up it (-π/2 its base, π/2 its top): a boxy superellipsoid (flat base,
 * square shoulders, rounded edges), a little narrower at the top, its front fuller in the middle, with soft creases in the front's cloth.
 */
function bagAt(f: BagForm, [t, p]: readonly [number, number], out: Vector3 = new Vector3()): Vector3 {
  const cp = sp(Math.cos(p), 0.3),
    y = (f.h / 2) * (1 + sp(Math.sin(p), 0.3)),
    k = y / f.h,
    st = sp(Math.sin(t), 0.45);
  const x = f.w * (1 - 0.08 * k) * cp * sp(Math.cos(t), 0.45),
    d = st > 0 ? f.front * (0.72 + 0.28 * Math.sin(Math.PI * k)) : f.back;
  const crease = st > 0 ? 2.2 * Math.sin(x / 26 + 1.3) * Math.sin(y / 41 + 0.6) * st * cp : 0;
  return out.set(x, y, d * cp * st + crease + f.sag * k * k);
}

/** A book: its width, thickness and depth, its cover's and pages' materials, its turn about its middle. */
interface Book {
  size: V3;
  cover: threeTypes.Material;
  pages: threeTypes.Material;
  turn: number;
}

/** A book lying flat, its bottom at the layout height of `at`: a cloth cover and the page block showing on three sides. */
function flatBook([x, y, z]: V3, { size: [w, h, d], cover, pages, turn }: Book): Group {
  const g = new Group();
  g.add(
    softBox({ x: -w / 2, y: -h, w, h: h * 0.16 }, -d / 2, d / 2, cover, 20),
    softBox({ x: -w / 2, y: -h * 0.16, w, h: h * 0.16 }, -d / 2, d / 2, cover, 20),
  );
  g.add(rectBox({ x: -w / 2 + 60, y: -h * 0.86, w: w - 100, h: h * 0.72 }, -d / 2 + 60, d / 2 - 60, pages));
  g.add(softBox({ x: -w / 2, y: -h, w: 180, h }, -d / 2, d / 2, cover, 40));
  g.rotation.y = turn;
  g.position.set(x, -y, z);
  return g;
}

/** A pile of books from the layout height of `at` up, each its own size and colour, set a little askew. */
function pile(
  [x, y, z]: V3,
  books: readonly (readonly [w: number, h: number, d: number, colour: number, turn: number])[],
): Group {
  const g = new Group(),
    pages = mat(PAPER, { roughness: 0.9 });
  let top = y;
  for (const [w, h, d, colour, turn] of books) {
    const cover = mat(colour, { roughness: 0.75 });
    g.add(flatBook([x, top, z], { size: [w * MM, h * MM, d * MM], cover, pages, turn }));
    top -= h * MM;
  }
  return g;
}

/** The backpack's stuffs. */
interface PackStuff {
  canvas: threeTypes.Material;
  black: threeTypes.Material;
}

/** A bag of the form `f`, sewn of the canvas. */
function sewn(f: BagForm, canvas: threeTypes.Material): Mesh {
  const at = (u: number, v: number, out: Vector3) => {
    bagAt(f, [u * Math.PI * 2, -Math.PI / 2 + Math.PI * v], out);
  };
  const shape = healNormals(new ParametricGeometry(at, 48, 32), 49);
  const o = place(new Mesh(shape, canvas));
  o.scale.setScalar(MM);
  return o;
}

/** A tube through points in millimetres, `r` thick. */
function cord(
  pts: readonly V3[],
  { r, m, sides = SEG.cord }: { r: number; m: threeTypes.Material; sides?: number },
): Mesh {
  const scaled = pts.map(([a, b, c]) => [a * MM, b * MM, c * MM] as const);
  return tube(scaled, { r: r * MM, sides }, m);
}

/** A zip along the (t, p) points of a bag, lifted by `dy` and out by `dz`. */
function zip(
  f: BagForm,
  pts: [number, number][],
  { dy, dz, black }: { dy: number; dz: number; black: threeTypes.Material },
): Mesh {
  const line = pts.map((at) => {
    const q = bagAt(f, at);
    return [q.x * 1.015, q.y * 1.006 + dy, q.z * 1.03 + dz] as const;
  });
  return cord(line, { r: 4, m: black, sides: SEG.zip });
}

/** The main zip's half up the side at `t`. */
const side = (t: number, from: number) =>
  Array.from({ length: 12 }, (_, k) => [t, from + ((Math.PI / 2 - 0.02 - from) * k) / 11] as [number, number]);

/** A zip pull: a small dark tab at `q`, lifted by `dy` and out by `dz`. */
function pull(q: Vector3, [dy, dz]: readonly [number, number], black: threeTypes.Material): Mesh {
  return rectBox(
    { x: (q.x - 6) * MM, y: -(q.y + dy) * MM, w: 12 * MM, h: 40 * MM },
    (q.z + dz) * MM,
    (q.z + dz + 6) * MM,
    black,
  );
}

/** The zips: the main one up one side, over the top and down the other, near the front; the pocket's across its top. */
function zips(pack: Group, [body, pocket]: readonly [BagForm, BagForm], black: threeTypes.Material): void {
  const over = [...side(0.55, -0.7), ...side(Math.PI - 0.55, -0.7).toReversed()];
  pack.add(zip(body, over, { dy: 0, dz: 0, black }));
  const across = Array.from({ length: 12 }, (_, k) => [0.4 + ((Math.PI - 0.8) * k) / 11, 0.85] as [number, number]);
  pack.add(zip(pocket, across, { dy: 55, dz: 70, black }));
}

/**
 * The backpack: set down by the drawer unit (its west face at `ped`), its back to it, leant back on it; a front pocket, the zips round the top
 * and across the pocket, a grab loop, the shoulder straps on its back from the top to the bottom corners.
 */
function backpack(ped: number): Group {
  const pack = new Group();
  const { canvas, black }: PackStuff = {
    canvas: cloth(0xff_ff_ff, { map: weave('#343b47', { repeat: [3, 4] }) }),
    black: mat(0x13_15_18, { roughness: 0.6 }),
  };
  const body = bag({ w: 150, h: 430, front: 85, back: 55, sag: 14 }),
    pocket = bag({ w: 110, h: 190, front: 38, back: 5, sag: 0 });
  const front = sewn(pocket, canvas);
  front.position.set(0, 55 * MM, 70 * MM);
  pack.add(sewn(body, canvas), front);
  zips(pack, [body, pocket], black);
  const loop: V3[] = [
    [-50, 418, -10],
    [-30, 462, 0],
    [30, 462, 0],
    [50, 418, -10],
  ];
  pack.add(cord(loop, { r: 9, m: black }));
  // a zip pull on each zip
  pack.add(pull(bagAt(body, [0.55, 0.9]), [0, 4], black), pull(bagAt(pocket, [1.1, 0.8]), [55, 74], black));
  for (const s of [-1, 1]) {
    const strap: V3[] = [
      [s * 40, 410, -62],
      [s * 100, 300, -82],
      [s * 120, 150, -82],
      [s * 130, 40, -62],
    ];
    pack.add(cord(strap, { r: 14, m: black }));
  }
  // tilted back about its own width, turned so its back faces the drawer unit (+x); then set down on the floor and moved against the unit's
  // side: it touches both, it goes into neither
  pack.rotation.set(-0.12, -Math.PI / 2 + 0.1, 0, 'YXZ');
  pack.position.set(ped - 3000, -FLOOR_Y, 8000);
  pack.updateMatrixWorld(true);
  const bb = new Box3().setFromObject(pack, true);
  pack.position.x += ped - 20 - bb.max.x;
  pack.position.y += -FLOOR_Y - bb.min.y;
  pack.name = 'backpack';
  return pack;
}

/** Where the power strip lies in the tray: its west end, its bottom (layout y), its back, front-to-back middle and sizes. */
interface Strip {
  sx: number;
  base: number;
  sz: number;
  mid: number;
  grommet: { x: number; z: number };
  under: number;
  /** The plastics of the strip's body (and the socket's plug) and of the leads. */
  shell: threeTypes.Material;
  lead: threeTypes.Material;
}

/** The power strip in the cable tray: four plugs, their leads up into the grommet's sleeve. */
function strip(g: Group, { sx, base, sz, mid, grommet, under, shell, lead }: Strip): void {
  const sl = 330 * MM,
    sw = 55 * MM,
    sh = 45 * MM;
  g.add(softBox({ x: sx, y: base - sh, w: sl, h: sh }, sz, sz + sw, shell, 200));
  for (let k = 0; k < 4; k++) {
    const px = sx + (40 + k * 75) * MM,
      top = base - sh - 32 * MM,
      cx = px + 22 * MM;
    g.add(softBox({ x: px, y: top, w: 45 * MM, h: 32 * MM }, sz + 6 * MM, sz + 48 * MM, lead, 120));
    const up: V3[] = [
      [cx, -top, mid],
      [cx + (grommet.x - cx) * 0.5, -(top - 160), (mid + grommet.z) / 2],
      [grommet.x + (k - 1.5) * 80, -(under + 200), grommet.z],
    ];
    g.add(tube(up, { r: 60, sides: SEG.cord }, lead));
  }
}

/**
 * The strip's own lead out of the tray's back and down the wall to a socket over the skirting (2D y down here; the lead runs on the tray's
 * floor, up its back wall's inside, over its top under the desk, down between it and the wall). The socket is on the building's column: the
 * glass is behind the rest of the desk.
 */
function socket(g: Group, { sx, base, mid, under, shell, lead }: Strip): void {
  const t = TRAY,
    sh = 45 * MM,
    wx = PIER.x0 + 1000,
    sockY = FLOOR_Y - 3000,
    ry = under + t.drop - 200;
  const path: V3[] = [
    [sx, base - sh / 2, mid],
    [sx - 600, base - 75, mid],
    [wx, base - 75, t.z0 + 260],
    [wx, ry, t.z0 + 260],
    [wx, ry, 200],
    [wx, sockY - 1000, 200],
    [wx, sockY - 400, 380],
  ];
  const down = path.map(([x, y, z]) => [x, -y, z] as const);
  g.add(tube(rounded(down, 250), { r: 70, sides: SEG.cord }, lead));
  // the socket: a flat plate on the wall, its outlet, the plug in it
  g.add(
    softBox({ x: wx - 700, y: sockY - 700, w: 1400, h: 1400 }, 0, 80, mat(0x2a_2d_32, { roughness: 0.3 }), 40),
    drum({ x: wx, y: sockY, z0: 80, z1: 100, r: 380, sides: SEG.disc }, mat(0x13_15_18, { roughness: 0.6 })),
  );
  g.add(softBox({ x: wx - 300, y: sockY - 400, w: 600, h: 800 }, 100, 660, shell, 100));
}

/**
 * The things round the desk (`ped`: the x of the drawer unit's west face; `under`: the desk top's underside, layout y; `grommet`: where the
 * cables go down through the top, over the tray).
 */
export function mess(ped: number, under: number, grommet: { x: number; z: number }): Group {
  const g = new Group();
  g.add(backpack(ped));

  const sw = 55 * MM,
    sz = (TRAY.z0 + TRAY.z1) / 2 - sw / 2;
  const at: Strip = {
    sx: grommet.x - 1200,
    base: under + TRAY.drop + TRAY.h - 60,
    sz,
    mid: sz + sw / 2,
    grommet,
    under,
    shell: mat(0x1d_1e_22, { roughness: 0.45 }),
    lead: mat(0x13_15_18, { roughness: 0.55 }),
  };
  strip(g, at);
  socket(g, at);

  // ---- books: two on the bench by the glass ----
  g.add(
    pile(
      [BENCH.x0 + 1800, BENCH.top, (BENCH.z0 + BENCH.z1) / 2],
      [
        [200, 24, 135, 0x26_30_3d, -0.1],
        [190, 16, 130, PAPER, 0.08],
      ],
    ),
  );

  return g;
}
