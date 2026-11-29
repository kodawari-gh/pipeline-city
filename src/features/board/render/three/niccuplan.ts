// Where a network card's packages and ports stand before its copper is routed (niccopper.ts): mm from the board's west end and the slot's line.
import type * as layoutTypes from '../layout/layout';
import { tabLen } from './pcie';
import { jacksOf, MM, NIC_LANES, pinShift } from './niccuspec';
import type { CopperFrame, CopperTab } from './niccutypes';

/** A controller (mm): its package's side, its sink's (0: none), and where its west edge sits. */
interface Controller {
  chip: number;
  sink: number;
  x: number;
  y: number;
}
const GBE: Controller = { chip: 9, sink: 0, x: 34.55, y: 11 };
const CTRL: Record<string, Controller> = {
  'nic-gbe': GBE,
  'nic-10g': { chip: 25, sink: 40, x: 33.17, y: 16.5 },
  'nic-40g': { chip: 25, sink: 45, x: 42.5, y: 16.5 },
};

/** The controller (a QFN, or a BGA under its sink), then the flash's and the regulator's centres and the cans' column east of it. */
interface ChipPlan {
  chip: layoutTypes.Rect;
  qfn: boolean;
  sink: layoutTypes.Rect | null;
  xF: number;
  yF: number;
  xR: number;
  yR: number;
  pcx: number;
}
export interface NicPlan extends ChipPlan {
  /** The board's length and height; the finger tab's bracket end and length. */
  L: number;
  H: number;
  tx: number;
  tl: number;
  lanes: number;
  /** The ports' edges and their pin frames (a wider cage centres its pins). */
  edges: number[];
  jys: number[];
  /** The crystal's centre line (it stands south of the last port) and its rect. */
  cyX: number;
  crystal: layoutTypes.Rect;
}

function chipPlan(visual: string): ChipPlan {
  const c = CTRL[visual] ?? GBE,
    qfn = c.sink === 0,
    chip = { x: c.x, y: c.y, w: c.chip, h: c.chip };
  const sink = qfn
    ? null
    : { x: chip.x + chip.w / 2 - c.sink / 2, y: chip.y + chip.h / 2 - c.sink / 2, w: c.sink, h: c.sink };
  const east = sink === null ? chip.x + chip.w + 3.5 : sink.x + sink.w;
  const xF = east + 5.5,
    xR = xF;
  return {
    chip,
    qfn,
    sink,
    xF,
    yF: qfn ? chip.y + chip.h / 2 : 23,
    xR,
    yR: qfn ? 27 : 35,
    pcx: xR + 11,
  };
}

export function nicPlan(visual: string, f: CopperFrame, tab: CopperTab): NicPlan {
  const want = NIC_LANES[visual] ?? 1,
    lanes = [8, 4, 1].find((n) => n <= want && tabLen(n) <= tab.w + 1e-6) ?? 1;
  const edges = jacksOf(visual, 0).map((y) => y / MM),
    jys = edges.map((y) => y + pinShift(visual) / MM),
    cyX = jys.length > 1 ? 47 : 25;
  return {
    ...chipPlan(visual),
    L: (f.x1 - f.x0) / MM,
    H: (f.end - f.y0) / MM,
    tx: (tab.x - f.x0) / MM,
    tl: tab.w / MM,
    lanes,
    edges,
    jys,
    cyX,
    crystal: { x: 15.25, y: cyX - 1.6, w: 2.5, h: 3.2 },
  };
}
