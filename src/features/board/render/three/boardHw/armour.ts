// The Enthusiast's armour on the rear I/O cover (boardhw3d.ts `ioCover`): a brushed silver plate with chamfered corners and a lit line.
import type * as threeTypes from 'three';
import { rectBox } from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { seeThrough } from '@/core/render/three/pick';
import { hexNum } from '../../skins';
import { brushed, outlinePts, shapeOf, slab, tiled } from '../casekit3d';
import { glowMat } from '../fans3d';
import type { IoCtx } from './coverCtx';

/** `body`: the cover's footprint, `H`: its top. Gives the lit line's material (it glows with the fans). */
export function armourTop({ io, ir, x0, sk }: IoCtx, body: { w: number }, H: number): threeTypes.MeshStandardMaterial {
  const plate = { x: x0 + 24, y: ir.y + ir.h * 0.3, w: body.w - 48, h: ir.h * 0.7 - 60 };
  const shape = shapeOf(outlinePts(plate, 0, [60, 60, 60, 60])),
    tone = hexNum(sk.insert ?? '#7d838d'),
    map = tiled(brushed(), 1, 6);
  io.add(slab(shape, H - 4, H + 26, mat(tone, { metalness: 0.6, roughness: 0.38, map }), 6));
  const line = glowMat(hexNum(sk.accent), 0x2a_25_50);
  io.add(seeThrough(rectBox({ x: x0 + body.w - 22, y: ir.y + 80, w: 12, h: ir.h - 160 }, H - 70, H + 2, line)));
  return line;
}
