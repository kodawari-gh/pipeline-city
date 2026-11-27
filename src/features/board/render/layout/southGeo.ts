// What sits round the chipset and along the bottom edge: the SATA ports, the I/O controller, the cell and the pin headers.

import type { Rect } from './base';
import { HUB, R, must } from './geoBase';
import type { HeaderGeo } from './geoTypes';
import * as pins from './pins';
import type { Spec } from './tierSpecs';

/** Vertical pitch of the SATA ports on the east edge. */
const SATA_PITCH = 150;

/**
 * SATA ports on the east edge, on the chipset's row, mouths facing east: the lanes run straight east from the chipset and the
 * drive cables come from the bay.
 */
export function sataPorts(s: Spec): Rect[] {
  const east = s.bd.x + s.bd.w,
    pcy = s.chip.y + s.chip.h / 2,
    sp = s.satap ?? SATA_PITCH,
    sy0 = pcy - ((s.sata - 1) * sp + 110) / 2;
  return Array.from({ length: s.sata }, (_, i) => R(east - 390, sy0 + i * sp, 300, 110));
}

/**
 * The I/O controller sits west of the chipset, level with the last four of its west legs (a straight link of four lanes).
 */
export function ioController(s: Spec): Rect {
  const sioLegs = pins.legsFrom(s.chip, 'w', { first: s.west.sio, k: 4 });
  return R(s.chip.x - 520, sioLegs.reduce((a, p) => a + p[1], 0) / 4 - 75, 150, 150);
}

/** The CR2032 under the chipset (two lanes from its south legs to the cell's top, two to the vertical clear-CMOS jumper beside it). */
export function cell(s: Spec): Rect {
  const br = must([95, 105, 145, 120][s.tier], 'cell radius'),
    bcx = s.chip.x + s.chip.w * 0.75,
    bcy = s.chip.y + s.chip.h + 8 + 58 + br;
  return R(bcx - br, bcy - br, 2 * br, 2 * br);
}

/** The headers of the bottom row a tier fits, from east to west. */
function bottomRow(tier: number): Omit<HeaderGeo, 'x' | 'y'>[] {
  return [
    { name: 'SYS_FAN', cols: 4, rows: 1 },
    { name: 'USB_2', cols: 5, rows: 2 },
    { name: 'F_PANEL', cols: 5, rows: 2 },
    ...(tier >= 3 ? [{ name: 'SYS_FAN2', cols: 4, rows: 1 }] : []),
    ...(tier >= 2
      ? [
          { name: 'USB_3', cols: 5, rows: 2 },
          { name: 'TPM', cols: 7, rows: 2, key: [6, 0] as [number, number] },
        ]
      : []),
    ...(tier >= 3 ? [{ name: 'ARGB', cols: 3, rows: 1 }] : []),
  ];
}

/** The length of a row of `cols` header pins. */
const headerLen = (cols: number): number => cols * 52 + 24;

/** The parts the headers stand against. */
interface HeaderAnchors {
  sio: Rect;
  bat: Rect;
  hdrY: number;
  pwm: Rect;
  dpwm: Rect;
  ramFanX: number;
}

/**
 * Every pin header of a board. The bottom row stands west of the I/O controller, the last of them 50 from it and 40 apart (the top board then
 * keeps its RGB lane clear of the south-west hole), and a trunk below the row serves them all.
 */
export function headers(s: Spec, { sio, bat, hdrY, pwm, dpwm, ramFanX }: HeaderAnchors): HeaderGeo[] {
  let hx = sio.x - 50;
  const row: HeaderGeo[] = bottomRow(s.tier).map((h) => {
    hx -= headerLen(h.cols);
    const placed = Object.assign(h, { x: hx, y: hdrY });
    hx -= 40;
    return placed;
  });
  const br = bat.w / 2,
    bcx = bat.x + br,
    bcy = bat.y + br;
  return [
    ...row,
    { name: 'CLR_CMOS', x: s.tier >= 3 ? bcx + br + 74 : bcx - br - 150, y: bcy - 62, cols: 1, rows: 3 },
    // the CPU fan's header south of the I/O hub (four lanes from the hub's south legs; the cooler's cable comes to it)
    { name: 'CPU_FAN', x: HUB.x + 90, y: 320, cols: 4, rows: 1 },
    // the heatsink fans' headers, each a vertical row beside its controller on the side away from its phases (four lanes from the controller's legs
    // on that side), clear of the fan over its sink: the sinks' fan cables come to them
    // (the top board's controller stands further north: its header drops 100, so it and its printed name clear the mounting hole north-west of it)
    {
      name: 'VRM_FAN',
      x: pwm.x - 250,
      y: pwm.y + 105 - headerLen(4) / 2 + (s.tier >= 3 ? 100 : 0),
      cols: 1,
      rows: 4,
    },
    { name: 'RAM_FAN', x: ramFanX, y: dpwm.y + 105 - headerLen(4) / 2, cols: 1, rows: 4 },
  ];
}
