// What each board tier is made of: its size, its sockets and where its big parts go.

import type { Rect } from './base';
import { BD_X, R } from './geoBase';

export interface Spec {
  tier: number;
  form: string;
  bd: Rect;
  phases: number;
  dphases: number;
  dimms: number;
  pcie: number;
  m2Y: number[];
  sata: number;
  usb: number;
  dp: boolean;
  west: { slots: number[]; bios: number; sio: number };
  chip: Rect;
  /** vertical pitch of the SATA ports (the top board packs eight) */ satap?: number;
  /** The memory bank: its west edge, its north end under the board's top edge (the 24-pin follows the regulator's rail above it, so 915 keeps that clear of the corner's mounting hole), and how far along the sticks the lanes' rows spread. */
  bank: { x: number; top: number; span: number };
  /** How far east of centred over the CPU the core regulator's row sits, and how far north of the usual row (the top board's six phases lean toward the memory, clear of the I/O hub's lanes, and stand higher so their runs still funnel onto the package at 45 degrees). */
  vdx?: number;
  vdy?: number;
}

// (every board's west edge is `BD_X`; the M.2 stack sits under the memory bank, above the chipset)
export const SPECS: Spec[] = [
  {
    tier: 0,
    form: 'mini-ITX',
    bd: R(BD_X, -2150, 4700, 4000),
    phases: 2,
    dphases: 2,
    dimms: 1,
    pcie: 1,
    m2Y: [],
    sata: 2,
    usb: 1,
    dp: false,
    west: { slots: [], bios: 6, sio: 10 },
    chip: R(180, 1140, 400, 400),
    bank: { x: 1100, top: 920, span: 1500 },
  },
  {
    tier: 1,
    form: 'micro-ATX',
    bd: R(BD_X, -2350, 5000, 4800),
    phases: 3,
    dphases: 2,
    dimms: 2,
    pcie: 2,
    m2Y: [],
    sata: 3,
    usb: 2,
    dp: false,
    west: { slots: [0], bios: 11, sio: 15 },
    chip: R(330, 1500, 540, 540),
    bank: { x: 1450, top: 1020, span: 1800 },
  },
  {
    tier: 2,
    form: 'ATX',
    bd: R(BD_X, -2500, 6000, 6060),
    phases: 4,
    dphases: 3,
    dimms: 4,
    pcie: 3,
    m2Y: [1035, 1640],
    sata: 4,
    usb: 3,
    dp: true,
    west: { slots: [7], bios: 1, sio: 17 },
    chip: R(400, 2430, 600, 600),
    bank: { x: 1560, top: 1080, span: 1800 },
  },
  {
    tier: 3,
    form: 'E-ATX',
    bd: R(BD_X, -2500, 6800, 6700),
    phases: 6,
    dphases: 4,
    dimms: 8,
    pcie: 4,
    m2Y: [1130, 1715, 2300],
    sata: 8,
    satap: 132,
    usb: 4,
    dp: true,
    west: { slots: [10], bios: 5, sio: 21 },
    chip: R(300, 3067, 600, 700),
    vdx: 200,
    vdy: 240,
    bank: { x: 1700, top: 1180, span: 1900 },
  },
];
