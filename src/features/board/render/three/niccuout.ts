// A network card's routed copper from mm on its board to layout units (niccopper.ts), with the board's outline.
import type * as layoutTypes from '../layout/layout';
import { KEY, TAB } from './pcie';
import type { NicPlan } from './niccuplan';
import type { Regulator } from './niccupower';
import type { Marks } from './niccupour';
import { MM } from './niccuspec';
import type { CopperFrame, CopperSheet, CopperTab, NicCopper, NicPlaces, Pad, Pt } from './niccutypes';

/** The routed copper and its places, and the card they belong to. */
export interface Routed {
  visual: string;
  f: CopperFrame;
  tab: CopperTab;
  plan: NicPlan;
  marks: Marks;
  reg: Regulator;
}

/** The maps from mm to layout units on a card's frame. */
interface Units {
  X: (x: number) => number;
  Y: (y: number) => number;
  pt: (p: Pt) => Pt;
  rect: (r: layoutTypes.Rect) => layoutTypes.Rect;
}

function unitsOf(f: CopperFrame): Units {
  const X = (x: number): number => f.x0 + x * MM,
    Y = (y: number): number => f.y0 + y * MM;
  return {
    X,
    Y,
    pt: (p) => [X(p[0]), Y(p[1])],
    rect: (r) => ({ x: X(r.x), y: Y(r.y), w: r.w * MM, h: r.h * MM }),
  };
}

const padOut = (u: Units, q: Pad): Pad => ({ ...q, r: u.rect(q.r), c: u.pt(q.c) });

/** The records with their places in layout units. */
function sheetOut(u: Units, s: CopperSheet): CopperSheet {
  const moved = <T extends { x: number; y: number }>(q: T): T => ({ ...q, x: u.X(q.x), y: u.Y(q.y) });
  return {
    traces: s.traces.map(({ net, layer, w, pts }) => ({ net, layer, w: w * MM, pts: pts.map((p) => u.pt(p)) })),
    vias: s.vias.map((v) => moved(v)),
    pads: s.pads.map((q) => padOut(u, q)),
    holes: s.holes.map((h) => Object.assign(moved(h), { ring: h.ring * MM, drill: h.drill * MM })),
    npth: s.npth.map((h) => Object.assign(moved(h), { r: h.r * MM })),
    parts: s.parts.map((q) => moved(q)),
  };
}

function placesOut(u: Units, { plan, marks, reg }: Routed): NicPlaces {
  return {
    chip: u.rect(plan.chip),
    qfn: plan.qfn,
    sink: plan.sink === null ? null : u.rect(plan.sink),
    crystal: u.rect(plan.crystal),
    flash: u.rect(marks.flash),
    reg: u.rect(marks.reg),
    inductors: reg.inductors.map((r) => u.rect(r)),
    cans: reg.cans.map(({ ref, x, y, r }) => ({ ref, x: u.X(x), y: u.Y(y), r: r * MM })),
    label: u.rect(marks.label),
    serial: u.rect(marks.serial),
  };
}

/** The board's outline (mm): the PCB with its finger tab, split by the key. */
function outlineOf({ L, H, tx, tl }: NicPlan): Pt[] {
  const tabH = TAB / MM,
    ka = tx + KEY.at / MM,
    kb = ka + KEY.w / MM;
  return [
    [0, 0],
    [tx, 0],
    [tx, -tabH],
    [ka, -tabH],
    [ka, 0],
    [kb, 0],
    [kb, -tabH],
    [tx + tl, -tabH],
    [tx + tl, 0],
    [L, 0],
    [L, H],
    [0, H],
  ];
}

export function layoutCopper(sheet: CopperSheet, routed: Routed): NicCopper {
  const { visual, f, tab, plan, marks } = routed,
    u = unitsOf(f);
  return {
    ...sheetOut(u, sheet),
    fiducials: marks.fiducials.map((p) => u.pt(p)),
    outline: outlineOf(plan).map((p) => u.pt(p)),
    tab,
    key: `${visual}:x${plan.lanes}:${Math.round(tab.x - f.x0)}:${Math.round(tab.w)}`,
    at: placesOut(u, routed),
    lanes: plan.lanes,
  };
}
