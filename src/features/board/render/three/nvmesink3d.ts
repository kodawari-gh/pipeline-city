// The premium stick's heat sink (see the header of nvme3d.ts).
import { BoxGeometry } from 'three';
import type * as threeTypes from 'three';
import { instanced, rectBox } from '@/core/render/three/geometry';
import type * as geometryTypes from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { brushed, decal, grow, outlinePts, shapeOf, slab, tiled } from './casekit3d';
import { MM } from './pcbkit3d';
import { decalMat } from './pcbmask3d';
import { NVME_Z } from './nvmeframe3d';
import type * as nvmeframe3dTypes from './nvmeframe3d';
import { insertTex } from './nvmeinsert3d';

/** The sink in the making: its plate's rectangle, its black metal, the plate's top and the sink's. */
interface Sink {
  hs: geometryTypes.RectLike;
  anod: threeTypes.Material;
  zb1: number;
  zt: number;
}

/** The thermal pad, the base plate with chamfered corners and the skirts down the board's long edges. */
function base(
  g: threeTypes.Group,
  { hs, anod, zb1 }: Sink,
  { Y0, Y1, zc }: nvmeframe3dTypes.Stick & { zc: number },
): void {
  const zb0 = zc + 12;
  const pad = mat(0x95_9a_a3, { roughness: 0.92 });
  g.add(rectBox({ x: hs.x + 12, y: Y0 + 14, w: hs.w - 24, h: Y1 - Y0 - 28 }, zc, zb0, pad));
  const plate = shapeOf(outlinePts(hs, 0, [23, 23, 23, 23]));
  g.add(slab(plate, zb0, zb1, anod, 5));
  for (const y of [hs.y, Y1]) {
    const skirt = shapeOf(outlinePts({ x: hs.x + 23, y, w: hs.w - 46, h: 21 }, 4));
    g.add(slab(skirt, NVME_Z.pcb, zb0 + 2, anod, 2));
  }
}

/** The fins, 0.8 mm on a 1.9 mm pitch, either side of the plateau (from `px`, `pl` long). */
function fins(g: threeTypes.Group, { hs, anod, zb1, zt }: Sink, { px, pl }: { px: number; pl: number }): void {
  const pitch = 44,
    ft = 18,
    fh = zt - zb1,
    items: { x: number; y: number; z: number }[] = [];
  for (const [a, e] of [
    [hs.x + 28, px - 20],
    [px + pl + 20, hs.x + hs.w - 28],
  ] as const) {
    const n = Math.floor((e - a - ft) / pitch) + 1,
      off = (e - a - ft - (n - 1) * pitch) / 2;
    for (let k = 0; k < n; k++) {
      items.push({ x: a + off + ft / 2 + k * pitch, y: -(hs.y + hs.h / 2), z: zb1 + fh / 2 });
    }
  }
  g.add(instanced(new BoxGeometry(ft, hs.h - 28, fh), anod, items)); // (plain boxes: a fin is under 3 mm thick)
}

/** The plateau and its insert, the insert's edges diamond-cut (bright chamfers). */
function plateau(
  g: threeTypes.Group,
  { hs, anod, zb1, zt }: Sink,
  { px, pl, look }: { px: number; pl: number; look: nvmeframe3dTypes.NvmeLook },
): void {
  const P = { x: px, y: hs.y + 14, w: pl, h: hs.h - 28 },
    I = grow(P, -23),
    silver = mat(0xb9_ba_bf, { metalness: 0.9, roughness: 0.26, map: tiled(brushed(), 2, 1) });
  const body = shapeOf(outlinePts(P, 0, [30, 30, 30, 30]));
  g.add(slab(body, zb1 - 2, zt - 20, anod, 4));
  const insert = shapeOf(outlinePts(I, 0, [20, 20, 20, 20]));
  g.add(slab(insert, zt - 20, zt, silver, 7));
  const print = insertTex(look, { w: (I.w - 14) / MM, h: (I.h - 14) / MM });
  const face = decalMat(print, { metal: 0.85, rough: 0.28, cut: true });
  g.add(decal(grow(I, -7), zt + 0.3, face));
}

/**
 * The premium stick's heat sink from the packages' top `zc`: a thermal pad, a black anodised base plate with chamfered corners, skirts down the
 * board's long edges, two banks of transverse fins either side of a raised plateau, the plateau's brushed silver insert engraved with the drive.
 */
export function heatsink(
  g: threeTypes.Group,
  s: nvmeframe3dTypes.Stick & { zc: number },
  look: nvmeframe3dTypes.NvmeLook,
): threeTypes.MeshStandardMaterial {
  const { X0, X1, Y0, Y1, zc } = s;
  const hs = { x: X0 + 6.6 * MM, y: Y0 - 21, w: X1 - 3.8 * MM - (X0 + 6.6 * MM), h: Y1 - Y0 + 42 };
  const anod = mat(0x1d_1e_22, { metalness: 0.55, roughness: 0.42, map: tiled(brushed(), 5, 1) });
  const sink: Sink = { hs, anod, zb1: zc + 12 + 28, zt: NVME_Z.sink };
  base(g, sink, s);
  const pl = 24 * MM,
    px = hs.x + (hs.w - pl) / 2;
  fins(g, sink, { px, pl });
  plateau(g, sink, { px, pl, look });
  return anod;
}
