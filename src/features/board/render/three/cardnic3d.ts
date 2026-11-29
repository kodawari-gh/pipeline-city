// A NIC's insides: its jacks, controller and the rest of its parts (nic3d.ts) on the PCB's top face, the solder side's copper, and the lit
// copper over the top face (card3d.ts).
import { Group } from 'three';
import { nicGeo } from '@/features/network/render/nic/niclayout';
import { NIC_BRACKET_X } from '../layout/layout';
import * as spec from './cardspec3d';
import type * as cardtypes from './cardtypes3d';
import { nicBack, nicParts } from './nic3d';
import type * as nicchip3dTypes from './nicchip3d';
import { nicCopper } from './niccopper';
import { nicLanes } from './nicflow';
import type * as rj45jack3dTypes from './rj45jack3d';

/** What a NIC's insides add to the card. */
interface NicInside {
  lan: rj45jack3dTypes.JackLamps;
  chip: nicchip3dTypes.NicChip | null;
  bodies: cardtypes.Card3D['bodies'];
  die: cardtypes.Card3D['die'];
  copper: cardtypes.Card3D['copper'];
}

/** The controller's die as it stands on the card. */
function dieOf(c: cardtypes.CardPlace, chip: nicchip3dTypes.NicChip | null): cardtypes.Card3D['die'] {
  if (!chip?.die) {
    return null;
  }
  const Z = spec.HINGE_Z;
  return {
    root: chip.die.root,
    z: chip.die.z,
    rect: nicGeo(c.visual, c.slot).die,
    stand: spec.standIn(c.slot, chip.rect, Z + chip.dieTop),
    zTop: Z + chip.dieTop,
    scale: chip.scale,
  };
}

/** The parts go into `parts` (they do not fade: they show once the solder side's copper and the serial label in `fades` have gone with the cooler). */
export function nicInside(
  g: { parts: Group; fades: Group },
  c: cardtypes.CardPlace,
  options: cardtypes.CardOptions,
): NicInside {
  const { visual, slot, f } = c,
    Z = spec.HINGE_Z;
  const cu = nicCopper(visual, f, c.tab),
    geo = nicGeo(visual, slot),
    built = nicParts(g.parts, visual, {
      f,
      Z,
      inX: NIC_BRACKET_X + spec.BRACKET_T,
      cu,
      build: { slot: options.id ?? `pcie${slot}`, plan: geo.die, ...(options.floor ? { floor: options.floor } : {}) },
    });
  // where each part stands on the standing card: its footprint as it is built, and how high its top stands off the PCB's top face
  const bodies = built.bodies.map((b) => ({ id: b.id, lie: spec.standIn(slot, b.rect, Z + b.h) }));
  nicBack(g.fades, visual, { f, Zp: Z - spec.PCB_T, cu });
  // the lit copper's frame: in the top face's group, shifted so the lanes' drawing (the card's band of the shared one) lands on the card; its plane stands just over the mask's face
  const lit = nicLanes(cu, slot),
    tr = new Group();
  tr.position.x = -lit.off;
  built.top.add(tr);
  const copper = { root: tr, z: Z + spec.TRACE_LIFT, lanes: lit };
  return { lan: built.lamps, chip: built.chip, bodies, die: dieOf(c, built.chip), copper };
}
