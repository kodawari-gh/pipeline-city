// A card's PCB on edge: the part with the 2D art, the finger tab, the part past the 2D edge and the lanes' capacitors (card3d.ts).
import type * as threeTypes from 'three';
import { rectBox } from '@/core/render/three/geometry';
import type * as geometryTypes from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { transmitCaps } from './cardcaps3d';
import * as spec from './cardspec3d';
import { pcieTab } from './cardtab3d';
import type * as cardtypes from './cardtypes3d';
import { NIC_LANES } from './niccopper';
import { pcbSlab } from './pcbshape3d';
import { tabOf } from './pcie';

const MASK: Record<cardtypes.CardKind, number> = { gpu: 0x1b_22_36, npu: 0x1c_1d_24, nic: 0x10_38_48 };

/** The groups of the card's lying pose the PCB goes into. */
interface PcbGroups {
  lying: threeTypes.Group;
  flatOnly: threeTypes.Group;
  fades: threeTypes.Group;
}

/** The card as it is to be built: its outline, its lanes and its tab. */
export function placeCard(card: cardtypes.CardSlot): cardtypes.CardPlace {
  const f = spec.outlineOf(card),
    lanes = card.kind === 'nic' ? (NIC_LANES[card.visual] ?? 1) : 16;
  return { ...card, f, lanes, tab: tabOf(card.slot, f.x1, lanes) };
}

/** A GPU's and an AI card's PCB shows its laminate on its routed edges; a NIC's follows the part's state (`skin`). */
function slab(
  kind: cardtypes.CardKind,
  r: geometryTypes.RectLike,
  pcbM: threeTypes.MeshStandardMaterial,
): threeTypes.Object3D {
  const Z = spec.HINGE_Z;
  if (kind === 'nic') {
    return rectBox(r, Z - spec.PCB_T, Z, pcbM);
  }
  return pcbSlab(
    [
      [r.x, r.y],
      [r.x + r.w, r.y],
      [r.x + r.w, r.y + r.h],
      [r.x, r.y + r.h],
    ],
    { z0: Z - spec.PCB_T, z1: Z },
    { mask: MASK[kind] },
  );
}

/**
 * The PCB: from the slot's line to its 2D south edge it carries the art; north of the line only the gold finger tab stands, down into the
 * slot (the rest of the 2D strip is there only lying flat); past the 2D edge the PCB goes on to the card's real height (it fades with the
 * cooler). Returns the PCB's material.
 */
export function cardPcb(g: PcbGroups, c: cardtypes.CardPlace): threeTypes.MeshStandardMaterial {
  const { kind, f, tab } = c,
    { x0, x1, xe, y0, top, south, end } = f,
    Z = spec.HINGE_Z,
    pcbM = mat(MASK[kind], { roughness: 0.5 });
  const w = x1 - x0,
    strip = { x: x0, y: top, w, h: y0 - top };
  g.lying.add(slab(kind, { x: x0, y: y0, w, h: south - y0 }, pcbM));
  pcieTab(g.lying, { x: tab.x, w: tab.w, y0, Z }, pcbM);
  g.flatOnly.add(rectBox(strip, Z - spec.PCB_T + 2, Z - 2, pcbM));
  g.fades.add(slab(kind, { x: x0, y: south, w, h: end - south }, pcbM));
  // (an AI card's PCB runs the shroud's length; a GPU's ends short of its cooler, which runs on past it)
  if (kind === 'npu' && xe > x1) {
    g.fades.add(slab(kind, { x: x1, y: y0, w: xe - x1, h: end - y0 }, pcbM));
  }
  // (a NIC's routed copper puts its own capacitors on the solder side, on side A's lines: niccopper.ts)
  if (kind !== 'nic') {
    g.fades.add(transmitCaps(c));
  }
  return pcbM;
}
