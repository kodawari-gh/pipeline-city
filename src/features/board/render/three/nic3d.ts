/* oxlint-disable import/max-dependencies -- one model: the card's parts, its art and its materials */
// A network card's own parts as real ones (docs/PC_PARTS.md), in card3d's lying pose (gpu3d.ts's frame), face up. A card as the photos of real ones show it, with its parts on the PCB's top face
// (standing in its slot, that face looks north, toward the camera and the glass: the mirror of a tower's card, whose parts face down). The RJ45 jacks with their magnetics stand on that face at
// the bracket, so the PCB is below the ports: a tin-plated steel shield with its ground springs against the bracket's inside, the mouth with its latch slot, the eight gold contacts inside
// at their 1.02 mm pitch, the link and activity lights either side of the latch slot. The 40G card has two QSFP+ cages in their place (qsfp3d.ts: the cage, the 38 contacts, a light block on top). The controller east of them: a QFN on the gigabit card, a
// lidded BGA under a low finned sink with its push pins on the faster cards (the fins run along the card, in the case's front-to-back air). Its 25 MHz
// crystal, the SPI flash on its gull-wing legs, the core rail's regulator with its inductors and polymer capacitors, the passives, the MAC
// label, and the solder mask with its traces and silkscreen. East of the jacks nothing on this face stands over `NIC_TOP`: the card in the next slot north has its cooler 5 mm from it, and
// its cooler starts east of the jacks (`COOLER_FROM`, `fit.test.ts`).
// Close up the card folds down flat (card3d.ts) and shows these parts up; the ones a pointer can
// meet are groups tagged `<slot>.nic-<part>` (`jack ctl xtal nvm vreg label`, with their footprints in `NicOut.bodies`); the controller's die wears the floorplan (nicchip3d.ts).
// The underside (`nicBack`, nicback3d.ts) is the solder side: its mask, the serial label, the jacks' pegs and the tails of their pins in solder, and the sink's pins' tips.
import { Group } from 'three';
import type { RectLike } from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { tag } from '@/core/render/three/pick';
import type { CardFrame } from './gpu3d';
import type * as nicchip3dTypes from './nicchip3d';
import { jackOf, jacksOf } from './niccopper';
import type * as niccopperTypes from './niccopper';
import { nicController } from './nicctl3d';
import { nicPorts } from './nicjack3d';
import { tabMask } from './nicmask3d';
import { nicSupport } from './nicpart3d';
import { ctrlOf } from './nicspec3d';
import { nicBodies, nicDress } from './nictop3d';
import type * as nictop3dTypes from './nictop3d';
import type { JackLamps } from './rj45jack3d';

export { nicBack } from './nicback3d';
export { CAGE, JACK, JACK_X, jackOf, jacksOf } from './niccopper';
export { nicBracket } from './nicjack3d';
export { pinCoil, solderFillet } from './nicpart3d';
export { MOUTH, mouthAt, NIC_TOP } from './nicspec3d';

export interface NicOut {
  /** The first jack's two lights (the network's: `network/render/jackleds.ts`). */
  lamps: JackLamps;
  /** The controller's chip: its lid's fade, its die's face (its rectangle in layout, as the card is built). */
  chip: nicchip3dTypes.NicChip;
  bodies: nictop3dTypes.NicBody[];
  /** The top face's group (the card's own frame: layout y as the negative of its y, depth up off the PCB, the mask's face at `Z`): the card's lit copper goes in a frame in it (card3d.ts). */
  top: Group;
}

/** What a card's parts need to be told: its slot (the ids of its parts), the rectangle its die's plan covers in the die's frame, and how to put the floorplan on the die (none: a plain chip). */
export interface NicBuild {
  slot: string;
  plan: RectLike;
  floor?: nicchip3dTypes.DieFloor;
}

/** Where a card's parts stand: its frame, the PCB's top face `Z`, the bracket's inner face `inX`, its copper and what it is built with. */
export interface NicSpec {
  f: CardFrame;
  Z: number;
  inX: number;
  cu: niccopperTypes.NicCopper;
  build: NicBuild;
}

/**
 * Every part of the NIC but its solder side (`nicBack`): on the PCB's top face (`Z`) the jacks, the controller (with its sink), the crystal, the flash, the regulator and its inductors and
 * capacitors, the passives, the MAC label and the mask. The jacks, the controller, the crystal, the flash, the regulator and the label are each a group
 * tagged with its part's id (`<slot>.nic-<part>`), so a pick finds it; the controller's cap or lid, and the sink on it, fade away (`NicOut.chip.lod`) as the die under them shows its floorplan.
 */
export function nicParts(g: Group, visual: string, { f, Z, inX, cu, build }: NicSpec): NicOut {
  const steel = mat(0x95_9a_a3, { metalness: 0.8, roughness: 0.44 }),
    tin = mat(0xb9_ba_bf, { metalness: 0.9, roughness: 0.32 });
  const id = (part: string): string => `${build.slot}.nic-${part}`;
  const ys = jacksOf(visual, f.y0),
    jacks = tag(new Group(), id('jack'));
  const lamps = nicPorts(jacks, visual, { ys, Z, inX, steel });
  g.add(jacks);
  // the rest stands on the top face too: a group in the card's own frame (layout y as the negative of its y, depth up off the PCB's top, `Z`)
  const top = new Group();
  g.add(top);
  const { plan, floor } = build,
    chip = nicController(top, cu.at, { id: id('ctl'), zu: Z, C: ctrlOf(visual), tin, plan, floor });
  nicSupport(top, cu.at, { zu: Z, tin, id });
  const spec = { f, Z, cu, ys, P: jackOf(visual) };
  nicDress(top, visual, { ...spec, id: id('label') });
  top.add(tabMask(cu, f, { face: 'top', z: Z - 1 }));
  return { lamps, chip, bodies: nicBodies(spec, { coreTop: chip.top, id }), top };
}
