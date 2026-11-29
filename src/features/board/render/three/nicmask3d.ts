// A network card's solder mask, copper and silkscreen (nic3d.ts), on its two faces and its finger tab.
import type { RectLike } from '@/core/render/three/geometry';
import type { CardFrame } from './gpu3d';
import { CU } from './niccopper';
import type * as niccopperTypes from './niccopper';
import { speedOf } from './nicspec3d';
import type * as pcbcopper3dTypes from './pcbcopper3d';
import { MM } from './pcbkit3d';
import { maskTop } from './pcbmask3d';
import { KEY, TAB } from './pcie';

/** The card's mask and the copper under it (the face's own colour, its traces a shade lighter). */
export const MASK = { mask: '#0f3a49', trace: '#185067' };

/** One face's copper (`nicCopper`) for its mask: the runs on it, every via and hole, the ground pour round the rest. */
export const copperOf = (cu: niccopperTypes.NicCopper, face: niccopperTypes.Face): pcbcopper3dTypes.MaskCopper => ({
  traces: cu.traces.filter((t) => t.layer === face).map((t) => ({ pts: t.pts, w: t.w, gnd: t.net === 'GND' })),
  vias: cu.vias.map((v) => ({ x: v.x, y: v.y, gnd: v.net === 'GND' })),
  holes: cu.holes.map((h) => ({ x: h.x, y: h.y, square: h.square, gnd: h.net === 'GND', ring: h.ring, hole: h.drill })),
  npth: cu.npth,
  keep: cu.pads.filter((p) => p.face === face && p.net !== 'GND' && p.edge !== true).map((p) => p.r),
  fiducials: face === 'top' ? cu.fiducials.map(([x, y]) => ({ x, y, r: CU.fid })) : [],
  via: CU.via,
  drill: CU.drill,
  ring: CU.via,
  hole: CU.drill,
  pour: { clear: CU.pour, edge: CU.edge, round: 0 },
});

/** The pads of one face but the gold fingers'. */
export const facePads = (cu: niccopperTypes.NicCopper, face: niccopperTypes.Face): RectLike[] =>
  cu.pads.filter((p) => p.face === face && p.edge !== true).map((p) => p.r);

/** The back's mask over its copper, with its silkscreen. */
export function backMask(
  visual: string,
  { f, Zp, cu }: { f: CardFrame; Zp: number; cu: niccopperTypes.NicCopper },
): ReturnType<typeof maskTop> {
  const sp = speedOf(visual),
    s = cu.at.serial;
  const text = [
    { x: s.x, y: f.end - 11 * MM, s: `RELAY NIC ${sp}  REV A2`, mm: 1.8 },
    { x: s.x, y: f.end - 7.6 * MM, s: '94V-0   E224410   2244', mm: 1.1 },
    { x: s.x, y: f.end - 4.6 * MM, s: 'CE   FCC   RoHS', mm: 1.3 },
    { x: f.x0 + 2.5 * MM, y: f.end - 3.5 * MM, s: `PCB-NIC${sp}-4L`, mm: 0.9 },
  ];
  const board = { x: f.x0, y: f.y0, w: f.x1 - f.x0, h: f.end - f.y0 };
  return maskTop(
    `nic-back:${cu.key}`,
    { r: board, z: Zp, under: true, px: 24 },
    { ...MASK, text, seed: 0, copper: copperOf(cu, 'bottom'), pads: facePads(cu, 'bottom') },
  );
}

/**
 * The finger tab's face (`face` of it at depth z: the tab stands 1 unit thinner on the top than the PCB, so the fingers stand proud of it):
 * the gold fingers' lands, the runs from them up into the board, the key cut out. No pour: the fingers' strip is bare of ground.
 */
export function tabMask(
  cu: niccopperTypes.NicCopper,
  f: CardFrame,
  { face, z }: { face: niccopperTypes.Face; z: number },
): ReturnType<typeof maskTop> {
  const r = { x: cu.tab.x, y: f.y0 - TAB, w: cu.tab.w, h: TAB };
  return maskTop(
    `nic-tab-${face}:${cu.key}`,
    { r, z, under: face === 'bottom', px: 24 },
    {
      ...MASK,
      seed: 0,
      pads: cu.pads.filter((p) => p.edge === true && p.face === face).map((p) => p.r),
      cuts: [{ rect: { x: cu.tab.x + KEY.at, y: r.y, w: KEY.w, h: TAB } }],
      copper: {
        traces: cu.traces.filter((t) => t.layer === face).map((t) => ({ pts: t.pts, w: t.w })),
        vias: [],
        via: CU.via,
        drill: CU.drill,
        ring: CU.via,
        hole: CU.drill,
      },
    },
  );
}
