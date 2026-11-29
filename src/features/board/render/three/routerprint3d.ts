// The print of the router's board (routerboard3d.ts), built onto its plate: the board itself under its mask and silkscreen, and the label.
import { drum, SEG } from '@/core/render/three/geometry';
import type * as geometryTypes from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { decal } from './casekit3d';
import { decalMat, maskTop } from './pcbmask3d';
import { pcbSlab } from './pcbshape3d';
import { STAND, THICK, mm } from './routerboardfit3d';
import type * as fitTypes from './routerboardfit3d';
import { sticker } from './routerchips3d';
import type { Bench } from './routerparts3d';

/** The silkscreen and the mask: the same teal as the cards, a router is relay's too. */
const MASK = { mask: '#0f3a49', trace: '#185067' };

/** The silkscreen's outline and reference round each part. */
function references(fit: fitTypes.BoardFit): { r: geometryTypes.RectLike; ref: string }[] {
  const parts = [
    { r: fit.soc, ref: 'U1' },
    { r: fit.flash, ref: 'U2' },
    { r: fit.wanphy, ref: 'U5' },
    { r: fit.lanphy, ref: 'U6' },
    { r: fit.reg, ref: 'U3' },
    { r: fit.xtal, ref: 'Y1' },
    { r: fit.power, ref: 'J1' },
    ...fit.dram.map((r, k) => ({ r, ref: `U${7 + k}` })),
    ...fit.coils.map((r, k) => ({ r, ref: `L${k + 1}` })),
  ];
  if (fit.radio) {
    parts.push({ r: fit.radio, ref: 'M1' });
  }
  return parts;
}

/** The board: its mask over its copper, the silkscreen round each part, its four mounting posts. */
export function bareBoard({ t, input, fit, plate }: Bench): void {
  const W = fit.board.w,
    H = fit.board.h;
  const outline: [number, number][] = [
    [0, 0],
    [W, 0],
    [W, H],
    [0, H],
  ];
  const text = [{ x: W - mm(26), y: mm(11.2), s: `RELAY ${input.soc} REV A1`, mm: 1.6 }],
    print = { ...MASK, parts: references(fit), text, seed: t * 31 + 7 },
    name = `router-board:${t}:${Math.round(W)}x${Math.round(H)}`;
  plate.add(
    pcbSlab(outline, { z0: -THICK, z1: 0 }, { mask: 0x0f_3a_49 }),
    maskTop(name, { r: fit.board, z: 0, px: 16 }, print),
  );
  const post = mat(0xd4_af_5f, { metalness: 0.7, roughness: 0.4 });
  for (const [x, y] of [
    [mm(2.5), mm(2.5)],
    [W - mm(2.5), mm(2.5)],
    [mm(2.5), H - mm(2.5)],
    [W - mm(2.5), H - mm(2.5)],
  ] as const) {
    plate.add(
      drum({ x, y, z0: 0, z1: mm(3), r: mm(1.3), sides: SEG.post }, post),
      drum({ x, y, z0: -THICK - STAND, z1: -THICK, r: mm(2), sides: SEG.post }, post),
    );
  }
}

/** The label. */
export function labelPart(b: Bench): void {
  const label = b.part('router.label'),
    print = sticker(b.t);
  if (print) {
    label.add(decal(b.fit.label, mm(0.15), decalMat(print, { rough: 0.7 })));
  }
  b.own('router.label', b.fit.label, 0);
}
