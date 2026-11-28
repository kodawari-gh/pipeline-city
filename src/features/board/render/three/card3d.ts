// The expansion cards in 3D as real cards (docs/render/three.md). A GPU, an NPU or a NIC stands up out of its PCIe
// slot: the PCB on edge, the gold fingers down in the slot, the bracket against the case's back with the ports through it. A GPU's fans face
// down toward the shroud over the power supply, its backplate up, its light bar and power sockets along the top edge toward the glass.
// The 2D draws the card lying flat over the board, face up. So the card is built in that pose (the 2D rect and its art, the cooler under the
// PCB, the backplate over it) and stood up by a hinge along the slot, and it stays standing: nothing turns the card or the camera by itself. Up close (`pose`, the card's 2D band) the cooler, the backplate and the
// bracket fade and the card's face shows its 2D art, on the PCB's top face, which looks north: the player turns the view to read it, or a double click flies to its angled view (`standIn`,
// the router board's `Lying`). A NIC has no 2D face: all its parts, its RJ45 jacks too, are on its PCB's top face,
// the one that looks north when it stands (toward the camera and the glass: a mirror of a real tower card, whose parts face down), so the PCB is below the ports, as the photos of real cards show
// it. The jacks stand 13.5 mm on that face at the bracket, so the slot's bay reaches that far north of its line (`SLOT_BAY`) and a cooler in the slot north of it starts east of them (`COOLER_FROM`).
// Its fingers are at its own slot and its bracket west, and its controller's lid fades as the die under it shows its floorplan (`nicchip3d.ts`). A GPU and an AI card are built the same way inside (`accelparts3d.ts`): the
// backplate stands off the PCB over the parts, and fades with the cooler; under it the main die and the card memory's die are two packages, each under its lid.
// The PCB: cardpcb3d.ts; the brackets: cardbracket3d.ts; the coolers: cardcooler3d.ts; the dies: carddies3d.ts; a NIC's insides: cardnic3d.ts; the die art: cardmodel3d.ts.
import { Group } from 'three';
import { cardBracket } from './cardbracket3d';
import { accelCooler, powerSockets } from './cardcooler3d';
import { accelDies } from './carddies3d';
import { nicInside } from './cardnic3d';
import { cardPcb, placeCard } from './cardpcb3d';
import { cardPose } from './cardpose3d';
import * as spec from './cardspec3d';
import type * as cardtypes from './cardtypes3d';
import type * as nicchip3dTypes from './nicchip3d';

export { slotBlank } from './cardbracket3d';
export { cardReach, gpuVideoAt, nicJackAt } from './cardplace3d';
export { BRACKET_TOP, HINGE_Z, SLOT_BAY, STAND, bracketSpan, standIn } from './cardspec3d';
export type { Card3D, CardKind } from './cardtypes3d';

/** The groups of a card: the hinge that stands it, the parts placed in the 2D pose, what fades with the cooler and a NIC's parts. */
interface Groups {
  root: Group;
  lying: Group;
  fades: Group;
  flatOnly: Group;
  parts: Group;
}

/** The hinge turns round the slot's line (at `y0`): the parts are placed in the 2D pose, relative to it. */
function hinged(y0: number): Groups {
  const root = new Group(),
    hinge = new Group(),
    lying = new Group(),
    fades = new Group(),
    flatOnly = new Group(),
    parts = new Group(),
    Z = spec.HINGE_Z;
  hinge.position.set(0, -y0, Z);
  hinge.rotation.x = -Math.PI / 2; // (standing: the card never turns)
  lying.position.set(0, y0, -Z);
  hinge.add(lying);
  root.add(hinge);
  // (the rest of the 2D strip north of the slot's line lies in the board when the card stands: it is never shown)
  flatOnly.visible = false;
  lying.add(fades, flatOnly);
  return { root, lying, fades, flatOnly, parts };
}

/** What differs between the kinds of card inside. */
interface Inside extends Pick<cardtypes.Card3D, 'skin' | 'lan' | 'bodies' | 'die' | 'dies' | 'copper' | 'lids'> {
  chip: nicchip3dTypes.NicChip | null;
}

/** A GPU's or an AI card's cooler and dies; a NIC's jacks, controller and the rest of its parts. */
function inside(
  g: Groups & { spins: cardtypes.Card3D['spins']; pcbM: cardtypes.Card3D['skin'][number] },
  c: cardtypes.CardPlace,
  options: cardtypes.CardOptions,
): Inside {
  g.lying.add(g.parts);
  if (c.kind === 'nic') {
    const nic = nicInside(g, c, options);
    return { ...nic, skin: [g.pcbM], dies: [], lids: nic.chip ? [nic.chip.lid] : [] };
  }
  const { accel } = options,
    skin = accelCooler({ fades: g.fades, spins: g.spins, lifted: Boolean(accel) }, c);
  const made = accel ? accelDies(g.parts, c, accel) : { dies: [], lids: [], copper: null };
  return { ...made, skin, lan: null, chip: null, bodies: [], die: null };
}

/**
 * One card in its PCIe slot. `face` puts the 2D art on the plane z over the 2D rect, under `parent` (machine3d's `ArtSurface`); it is shown
 * only once the card swings down (standing, the backplate or the cooler hides it).
 */
export function card3d(
  card: cardtypes.CardSlot,
  face: cardtypes.CardFace,
  options: cardtypes.CardOptions = {},
): cardtypes.Card3D {
  const c = placeCard(card),
    { kind, slot, f } = c,
    g = hinged(f.y0),
    spins: cardtypes.Card3D['spins'] = [],
    Z = spec.HINGE_Z;
  const pcbM = cardPcb(g, c);
  const art = kind === 'nic' || options.accel ? null : face(g.lying, f.r, Z);
  cardBracket(g.fades, c);
  const { chip, ...built } = inside({ ...g, spins, pcbM }, c, options);
  const sockets = powerSockets(g.fades, c);
  // (the card's face as it stands: the 2D rect from the slot's line to its south edge, the part north of the line lies in the board)
  const onLine = { x: f.r.x, y: f.y0, w: f.r.w, h: f.r.y + f.r.h - f.y0 };
  return {
    ...built,
    ...cardPose({ kind, fades: g.fades, art }),
    root: g.root,
    spins,
    sockets,
    fades: g.fades,
    parts: kind === 'nic' ? g.parts : null,
    face: spec.standIn(slot, onLine, Z),
    lod: (zoom) => chip?.lod(zoom),
  };
}
