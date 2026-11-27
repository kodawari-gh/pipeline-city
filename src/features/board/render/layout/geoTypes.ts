// The shape of a tier's motherboard geometry (`boardlayout.ts` fills it).

import type { Rect } from './base';

interface Pt {
  x: number;
  y: number;
}
/** A pin header; `key`: the pin left out where a plug is keyed (the TPM's 14-1). */
export interface HeaderGeo {
  name: string;
  x: number;
  y: number;
  cols: number;
  rows: number;
  key?: [number, number];
}
export interface DimmGeo {
  rect: Rect;
}
/** A row of small passives (decoupling capacitors, the art's `smd`): `n` parts from the centre (x, y), `dx` and `dy` apart, each `w` by `h`. */
export interface Passives {
  x: number;
  y: number;
  n: number;
  dx: number;
  dy: number;
  w: number;
  h: number;
}
/** The rect a row of passives covers. */
export function passiveRect(p: Passives): Rect {
  const x1 = p.x + (p.n - 1) * p.dx,
    y1 = p.y + (p.n - 1) * p.dy;
  return {
    x: Math.min(p.x, x1) - p.w / 2,
    y: Math.min(p.y, y1) - p.h / 2,
    w: Math.abs(x1 - p.x) + p.w,
    h: Math.abs(y1 - p.y) + p.h,
  };
}

export interface TierGeo {
  tier: number;
  form: string;
  bd: Rect;
  io: Rect;
  /** The chipset (PCH): south-east of the CPU, under it, on the row of the SATA ports. */
  chip: Rect;
  /** The USB hub controller between the CPU's west edge and the rear I/O (the USB lanes run through it). */
  hub: Rect;
  /** USB-A ports the board fits, and whether it has a second display output (the rear I/O draws the rest as bare outlines). */
  usb: number;
  dp: boolean;
  /** The BIOS flash, west of the chipset on a straight SPI link (four lanes from its east legs to the chipset's west legs). */
  bios: Rect;
  /** First leg (index on the chipset's west side) of the lanes to each slot the chipset feeds, of the BIOS and of the I/O controller's link. */
  west: { slots: number[]; bios: number; sio: number };
  /** Each PCIe slot's wiring: its pairs (a real slot's two per lane, so 32 on a x16 connector) and whether the CPU feeds it (x8 and wider; the chipset has the legs for no more than a x4). */
  pcieLinks: { pairs: number; cpu: boolean }[];
  /** x of the DMI column that leaves the CPU's south edge: the middle of the chipset's north side. */
  dmiX: number;
  codec: Rect;
  /** Ethernet PHY next to the jack (boards with ethernet only). */
  phy: Rect | null;
  bat: Rect;
  /** 8-pin CPU power connector (top edge, mouth up) and the 24-pin (east edge, mouth east). */
  cpw: Rect;
  atx: Rect;
  // ---- CPU VRM: a row of phase blocks above the CPU, a PWM controller at its west end ----
  vrm: Rect;
  pwm: Rect;
  vrmPhases: Rect[];
  vrmSink: Rect;
  vrmLed: Pt;
  /** The square of a fan fitted on each regulator's sink (a 40 mm fan in the sink's housing over the fins, blowing down into them). */
  vrmFan: Rect;
  dFan: Rect;
  /** Where the 8-pin's power enters the input rail, and the rail's y. */
  vrmRailY: number;
  // ---- memory VRM: a short row above the DIMM bank, its output rail runs along the pins of the sockets ----
  dvrm: Rect;
  dPhases: Rect[];
  dSink: Rect;
  vdimmY: number;
  dRailY: number;
  dimm: DimmGeo[];
  /** y of each memory lane on the package's east edge and on its stick's pin column, by stick and row. A row's lanes run side by side; the rows spread along the sticks. */
  memFrom: number[][];
  memLand: number[][];
  /** Lanes per stick (`memLanes`). */
  memLanes: number;
  pcie: Rect[];
  /** M.2 connectors, top to bottom (slots m20, m21, ...). */
  m2: Rect[];
  sata: Rect[];
  hex: Rect | null;
  qr: Rect | null;
  /** y of the row of pin headers along the bottom. */
  hdrY: number;
  /** The memory regulator's controller and the side of the phases it stands on (west of them, or east on the top board). */
  dpwm: Rect;
  dpwmWest: boolean;
  /** The I/O controller west of the chipset (its link is four lanes to the chipset's west legs, its header trunk runs west under the row) and every pin header of the board (name, position, size in pins). */
  sio: Rect;
  hdrs: HeaderGeo[];
  /** The reference crystals: the CPU's, south of its socket (pads on its top edge), and the chipset's, north of its legs (pads on its bottom edge). */
  xtalCpu: Rect;
  xtalPch: Rect;
  /** The top board's two-digit debug display under the chipset and its RGB strip along the bottom edge. */
  dbg: Rect | null;
  rgb: Rect | null;
  /** The decoupling: rows of passives by the CPU socket (outside its printed keep-out and the cooler's plate) and by the chipset. */
  passives: Passives[];
  /** Mounting holes. */
  holes: [number, number][];
}
