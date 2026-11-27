// The measures the board geometry's parts share (`boardlayout.ts`).

import type { Rect } from './base';
import type * as pins from './pins';

/** A rect from its position and size. */
// oxlint-disable-next-line eslint/max-params -- x, y, w, h is a rect's own order, written at every placement
export const R = (x: number, y: number, w: number, h: number): Rect => ({ x, y, w, h });

/** The value, which the geometry relies on being there. */
export function must<T>(value: T | undefined, what: string): T {
  if (value === undefined) {
    throw new Error(`board geometry: no ${what}`);
  }
  return value;
}

/** A heatsink fan's side: a 40 mm fan (`fanLen(40)`). */
export const SINK_FAN = 920;
/** The rim of a fan sink's housing round the fan's square (sink3d.ts, sinkArt.ts), and how far a fan's square keeps from its neighbours: the rim and 30 more. */
export const SINK_FAN_RIM = 30;
/** The width of a one-column pin header. */
export const HDR1 = 52 + 24;
/** A memory socket: the stick's width as the 2D lays it flat, and its length (a real DIMM's 133 mm at the board's scale). */
export const DIMM_W0 = 170,
  DIMM_H0 = 2400;

/** West edge of the rear I/O block: flush with the case's rear panel (the wall's outer face), see layout.ts. The board's west edge is 210 east of it. */
export const IO_X = -2810;
/** The board's west edge (every tier's): the rear I/O plate overhangs it into the case's rear wall. */
export const BD_X = IO_X + 210;
/** The USB hub controller between the rear I/O and the CPU, level with the CPU's centre (west of the regulators' controllers and their fan header). */
export const HUB: Rect = R(IO_X + 960, -130, 260, 260);
/** The rear I/O's shield plate (the connectors sit on it with their mouths facing west; the traces arrive at its east edge). */
export const IO_PLATE: Rect = R(IO_X, -2000, 400, 2450);
/** Every connector the rear I/O can carry; a tier fits the first of each kind (the others are drawn as bare outlines). Mouths face west. */
export const IO_PORTS: pins.IoPort[] = [
  { id: 'line-out', kind: 'jack', x: IO_X + 30, y: -1928, w: 200, h: 70, tone: 'st' },
  { id: 'line-in', kind: 'jack', x: IO_X + 30, y: -1850, w: 200, h: 70, tone: 'br' },
  { id: 'mic', kind: 'jack', x: IO_X + 30, y: -1772, w: 200, h: 70, tone: 'ld' },
  { id: 'eth', kind: 'rj45', x: IO_X + 10, y: -1560, w: 170, h: 124 },
  { id: 'hdmi', kind: 'hdmi', x: IO_X, y: -1150, w: 240, h: 120 },
  { id: 'dp', kind: 'dp', x: IO_X, y: -930, w: 240, h: 120 },
  ...[0, 1, 2, 3].map((i): pins.IoPort => ({
    id: `usb${i}`,
    kind: 'usb',
    x: IO_X + 18,
    y: i * 130,
    w: 290,
    h: 108,
    tone: 'alu',
  })),
];
