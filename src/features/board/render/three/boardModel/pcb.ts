// The PCB of the board model (boardmodel3d.ts): the solder mask over the laminate, its corners rounded as the drawing's, and the drawing on its face.
import { must } from '@/core/render/must';
import { SEG } from '@/core/render/three/geometry';
import { lerpHex, mat } from '@/core/render/three/materials';
import { tag } from '@/core/render/three/pick';
import { BOARD_Z } from '@/features/room/render/three/roomplan';
import { BD } from '../../layout/layout';
import { hexNum } from '../../skins';
import { LV_BOARD } from '../artset3d';
import { outlinePts, shapeOf, slab } from '../casekit3d';
import type { BoardCtx } from './ctx';

export function addPcb({ g, art, sk, draw, far }: BoardCtx): void {
  const outline = outlinePts(BD, 120, undefined, SEG.cornerSoft);
  const shape = shapeOf(outline),
    laminate = lerpHex(hexNum(sk.mask[0]), 0x00_00_00, 0.35),
    mask = slab(shape, BOARD_Z - 60, BOARD_Z, mat(laminate, { roughness: 0.6 }), 4);
  g.add(tag(mask, 'board'));
  g.add(slab(shapeOf(outline), BOARD_Z - 64, BOARD_Z - 58, mat(0x13_15_18, { roughness: 0.7 })));
  const near = must(LV_BOARD[1], 'board level');
  const face = art.surface(g, (f, px) => (px < near ? far : draw).bake(f, px), BD, BOARD_Z, LV_BOARD);
  tag(face.root, 'board');
}
