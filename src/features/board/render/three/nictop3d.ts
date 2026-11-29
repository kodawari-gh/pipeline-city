// A network card's top face dressing (nic3d.ts): the passives, the MAC label, the mask over the copper and its silkscreen, and the boxes of the parts the pointer can meet.
import type { Group } from 'three';
import { must } from '@/core/render/must';
import type { RectLike } from '@/core/render/three/geometry';
import type { CardFrame } from './gpu3d';
import { JACK_X } from './niccopper';
import type * as niccopperTypes from './niccopper';
import { macSticker } from './niclabel3d';
import { copperOf, facePads, MASK } from './nicmask3d';
import { CAN_H, NIC_TOP, speedOf } from './nicspec3d';
import type * as nicspec3dTypes from './nicspec3d';
import { MM, passives } from './pcbkit3d';
import type * as pcbkit3dTypes from './pcbkit3d';
import { maskTop } from './pcbmask3d';

/** What the top face's dressing is told: the card's frame, the PCB's top face `Z`, its copper, its ports' edges `ys` and size `P`. */
export interface TopSpec {
  f: CardFrame;
  Z: number;
  cu: niccopperTypes.NicCopper;
  ys: number[];
  P: nicspec3dTypes.PortSize;
}

/** The cans' footprints. */
const canRects = (a: niccopperTypes.NicCopper['at']): (RectLike & { ref: string })[] =>
  a.cans.map((c) => ({ x: c.x - c.r, y: c.y - c.r, w: 2 * c.r, h: 2 * c.r, ref: c.ref }));

/** The silkscreen's outlines and names of the parts on this face. */
function silkParts(a: niccopperTypes.NicCopper['at']): { r: RectLike; ref?: string }[] {
  return [
    { r: a.chip, ref: 'U1' },
    { r: a.crystal, ref: 'Y1' },
    { r: a.flash, ref: 'U2' },
    { r: a.reg, ref: 'U3' },
    ...a.inductors.map((r, k) => ({ r, ref: `L${k + 1}` })),
    ...canRects(a).map(({ ref, ...r }) => ({ r, ref })),
  ];
}

/** The mask over the top's copper with its silkscreen: the card's name, the lights' names behind each jack, the pin-1 dots. */
function topMask(visual: string, { f, Z, cu, ys, P }: TopSpec): ReturnType<typeof maskTop> {
  const text = [
    { x: f.x1 - 26 * MM, y: f.y0 + 6 * MM, s: `RELAY NIC ${speedOf(visual)} REV A2`, mm: 1.6 },
    ...ys.map((y, k) => ({
      x: JACK_X + P.d + MM,
      y: y + P.w / 2,
      s: visual === 'nic-40g' ? `QSFP+ ${k + 1}` : `LAN${k + 1}  LNK ACT`,
      mm: 1.1,
    })),
  ];
  const f1 = must(
      cu.pads.find((p) => p.id === 'U2.1'),
      "the flash's pin 1",
    ),
    dots = [{ x: f1.r.x - 0.5 * MM, y: f1.r.y - 0.4 * MM, r: 0.25 * MM }],
    { chip } = cu.at;
  if (cu.at.qfn) {
    dots.push({ x: chip.x - 0.9 * MM, y: chip.y - 0.9 * MM, r: 0.25 * MM });
  }
  const board = { x: f.x0, y: f.y0, w: f.x1 - f.x0, h: f.end - f.y0 };
  return maskTop(
    `nic-top:${cu.key}`,
    { r: board, z: Z, px: 24 },
    {
      ...MASK,
      parts: silkParts(cu.at),
      text,
      seed: 0,
      copper: { ...copperOf(cu, 'top'), dots },
      pads: facePads(cu, 'top'),
    },
  );
}

/**
 * The passives on this face (the crystal's load capacitors, the lights' resistors, the flash's and the regulator's capacitors, a BGA's row by its sink), the MAC label (tagged `id`), and
 * the mask over the copper.
 */
export function nicDress(top: Group, visual: string, spec: TopSpec & { id: string }): void {
  const { Z, cu } = spec;
  passives(
    top,
    cu.parts
      .filter((p) => p.face === 'top')
      .map((p): pcbkit3dTypes.Passive => ({ x: p.x, y: p.y, pkg: p.pkg, kind: p.kind, turn: p.turn })),
    Z,
  );
  top.add(macSticker(visual, { id: spec.id, r: cu.at.label, z: Z + 0.15 * MM }));
  top.add(topMask(visual, spec));
}

/** The rectangle round some rectangles. */
const hull = (rs: readonly RectLike[]): RectLike => {
  const x0 = Math.min(...rs.map((r) => r.x)),
    y0 = Math.min(...rs.map((r) => r.y)),
    x1 = Math.max(...rs.map((r) => r.x + r.w)),
    y1 = Math.max(...rs.map((r) => r.y + r.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
};

/** A body of the card the player can point at (`NicOut.bodies`): its id (`pcie2.nic-xtal`), its footprint (layout, as the card is built and lies flat) and how tall it stands off the PCB's top face. */
export interface NicBody {
  id: string;
  rect: RectLike;
  h: number;
}

/** The bodies of the parts on the top face; `coreTop`: the controller's height with no sink; `id`: a part's id. */
export function nicBodies(
  { cu, ys, P }: TopSpec,
  { coreTop, id }: { coreTop: number; id: (part: string) => string },
): NicBody[] {
  const a = cu.at,
    first = must(ys[0], 'a port'),
    last = must(ys.at(-1), 'a port');
  const vreg = hull([a.reg, ...a.inductors, ...canRects(a).map(({ x, y, w, h }) => ({ x, y, w, h }))]);
  return [
    { id: id('jack'), rect: { x: JACK_X, y: first, w: P.d, h: last + P.w - first }, h: P.h },
    { id: id('ctl'), rect: a.sink ?? a.chip, h: a.sink ? NIC_TOP : coreTop },
    { id: id('xtal'), rect: a.crystal, h: 0.8 * MM },
    { id: id('nvm'), rect: a.flash, h: 1.4 * MM },
    { id: id('vreg'), rect: vreg, h: CAN_H },
    { id: id('label'), rect: a.label, h: 0 },
  ];
}
