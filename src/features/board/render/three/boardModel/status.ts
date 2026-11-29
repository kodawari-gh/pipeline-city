// The status lights of the board model (boardmodel3d.ts): power good beside the CPU's controller, and the top board's debug code and RGB strip.
import { SEG, drum } from '@/core/render/three/geometry';
import { BOARD_Z } from '@/features/room/render/three/roomplan';
import { GEO } from '../../layout/layout';
import { hexNum } from '../../skins';
import { lamp } from './common';
import type { BoardCtx } from './ctx';
import { debugDisplay, rgbStrip } from './display';

export function addStatus({ g, T, lights }: BoardCtx): void {
  const led = { x: GEO.vrmLed.x, y: GEO.vrmLed.y, z0: BOARD_Z, z1: BOARD_Z + 22, r: 14, sides: SEG.part },
    good = lamp(lights, { color: hexNum(T.st) });
  g.add(drum(led, good));
  if (GEO.dbg) {
    g.add(debugDisplay(GEO.dbg, T, lights));
  }
  if (GEO.rgb) {
    g.add(rgbStrip(GEO.rgb, T, lights));
  }
}
