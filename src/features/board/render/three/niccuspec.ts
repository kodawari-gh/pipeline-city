// The network cards' copper (niccopper.ts): the ports' sizes and places, and the copper's sizes.
import { BD_X } from '../layout/boardlayout';
import { NIC_BRACKET_X } from '../layout/layout';

export const MM = 23;

/** An RJ45 jack with its magnetics (mm, as layout units): across the bracket, off the PCB's top face, and deep; the tallest part on the card. */
export const JACK = { w: 16 * MM, h: 13.5 * MM, d: 22 * MM };
/**
 * The 40G card's QSFP+ port (qsfp3d.ts): the cage 18.95 mm across the bracket, as deep as the jack (a real cage is longer, the controller stands in the way) and 10 mm over the PCB, the light pipe's
 * block on it 2.4 mm more: `h` is the whole of it. The cage's pins stand where an RJ45 jack's would, centred under it (`pinShift`), and the copper is the same four-lane bus.
 */
export const CAGE = { w: 18.95 * MM, h: 12.4 * MM, d: 22 * MM };
/** A card's port: its box on the PCB (across the bracket, off the PCB's top face, deep): the RJ45 jack's, or the 40G card's QSFP+ cage. */
export const jackOf = (visual: string): { w: number; h: number; d: number } => (visual === 'nic-40g' ? CAGE : JACK);
/** How far a port's pin frame stands in from the port's edge (layout units): the RJ45 jack's pins are 16 mm across, a wider cage centres them. */
export const pinShift = (visual: string): number => (jackOf(visual).w - JACK.w) / 2;
/** The jacks' front: past the bracket's face, through the case's rear wall, the mouths just in from its outer face (where the LAN plug goes in). */
export const JACK_X = NIC_BRACKET_X - 150;
/**
 * Where a cooler may start along a card (layout x from the PCB's west end, 14 units past the jacks' backs). A NIC's jacks stand 13.5 mm on its top face, which looks north, toward the cooler of
 * the card in the slot north of it (a GPU's shroud, an AI card's blower), so no cooler stands over them (`fit.test.ts`).
 */
export const COOLER_FROM = JACK_X + JACK.d + 14 - BD_X;
/** A card's jacks (two cages on the 40G card), as their slot-side edges, lying. */
export const jacksOf = (visual: string, y0: number): number[] =>
  (visual === 'nic-40g' ? [0, 1] : [0]).map((k) => y0 + 120 + k * (jackOf(visual).w + 30));
/** A NIC's link width: x1, x4 or x8 (a GPU's and an AI card's are x16). */
export const NIC_LANES: Record<string, number> = { 'nic-gbe': 1, 'nic-10g': 4, 'nic-40g': 8 };

/**
 * Sizes in layout units (23 a mm): a signal's width (0.17 mm), a power stub's and a regulator's switching run, the clearance between nets
 * (0.15 mm), a via's ring and drill, the pour's clearance and its pull-back from the board's edge, a fiducial's dot.
 */
export const CU = { sig: 4, pwr: 9, wide: 14, clear: 3.5, via: 5.5, drill: 2.6, pour: 4.5, edge: 8, fid: 6 } as const;
/** The nets every via of which meets its inner plane (ground is poured on both faces as well). */
export const PLANES = ['GND', '+3V3', 'VCORE', 'V1P8'] as const;
/** The runs' widths (mm). */
export const SIG = CU.sig / MM;
export const PWR = CU.pwr / MM;
export const WIDE = CU.wide / MM;
/** A passive's two pads (mm): west or north first, a hair past its tinned ends (the TPM's lands). */
export const PKG = { '0402': [1, 0.5], '0603': [1.6, 0.8] } as const;
