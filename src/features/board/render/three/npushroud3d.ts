// The shroud of an AI card's blower (npucooler3d.ts puts it together; see npu3d.ts): the face plate with the intake, the raised plateau with the
// name, the intake's bezel, the screws, the walls and the scroll, and the name and the violet line along the top edge.
import { Mesh, PlaneGeometry } from 'three';
import type * as threeTypes from 'three';
import { rectBox } from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { BRANDS } from '@/core/render/brands';
import { badgeTex, brushed, outlinePts, screws, shapeOf, slab } from './casekit3d';
import type * as casekit3dTypes from './casekit3d';
import { V, circle, uvSpan } from './gpukit3d';
import { PLATE, RISE, SCROLL, WALL } from './npu3d';
import type * as npu3dTypes from './npu3d';
import { MM } from './pcbkit3d';
import { decalMat } from './pcbmask3d';

/** The shroud's far corners' chamfer. */
const CHAMFER = 6 * MM;

/** A shroud to build: its plan, its depths (the plateau's face `zB`, the plate's `zF..zI`, the walls' top `zTop`) and its material. */
export interface NpuShroud {
  P: npu3dTypes.NpuPlan;
  zB: number;
  zF: number;
  zI: number;
  zTop: number;
  m: threeTypes.MeshStandardMaterial;
}

/** The shroud's depths under the PCB's underside `Zp`, for a cooler `ct` deep. */
export const shroudDepths = (Zp: number, ct: number): Pick<NpuShroud, 'zB' | 'zF' | 'zI' | 'zTop'> => {
  const zB = Zp - ct,
    zF = zB + RISE;
  return { zB, zF, zI: zF + PLATE, zTop: Zp - 0.4 * MM };
};

/** The plateau: a raised brushed band from the bracket to the intake, its east end chamfered toward it, the name engraved on it. */
function plateau(g: threeTypes.Group, s: NpuShroud, m: threeTypes.Material): void {
  const { xa, ya, yb, fx, rIn } = s.P,
    { zB, zF } = s;
  const pl = { x: xa + 3 * MM, y: ya + 12 * MM, w: fx - rIn - 8 * MM - xa - 3 * MM, h: yb - ya - 24 * MM };
  const shape = shapeOf(outlinePts(pl, 0, [2 * MM, 11 * MM, 11 * MM, 2 * MM]));
  g.add(uvSpan(slab(shape, zB, zF + 10, m, 6), 900));
  const nameH = Math.min(9 * MM, pl.h * 0.3),
    nameW = nameH * (1024 / 140);
  const nm = badgeTex('npu-face', 1024, 140, 'synapta', '#d3d8e0', null, null, { h: 0.86 });
  if (nm && nameW < pl.w - 20 * MM) {
    const d = new Mesh(
      new PlaneGeometry(nameW, nameH).rotateX(Math.PI),
      decalMat(nm, { rough: 0.35, metal: 0.5, cut: true }),
    );
    d.position.set(pl.x + pl.w / 2 - 4 * MM, -(pl.y + pl.h / 2), zB - 0.3);
    g.add(d);
  }
}

/** The intake's bezel, a brushed ring standing as high as the plateau. */
function bezel(g: threeTypes.Group, s: NpuShroud, m: threeTypes.Material): void {
  const { fx, cy, rIn } = s.P;
  const outer = circle({ x: fx, y: cy, r: rIn + 3.2 * MM }),
    inner = circle({ x: fx, y: cy, r: rIn });
  const ring = shapeOf(outer, [inner]);
  g.add(uvSpan(slab(ring, s.zB + 0.2 * MM, s.zF + 10, m, 6), 600));
}

/** The shroud's screws: through the plate either side of the plateau. */
function faceScrews(g: threeTypes.Group, s: NpuShroud): void {
  const { xa, ya, yb, fx, r } = s.P;
  const spots: casekit3dTypes.Spot[] = [];
  for (const x of [xa + 5 * MM, (xa + fx) / 2, fx + r * 0.25]) {
    for (const y of [ya + 6 * MM, yb - 6 * MM]) {
      spots.push({ x, y: -y, z: s.zF });
    }
  }
  g.add(screws(spots, 'z-', 1.6 * MM, mat(0x2a_2d_32, { metalness: 0.7, roughness: 0.4 })));
}

/** The face plate, its far corners chamfered, the intake through it, with the plateau, the bezel and the screws on it. */
export function shroudFace(g: threeTypes.Group, s: NpuShroud, finish: { plateau: number; bezel: number }): void {
  const { xa, xb, ya, yb, cy, fx, rIn } = s.P;
  const plateauM = mat(finish.plateau, { metalness: 0.6, roughness: 0.36, map: brushed() }),
    bezelM = mat(finish.bezel, { metalness: 0.85, roughness: 0.3, map: brushed() });
  const face = { x: xa, y: ya, w: xb - xa, h: yb - ya },
    outline = outlinePts(face, 0, [0, CHAMFER, CHAMFER, 0]);
  const shape = shapeOf(outline, [circle({ x: fx, y: cy, r: rIn })]);
  g.add(slab(shape, s.zF, s.zI, s.m, 6));
  plateau(g, s, plateauM);
  bezel(g, s, bezelM);
  faceScrews(g, s);
}

/**
 * The walls (the slot's side, the top edge and the far end, chamfered as the plate; open at the bracket for the air out) and the scroll round the
 * impeller, from its tongue by the outlet round to the top edge, wider as it goes.
 */
export function shroudWalls(g: threeTypes.Group, s: NpuShroud): void {
  const { xa, xb, ya, yb, cy, fx } = s.P,
    c = CHAMFER,
    k = c + 0.414 * WALL,
    T = WALL;
  const U: [number, number][] = [
    [xa, ya],
    [xb - c, ya],
    [xb, ya + c],
    [xb, yb - c],
    [xb - c, yb],
    [xa, yb],
    [xa, yb - T],
    [xb - k, yb - T],
    [xb - T, yb - k],
    [xb - T, ya + k],
    [xb - k, ya + T],
    [xa, ya + T],
  ];
  const walls = shapeOf(U.map(([x, y]) => V(x, y)));
  g.add(slab(walls, s.zI - 2, s.zTop, s.m, 3));
  const outer: threeTypes.Vector2[] = [],
    inner: threeTypes.Vector2[] = [];
  for (let i = 0; i <= 64; i++) {
    const a = s.P.a0 + ((s.P.a1 - s.P.a0) * i) / 64,
      R = s.P.Rs(a);
    outer.push(V(fx + Math.cos(a) * (R + SCROLL), cy + Math.sin(a) * (R + SCROLL)));
    inner.push(V(fx + Math.cos(a) * R, cy + Math.sin(a) * R));
  }
  const scroll = shapeOf([...outer, ...inner.toReversed()]);
  g.add(slab(scroll, s.zI - 2, s.zTop, s.m, 2));
}

/** The top edge (it faces the glass, standing): the violet line either side of the name. */
export function shroudEdge(g: threeTypes.Group, s: NpuShroud): void {
  const { xa, xb, yb } = s.P,
    { zI, zTop } = s;
  const violet = mat(0xa6_8b_ff, { roughness: 0.38, metalness: 0.3 }),
    zl = (zI + zTop) / 2,
    eh = (zTop - zI) * 0.55,
    ew = eh * (1024 / 112),
    ex = (xa + xb) / 2;
  for (const [b0, b1] of [
    [xa + 8 * MM, ex - ew / 2 - 4 * MM],
    [ex + ew / 2 + 4 * MM, xb - CHAMFER - 4 * MM],
  ] as const) {
    if (b1 - b0 > 200) {
      g.add(rectBox({ x: b0, y: yb, w: b1 - b0, h: 5 }, zl - 0.5 * MM, zl + 0.5 * MM, violet));
    }
  }
  const edge = badgeTex('npu-edge', 1024, 112, 'synapta', '#c8ced8', BRANDS.synapta.colors.accent, null, { h: 0.86 });
  if (edge) {
    const d = new Mesh(
      new PlaneGeometry(ew, eh).rotateX(Math.PI / 2),
      decalMat(edge, { rough: 0.4, metal: 0.6, cut: true }),
    );
    d.position.set(ex, -(yb + 0.6), zl);
    g.add(d);
  }
}
