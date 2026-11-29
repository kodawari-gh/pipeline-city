// The shroud of a graphics card's cooler (gpucooler3d.ts puts it together): its face plate and rim walls, the bezels round the fans, the metal
// lips and gussets and their screws.
import type * as threeTypes from 'three';
import { rectBox } from '@/core/render/three/geometry';
import type * as geometryTypes from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { gpuFanCount } from '@/features/gpu/render/gpulayout';
import { brushed, outlinePts, screws, shapeOf, slab } from './casekit3d';
import type * as casekit3dTypes from './casekit3d';
import type * as gpu3dTypes from './gpu3d';
import { SOCKET, V, circle, lookOf, socketsAt, uvSpan } from './gpukit3d';
import type * as gpukit3dTypes from './gpukit3d';
import { COOLER_FROM } from './niccopper';
import { MM } from './pcbkit3d';

/**
 * What a cooler is built from: the card, its depths (`Zp` the PCB's underside, `Z` its face, `backT` the backplate's thickness over it, `ct` the
 * cooler's own), and `flow`: the card's end runs past the PCB and its fins up to the backplate's window.
 */
export interface CoolerSpec {
  visual: string;
  f: gpu3dTypes.CardFrame;
  Zp: number;
  Z: number;
  backT: number;
  ct: number;
  flow: boolean;
}

type Cut = [number, number, number, number];

/** The face plate's thickness. */
const PLATE = 58;

/** A cooler's layout: its box (`face`, at depth `zB`), its fans' centres and radii, where its power sockets start, its walls and materials. */
export interface Cooler extends CoolerSpec {
  L: gpukit3dTypes.GpuLook;
  zB: number;
  face: geometryTypes.RectLike;
  cut: Cut;
  fans: number[];
  seg: number;
  r: number;
  cy: number;
  plugs: number[];
  plugX0: number;
  wallLo: number;
  wallHi: number;
  frameM: threeTypes.MeshStandardMaterial;
  bezelM: threeTypes.MeshStandardMaterial;
}

/** The cooler's layout under a card. */
export function coolerLayout(spec: CoolerSpec): Cooler {
  const { visual, f, Zp, ct } = spec,
    L = lookOf(visual),
    zB = Zp - ct + 1.6 * MM;
  // (the shroud starts east of the jacks of a NIC in the slot south of it, which stand toward it: `COOLER_FROM`)
  const xa = f.x0 + COOLER_FROM,
    ya = f.y0 + 110,
    face = { x: xa, y: ya, w: f.xe - xa, h: f.end - 8 - ya };
  const frameM = mat(L.shroud, { metalness: 0.35, roughness: 0.5 });
  const bezelM = L.bezelMetal
    ? mat(L.bezel, { metalness: 0.85, roughness: 0.3, map: brushed() })
    : mat(L.bezel, { roughness: 0.48 });
  const n = gpuFanCount(visual),
    seg = face.w / n,
    BEZ = 3.2 * MM;
  const plugs = socketsAt(visual, f),
    plugX0 = plugs.length > 0 ? Math.min(...plugs) - SOCKET.w / 2 - 4 * MM : Infinity;
  const r = Math.min((seg / 2 - 40 - BEZ) / 1.035, (face.h / 2 - 40 - BEZ) / 1.035, 47.5 * MM);
  return {
    ...spec,
    L,
    zB,
    face,
    cut: [2 * MM, 5 * MM, 12 * MM, 2 * MM],
    fans: Array.from({ length: n }, (_, k) => xa + seg * (k + 0.5)),
    seg,
    r,
    cy: ya + face.h / 2,
    plugs,
    plugX0,
    wallLo: zB + ct * 0.3,
    wallHi: zB + ct * 0.62,
    frameM,
    bezelM,
  };
}

/** The face plate, chamfered at its corners (a long cut at the far top corner), a hole per fan. */
function facePlate(g: threeTypes.Group, c: Cooler): void {
  const holes = c.fans.map((x) => circle({ x, y: c.cy, r: c.r * 1.035 }));
  const shape = shapeOf(outlinePts(c.face, 0, c.cut), holes);
  g.add(slab(shape, c.zB, c.zB + PLATE, c.frameM, 10));
}

/** The rim walls round the plate, low on the bottom edge, higher on the top edge where the light bar runs; the ends close the cooler. */
function rimWalls(g: threeTypes.Group, c: Cooler): void {
  const { face, cut, zB, wallLo, wallHi, frameM, plugX0 } = c,
    { x: xa, y: ya } = face,
    xb = xa + face.w,
    yb = ya + face.h,
    t = 2.5 * MM;
  const trim = (k: number): number => Math.max(1, k - 0.41 * t),
    [c0, c1, c2, c3] = cut;
  const inner = outlinePts({ x: xa + t, y: ya + t, w: face.w - 2 * t, h: face.h - 2 * t }, 0, [
    trim(c0),
    trim(c1),
    trim(c2),
    trim(c3),
  ]);
  const rim = shapeOf(outlinePts(face, 0, cut), [inner]);
  g.add(slab(rim, zB + PLATE - 2, wallLo, frameM, 4));
  const topRect = { x: xa + cut[3], y: yb - t, w: Math.min(xb - cut[2], plugX0) - xa - cut[3], h: t };
  const top = shapeOf(outlinePts(topRect, 0));
  g.add(slab(top, wallLo - 2, wallHi, frameM, 4));
  // (the bracket end stops short of the outputs on the PCB; the far end runs up to the backplate past the PCB)
  g.add(rectBox({ x: xa, y: ya + t, w: t, h: face.h - 2 * t }, wallLo - 2, c.Zp - 6.5 * MM, frameM));
  g.add(
    rectBox(
      { x: xb - t, y: ya + cut[1], w: t, h: face.h - cut[1] - cut[2] },
      wallLo - 2,
      xb > c.f.x1 + 30 ? c.Z + 2 : c.Zp - 30,
      frameM,
    ),
  );
}

/** A raised ring round each fan, and (the better cards) metal lips along the long edges. */
function bezelsAndLips(g: threeTypes.Group, c: Cooler): void {
  const { face, cut, zB, bezelM, cy } = c,
    rd = c.r * 1.035,
    rb = rd + 3.2 * MM;
  for (const x of c.fans) {
    const ring = shapeOf(circle({ x, y: cy, r: rb }), [circle({ x, y: cy, r: rd })]);
    g.add(uvSpan(slab(ring, zB - 1.6 * MM, zB + 10, bezelM, 8), 600));
  }
  if (!c.L.lips) {
    return;
  }
  for (const [y, h] of [
    [face.y + MM, 2 * MM],
    [face.y + face.h - 3 * MM, 2 * MM],
  ] as const) {
    const rect = { x: face.x + cut[0] + 3 * MM, y, w: face.w - cut[0] - cut[2] - 6 * MM, h };
    const lip = shapeOf(outlinePts(rect, h / 2));
    g.add(uvSpan(slab(lip, zB - 1.1 * MM, zB + 10, bezelM, 6), 600));
  }
}

/** A gusset in each gap between two bezels and an edge. Returns where its screws go. */
function gussets(g: threeTypes.Group, c: Cooler): casekit3dTypes.Spot[] {
  const { face, zB } = c,
    ya = face.y,
    yb = ya + face.h,
    spots: casekit3dTypes.Spot[] = [];
  for (let k = 1; k < c.fans.length; k++) {
    const gx = face.x + c.seg * k;
    for (const s of [1, -1]) {
      const edge = s > 0 ? yb - 4 * MM : ya + 4 * MM,
        tip = edge - s * 12 * MM;
      const shape = shapeOf([V(gx - 7 * MM, edge), V(gx + 7 * MM, edge), V(gx, tip)]);
      g.add(slab(shape, zB - 1.1 * MM, zB + 10, c.L.lips ? c.bezelM : c.frameM, 4));
      spots.push({ x: gx, y: -(edge - s * 4.5 * MM), z: zB - 0.7 * MM });
    }
  }
  return spots;
}

/** The shroud into `g`: the plate, the walls, the bezels and lips, the gussets and all the screws. */
export function shroud(g: threeTypes.Group, c: Cooler): void {
  const screwM = mat(0x2a_2d_32, { metalness: 0.7, roughness: 0.4 });
  facePlate(g, c);
  rimWalls(g, c);
  bezelsAndLips(g, c);
  const spots = gussets(g, c),
    { face, zB } = c,
    xa = face.x,
    xb = xa + face.w,
    ya = face.y,
    yb = ya + face.h;
  for (const [x, y] of [
    [xa + 4 * MM, ya + 4 * MM],
    [xa + 4 * MM, yb - 4 * MM],
    [xb - 6 * MM, ya + 6 * MM],
    [xb - 10 * MM, yb - 10 * MM],
  ] as const) {
    spots.push({ x, y: -y, z: zB });
  }
  g.add(screws(spots, 'z-', 1.8 * MM, screwM));
}
