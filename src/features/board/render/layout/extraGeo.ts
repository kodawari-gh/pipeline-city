// The small parts of a board: the chips with a short link, the passives, the printed patches, the PCIe rails and the mounting holes.

import { BOARD_TIERS } from '../../sim/specs';
import type { Rect } from './base';
import { IO_X, R, must } from './geoBase';
import type { Passives } from './geoTypes';
import * as pins from './pins';
import type { Spec } from './tierSpecs';

/** Rail lengths going down the board, widest slot first (a real x16 slot's 89 mm, then shorter): every slot ends west of the CPU's DMI lanes,
 * the x16 just past the CPU's x16 lanes, each next one shorter so the chipset's lanes rising to it clear the ones below. Every tier's rails
 * take these by slot order, and the lane widths (`BOARD_TIERS[].pcieWidths`, which only ever fall going down) are told by the label. */
const PCIE_RAIL_LEN = [2030, 1650, 1250, 850];
/** The PCIe slot rails of a tier, an even 700 apart (the cards are 640 high, docs/GPU.md section 7), from the rear wall's slot row. */
const PCIE_Y0 = 1100,
  PCIE_PITCH = 700,
  PCIE_X0 = IO_X + 760;

const pcieWidths = (tier: number): readonly number[] => must(BOARD_TIERS[tier], 'tier').pcieWidths;

export const pcieSlots = (tier: number): { pcie: Rect[]; pcieLinks: { pairs: number; cpu: boolean }[] } => ({
  pcie: pcieWidths(tier).map((_, i) => R(PCIE_X0, PCIE_Y0 + i * PCIE_PITCH, must(PCIE_RAIL_LEN[i], 'PCIe rail'), 60)),
  pcieLinks: pcieWidths(tier).map((w) => ({ pairs: 2 * Math.min(w, 16), cpu: w >= 8 })),
});

/** The mounting holes of each tier. The boards share tray positions where their parts allow, as real form factors do: a bigger case holds a
 * smaller board on studs it already has. The memory bank and the big regulators keep some corners apart (a case then has those extra threads:
 * `standoffs`). (the small board's south hole and the top board's chipset and bottom-edge holes stand where its own BIOS and RGB strip leave
 * room) */
const HOLES: [number, number][][] = [
  [
    [-1600, -1900],
    [0, -2000],
    [1950, -2000],
    [-2450, 1700],
    [0, 1650],
    [1950, 1700],
  ],
  [
    [-2450, -2200],
    [0, -2200],
    [2250, -2200],
    [-2450, 1700],
    [0, 1300],
    [-2450, 2300],
    [0, 2350],
    [2250, 2300],
  ],
  [
    [-2450, -2200],
    [-1600, -1900],
    [0, -2200],
    [3250, -2350],
    [0, 1300],
    [3250, 1500],
    [-2450, 3400],
    [100, 3200],
    [3250, 3410],
  ],
  [
    [-2450, -2200],
    [-1600, -1900],
    [0, -2200],
    [4050, -2350],
    [0, 1300],
    [3250, 1500],
    [-2450, 3400],
    [-200, 3125],
    [4050, 2300],
    [-2450, 4050],
    [0, 3925],
    [4050, 4050],
  ],
];

export const holesOf = (tier: number): [number, number][] =>
  must(HOLES[tier], 'holes').map(([x, y]): [number, number] => [x, y]);

/** A row of five or six passives, across or down. */
function passiveRow([x, y]: [number, number], n: number, across: boolean): Passives {
  return across ? { x, y, n, dx: 46, dy: 0, w: 30, h: 18 } : { x, y, n, dx: 0, dy: 46, w: 18, h: 30 };
}

/** The decoupling: two blocks by the socket's south-west corner (outside the printed keep-out and the cooler's plate, clear of the USB lanes and
 * the crystal) and one at the chipset's north-west corner (west of the DMI lanes, clear of its heat sink). */
export const decoupling = ({ x, y }: Rect): Passives[] => [
  passiveRow([-830, 200], 6, false),
  passiveRow([-868, 200], 6, false),
  passiveRow([-1010, 724], 5, true),
  passiveRow([-1010, 756], 5, true),
  passiveRow([x - 66, y - 112], 3, true),
  passiveRow([x - 66, y - 80], 3, true),
];

/** The sticker patch: along the bottom edge under the header trunk, or (on the top board, whose header bus runs there) in the free corner by
 * the rear I/O, beside the top hole and above the audio capacitors. */
export function patches({ tier, bd }: Spec): { hex: Rect; qr: Rect | null } {
  const south = bd.y + bd.h;
  if (tier >= 3) {
    return { hex: R(bd.x + 530, bd.y + 190, 640, 200), qr: R(bd.x + 300, bd.y + 180, 220, 220) };
  }
  return {
    hex: R(bd.x + 400, south - 320, 640, 200),
    qr: tier >= 1 ? R(bd.x + 1060, south - 330, 220, 220) : null,
  };
}

/** The small chips and crystals on short links to the chipset and the rear I/O. */
export function chips(s: Spec): { bios: Rect; codec: Rect; phy: Rect | null; xtalCpu: Rect; xtalPch: Rect } {
  const [spi] = pins.legsFrom(s.chip, 'w', { first: s.west.bios, k: 4 });
  const crystalLeg = must(pins.legsOf(s.chip, 'n').at(-2), 'north leg');
  return {
    bios: R(s.chip.x - 250, must(spi, 'BIOS leg')[1] + 39 - 45, 170, 90),
    codec: R(IO_X + 470, -1967, 230, 234), // seven legs on its west side: the three jacks sit on the 1st, 4th and 7th
    phy: s.tier >= 1 ? R(IO_X + 710, -1690, 220, 260) : null, // eight legs: the jack's four pads sit on the middle ones
    // the crystals: the CPU's under its socket (west of the x16 lanes), the chipset's above its last north legs (east of the DMI lanes)
    xtalCpu: R(-640, 650, 100, 56),
    xtalPch: R(crystalLeg[0] + 13 - 50, s.chip.y - 150, 100, 56),
  };
}

/** The top board's extras: a two-digit debug display under the chipset (fed from its south legs) and an RGB strip along the bottom edge. */
export function topExtras({ tier, bd, chip }: Spec): { dbg: Rect | null; rgb: Rect | null } {
  if (tier < 3) {
    return { dbg: null, rgb: null };
  }
  const [leg] = pins.legRun(chip, 's', { k: 4, shift: -7 });
  return {
    dbg: R(must(leg, 'south leg')[0] + 39 - 150, chip.y + chip.h + 110, 300, 170),
    rgb: R(bd.x + 700, bd.y + bd.h - 82, bd.w - 1400, 44),
  };
}
