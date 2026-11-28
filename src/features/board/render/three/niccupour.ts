// A network card's ground pour's stitching (niccopper.ts): vias round the board's edge and on a grid through the open pour, wherever they clear
// the rest (the parts, the labels, the jacks' footprints, the fiducials, every other net's copper).
import { must } from '../../../../core/render/must';
import type * as layoutTypes from '../layout/layout';
import type { NicPlan } from './niccuplan';
import type { Regulator } from './niccupower';
import { CU, MM, PKG } from './niccuspec';
import type { CopperSheet, Part, Pen, Pt, Trace } from './niccutypes';

/** The board's marked places (mm): the flash, the regulator, the two labels and the fiducials. */
export interface Marks {
  flash: layoutTypes.Rect;
  reg: layoutTypes.Rect;
  label: layoutTypes.Rect;
  serial: layoutTypes.Rect;
  fiducials: Pt[];
}

export function marksOf({ L, H, xF, yF, xR, yR, pcx }: NicPlan): Marks {
  return {
    flash: { x: xF - 1.95, y: yF - 2.45, w: 3.9, h: 4.9 },
    reg: { x: xR - 1.5, y: yR - 1.5, w: 3, h: 3 },
    label: { x: Math.min(pcx + 9, L - 24), y: H - 14, w: 20, h: 6.2 },
    serial: { x: Math.min(pcx + 6, L - 30), y: 8, w: 26, h: 9 },
    fiducials: [
      [L - 3, 2.5],
      [3, H - 3],
    ],
  };
}

/** What the pour's vias keep off besides the copper: the marks, the regulator's parts, and the jacks' footprints (to `jx1`, `jh` across). */
export interface PourAround {
  plan: NicPlan;
  marks: Marks;
  reg: Regulator;
  jx1: number;
  jh: number;
}

function partRect(p: Part): layoutTypes.Rect {
  const [l, w] = PKG[p.pkg],
    sx = p.turn ? w : l,
    sy = p.turn ? l : w;
  return { x: p.x - sx / 2, y: p.y - sy / 2, w: sx, h: sy };
}

function keepOuts(parts: Part[], { plan, marks, reg, jx1, jh }: PourAround): layoutTypes.Rect[] {
  return [
    plan.sink ?? plan.chip,
    plan.crystal,
    marks.flash,
    marks.reg,
    marks.label,
    marks.serial,
    ...reg.inductors,
    ...reg.cans.map((c) => ({ x: c.x - c.r, y: c.y - c.r, w: 2 * c.r, h: 2 * c.r })),
    ...plan.edges.map((y) => ({ x: -1, y, w: jx1 + 1, h: jh })),
    ...marks.fiducials.map(([x, y]) => ({ x: x - 1, y: y - 1, w: 2, h: 2 })),
    ...parts.map((p) => partRect(p)),
  ];
}

const VR = CU.via / MM;
/** Whether a gap `g` from copper on `net` leaves a ground via room. */
const ok = (net: string, g: number): boolean => g >= (net === 'GND' ? VR + 0.1 : VR + CU.clear / MM + 0.15);

/** The distance from `p` to the segment `a` to `b`. */
function segD(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    l = dx * dx + dy * dy,
    t = l === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

const clearOfRect = (r: layoutTypes.Rect, [x, y]: Pt): boolean =>
  !(x > r.x - 0.6 && x < r.x + r.w + 0.6 && y > r.y - 0.6 && y < r.y + r.h + 0.6);
const clearOfTrace = (t: Trace, p: Pt): boolean =>
  t.pts.slice(1).every((b, i) => ok(t.net, segD(p, must(t.pts[i], 'trace point'), b) - t.w / 2));
/** The distance from a point to a rect (0 inside it). */
const rectD = (r: layoutTypes.Rect, [x, y]: Pt): number =>
  Math.hypot(Math.max(r.x - x, 0, x - r.x - r.w), Math.max(r.y - y, 0, y - r.y - r.h));
const dist = (a: { x: number; y: number }, [x, y]: Pt): number => Math.hypot(a.x - x, a.y - y);

/** Whether a ground via at `p` clears every pad, run, via and hole. */
function clearOfCopper(sheet: CopperSheet, p: Pt): boolean {
  return (
    sheet.traces.every((t) => clearOfTrace(t, p)) &&
    sheet.pads.every((q) => ok(q.net, rectD(q.r, p))) &&
    sheet.vias.every((v) => ok(v.net, dist(v, p) - VR)) &&
    sheet.holes.every((h) => ok(h.net, dist(h, p) - h.ring)) &&
    sheet.npth.every((h) => dist(h, p) - h.r >= VR + 0.5)
  );
}

/** The spots a stitching via may stand at: round the board's edge, then a staggered grid. */
function spots({ L, H }: NicPlan): Pt[] {
  const out: Pt[] = [];
  for (let x = 2; x <= L - 2; x += 4) {
    out.push([x, 1.2], [x, H - 1.2]);
  }
  for (let y = 5.2; y <= H - 5; y += 4) {
    out.push([1.2, y], [L - 1.2, y]);
  }
  for (let y = 8, k = 0; y <= H - 6; y += 8, k++) {
    for (let x = 8 + (k % 2) * 5; x <= L - 6; x += 10) {
      out.push([x, y]);
    }
  }
  return out;
}

export function stitchGround(pen: Pen, around: PourAround): void {
  const keep = keepOuts(pen.sheet.parts, around);
  for (const p of spots(around.plan)) {
    if (keep.every((r) => clearOfRect(r, p)) && clearOfCopper(pen.sheet, p)) {
      pen.via('GND', p[0], p[1]);
    }
  }
}
