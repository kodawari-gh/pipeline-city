// What the parts of the rear I/O cover share (boardhw3d.ts `ioCover`).
import { Group } from 'three';
import type * as threeTypes from 'three';
import type * as geometryTypes from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { tag } from '@/core/render/three/pick';
import { CASE, GEO, WALL_T } from '../../layout/layout';
import { skinOf } from '../../skins';
import type { IoShell } from './shells';

export interface IoCtx {
  io: Group;
  tier: number;
  sk: ReturnType<typeof skinOf>;
  /** The I/O's footprint on the board. */
  ir: geometryTypes.RectLike;
  /** The rear wall's inner face. */
  x0: number;
  /** The width of the footprint inside the wall. */
  inW: number;
  /** The depths the connectors span: from the shield's back (the rear wall's outer face) through the wall to their back on the board. */
  xs: number;
  xb: number;
  steelM: threeTypes.MeshStandardMaterial;
  plastic: threeTypes.MeshStandardMaterial;
  dark: threeTypes.MeshStandardMaterial;
  shellM: Record<IoShell['m'], threeTypes.MeshStandardMaterial>;
  /** The pins bent down into the board, gathered for one mesh. */
  pins: { x: number; y: number; z: number; sx: number; sy: number; sz: number }[];
}

export function ioCtx(): IoCtx {
  const { tier } = GEO,
    sk = skinOf(tier),
    io = tag(new Group(), 'io'),
    ir = GEO.io,
    x0 = ir.x + WALL_T,
    xs = CASE.x + 1,
    xb = CASE.x + 340;
  const steelM = mat(0x95_9a_a3, { metalness: 0.7, roughness: 0.42 }),
    plastic = mat(0x13_15_18, { roughness: 0.55 }),
    dark = mat(0x2a_2d_32, { metalness: 0.5, roughness: 0.5 });
  const shellM = { steel: steelM, plastic, gold: mat(0xd4_af_5f, { metalness: 0.9, roughness: 0.34 }) };
  return { io, tier, sk, ir, x0, inW: ir.w - WALL_T, xs, xb, steelM, plastic, dark, shellM, pins: [] };
}
