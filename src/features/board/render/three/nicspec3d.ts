// A network card's sizes and its per-model data (nic3d.ts).
import { MM } from './pcbkit3d';
import { CAGE, JACK } from './niccopper';
import type * as niccopperTypes from './niccopper';
import { QSFP } from './qsfp3d';

/** The mouth (mm): 11.68 across, its opening 6.6 tall from 2.3 up off the PCB's top face, then the latch slot, 6.2 wide, 1.9 on away from the PCB. */
export const MOUTH = { w: 11.68 * MM, base: 2.3 * MM, main: 6.6 * MM, slotW: 6.2 * MM, slot: 1.9 * MM };

/**
 * The middle of a port's opening, lying: across it (y) and off the PCB (z, `Z` the PCB's top face the port stands on), for the port whose edge is at `y`. The RJ45 jack's mouth stands 2.3 mm
 * up; the 40G card's QSFP+ cage (`visual` `nic-40g`) has its mouth in the middle of its 10 mm.
 */
export const mouthAt = (y: number, Z: number, visual = ''): { y: number; z: number } =>
  visual === 'nic-40g'
    ? { y: y + CAGE.w / 2, z: Z + (QSFP.cage.h * MM) / 2 }
    : { y: y + JACK.w / 2, z: Z + MOUTH.base + MOUTH.main / 2 };

/** A controller: its package's side (mm), its sink (0: none, as on a real gigabit card), the sink's and the push pins' finish, its marking. */
export interface Ctrl {
  chip: number;
  sink: number;
  sinkHex: number;
  pinHex: number;
  mark: string[];
}

const GBE: Ctrl = { chip: 9, sink: 0, sinkHex: 0, pinHex: 0, mark: ['RL-N210', 'GBE Q9A2', '2241'] };
const CTRL = new Map<string, Ctrl>([
  ['nic-gbe', GBE],
  [
    'nic-10g',
    { chip: 25, sink: 40, sinkHex: 0xb9_c0_c8, pinHex: 0xe6_e4_dc, mark: ['RL-N510', '10GBASE-T', 'A1 2244'] },
  ],
  [
    'nic-40g',
    { chip: 25, sink: 45, sinkHex: 0x24_27_2d, pinHex: 0x1a_1c_20, mark: ['RL-N740', '40GBASE-R', 'B0 2251'] },
  ],
]);
/** Each card's controller (an unknown card: the gigabit one). */
export const ctrlOf = (visual: string): Ctrl => CTRL.get(visual) ?? GBE;

const SPEED = new Map([
  ['nic-gbe', '1G'],
  ['nic-10g', '10G'],
  ['nic-40g', '40G'],
]);
/** Each card's speed, on its silkscreen. */
export const speedOf = (visual: string): string => SPEED.get(visual) ?? '1G';

/** How far the tallest part on the top face stands off the PCB (the sink's top: a lid's 2.4 mm, a plate on it, the fins on that): the card in the next slot north has its cooler this close (`card3d.ts` `cardReach`). */
export const NIC_TOP = 4.3 * MM;
/** The polymer capacitors' height: the low-profile cans of a regulator. */
export const CAN_H = 4 * MM;
/** A port's depth from its front, and its width and height (`jackOf`). */
export type PortSize = ReturnType<typeof niccopperTypes.jackOf>;
