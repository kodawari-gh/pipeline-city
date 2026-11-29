// What both SATA drives (drive3d.ts) carry at their faces: the pocket and the receptacles at the back, the threaded holes.
import { BoxGeometry, CircleGeometry, Group, Vector2 } from 'three';
import type * as threeTypes from 'three';
import { SEG, instanced } from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { shapeOf, slab, turned } from './casekit3d';
import type * as casekit3dTypes from './casekit3d';
import { box, m, xy } from './driveshapes3d';
import type * as driveshapes3dTypes from './driveshapes3d';
import { gold } from './pcbshape3d';

/** A rounded (x, z) rectangle w by l with a pocket cut into its z = 0 end from x0 to x1, d deep (where the receptacles sit). */
export function pocketed(
  size: { w: number; l: number },
  r: number,
  p: { x0: number; x1: number; d: number },
): Vector2[] {
  const { w, l } = size,
    out: Vector2[] = [];
  const arc = (c: { x: number; z: number }, a0: number, a1: number) => {
    for (let i = 0; i <= 6; i++) {
      const a = a0 + ((a1 - a0) * i) / 6;
      out.push(new Vector2(c.x + Math.cos(a) * r, c.z + Math.sin(a) * r));
    }
  };
  arc({ x: r, z: r }, Math.PI, Math.PI * 1.5);
  out.push(new Vector2(p.x0, 0), new Vector2(p.x0, p.d), new Vector2(p.x1, p.d), new Vector2(p.x1, 0));
  arc({ x: w - r, z: r }, Math.PI * 1.5, Math.PI * 2);
  arc({ x: w - r, z: l - r }, 0, Math.PI / 2);
  arc({ x: r, z: l - r }, Math.PI / 2, Math.PI);
  return out;
}

/** Threaded holes in a face (looking along `f`): a dark bore in a lighter chamfer. */
export function bores(spots: readonly casekit3dTypes.Spot[], f: casekit3dTypes.Facing, r: number): Group {
  const g = new Group();
  if (spots.length === 0) {
    return g;
  }
  const disc = (radius: number, lift: number) =>
    turned(new CircleGeometry(radius, SEG.roundCap).translate(0, 0, lift), f);
  const chamfer = mat(0x4e_53_60, { metalness: 0.6, roughness: 0.5 });
  g.add(instanced(disc(r * 1.3, 0.4), chamfer, spots));
  const bore = mat(0x05_06_08, { roughness: 0.9 });
  g.add(instanced(disc(r, 0.8), bore, spots));
  return g;
}

/** The receptacle's parts: the black body, the dark of its mouth, the gold contacts. */
export interface SocketMats {
  body: threeTypes.Material;
  dark: threeTypes.Material;
  gold: threeTypes.Material;
}
export const socketMats = (): SocketMats => ({
  body: mat(0x13_15_18, { roughness: 0.5 }),
  dark: mat(0x05_06_08, { roughness: 0.9 }),
  gold: gold(),
});

/** A receptacle's width: 7 (data) or 15 (power) contacts at 1.27 mm, and its walls. */
export const socketW = (pins: 7 | 15): number => m(pins * 1.27 + (pins === 7 ? 1.5 : 3.55));

/** The L-shaped mouth's corners in mm from its west end (negative: from its east end) and its foot. */
const MOUTH: readonly (readonly [number, number])[] = [
  [0.9, 0.9],
  [-0.9, 0.9],
  [-0.9, 3.4],
  [2.6, 3.4],
  [2.6, 4.2],
  [0.9, 4.2],
];

/**
 * A SATA receptacle, its mouth at z = 0.3 mm looking -z: a black shroud 5 mm tall round its L-shaped mouth (the key's foot at its west end),
 * the blade inside with its contacts on its underside. `x0` its west end, `y0` its foot. Returns the mouth's centre.
 */
export function receptacle(
  g: Group,
  s: SocketMats,
  { pins, x0, y0 }: { pins: 7 | 15; x0: number; y0: number },
): driveshapes3dTypes.DriveModel['data'] {
  const w = socketW(pins),
    h = m(5),
    z0 = m(0.3),
    d = m(6.4);
  const mouth = MOUTH.map(([u, v]) => new Vector2(u < 0 ? x0 + w + m(u) : x0 + m(u), y0 + m(v)));
  const outline = xy({ x0, y0, x1: x0 + w, y1: y0 + h }, m(0.4));
  const shroud = shapeOf(outline, [mouth]);
  g.add(slab(shroud, z0, d, s.body, m(0.12)));
  g.add(
    box(
      {
        x0: x0 + m(0.9),
        x1: x0 + w - m(0.9),
        y0: y0 + m(0.9),
        y1: y0 + m(4.2),
        z0: d - m(1.2),
        z1: d - m(0.4),
      },
      s.dark,
    ),
  );
  g.add(
    box(
      {
        x0: x0 + m(1.3),
        x1: x0 + w - m(1.3),
        y0: y0 + m(2),
        y1: y0 + m(2.7),
        z0: z0 + m(0.8),
        z1: d - m(1.2),
      },
      s.body,
    ),
  );
  contacts(g, s.gold, { pins, mid: x0 + w / 2, y: y0 + m(1.94), z0: z0 + m(0.8), len: d - m(2.4) });
  return [x0 + w / 2, y0 + h / 2, 0];
}

/** The blade's contacts: `pins` strips of `len` along z from z0, their row centred on `mid`. */
function contacts(
  g: Group,
  metal: threeTypes.Material,
  { pins, mid, y, z0, len }: { pins: number; mid: number; y: number; z0: number; len: number },
): void {
  const pitch = m(1.27),
    first = mid - ((pins - 1) * pitch) / 2;
  const spots = Array.from({ length: pins }, (_, i) => ({ x: first + i * pitch, y, z: z0 + len / 2 }));
  const [wide, thick] = [m(0.55), m(0.12)];
  g.add(instanced(new BoxGeometry(wide, thick, len), metal, spots));
}
