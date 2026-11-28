// The coolant's way through the machine as straight runs (docs/render/air.md "The water"): from the pump's cold plate up the hot hose to the radiator, in along
// the near tank, through the lanes of the core to the far tank, back along the other lanes to the near tank's other port, down the cold hose to the pump. Each
// run carries the loop coordinate `s` (length along the loop) at both its ends, so one function (`waterAt`) says how hot the water is anywhere on it: the
// water is hot from the plate to the core, cools along its lanes, is cold from the core back to the plate and heats again across the plate.
// Pure: no Three, so a test builds the net from the real hoses and the radiator's flow (`radiatorFlow`).
import { must } from '@/core/render/must';
import type { V3 } from './grid';

/** One straight run of the water: its two ends, the loop coordinate at each, its radius, and a phase that keeps parallel lanes from pulsing in step. */
interface WaterRun {
  a: V3;
  b: V3;
  sa: number;
  sb: number;
  r: number;
  ph: number;
}

export interface WaterNet {
  runs: WaterRun[];
  /** Where the water's temperature changes: loop coordinates (rising) and, at each, the share of the way from the cold side (0) to the hot (1). */
  stops: number[];
  level: number[];
  /** The loop's length. */
  length: number;
}

/** What the net needs of the radiator (`radiatorFlow` of cooler3d.ts): its tubes' ends, its two ports, the way a fitting points, and the core's half thickness. */
export interface WaterRad {
  tubes: readonly { a: V3; b: V3 }[];
  ports: readonly V3[];
  inward: V3;
  reach: number;
  half: number;
}

/** What it needs of the pump: where its ports are north of its middle, and the depth of its cold plate (world). */
export interface WaterBlock {
  portY: number;
  plate: number;
}

/** The radii of the water (world units): in a hose (its sleeve is 140), in a lane of the core, in a tank, in the pump. */
export const WATER_R = { hose: 100, lane: 120, tank: 90, block: 95 } as const;

/** How many straight runs each span of a hose's line is cut into: a bend of the hose turns by a few degrees at each joint, so the strips meet without a notch. */
const HOSE_CUTS = 8;

const dist = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const copy = (p: V3): V3 => [p[0], p[1], p[2]];

/** A line of points smoothed: each span cut into `per` pieces along a Catmull-Rom curve through them (the ends stay put). */
export function smooth(pts: readonly V3[], per = 3): V3[] {
  if (pts.length < 3) {
    return pts.map((p) => copy(p));
  }
  const at = (i: number): V3 => must(pts[Math.max(0, Math.min(pts.length - 1, i))], 'hose point'),
    out: V3[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = at(i - 1),
      p1 = at(i),
      p2 = at(i + 1),
      p3 = at(i + 2);
    for (let k = 0; k < per; k++) {
      const t = k / per,
        t2 = t * t,
        t3 = t2 * t,
        c = (j: 0 | 1 | 2): number =>
          0.5 *
          (2 * p1[j] +
            (p2[j] - p0[j]) * t +
            (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 +
            (3 * p1[j] - p0[j] - 3 * p2[j] + p3[j]) * t3);
      out.push([c(0), c(1), c(2)]);
    }
  }
  const end = must(pts.at(-1), 'hose end');
  out.push(copy(end));
  return out;
}

/** The depths where the lanes of a group run (spread over its tubes' depths), and the middle of the group. */
function lanesOf(tubes: readonly { a: V3 }[]): { zs: number[]; lo: number; hi: number; mid: number } {
  const z = tubes.map((t) => t.a[2]),
    lo = Math.min(...z),
    hi = Math.max(...z),
    mid = (lo + hi) / 2;
  return { zs: [lo + (hi - lo) * 0.12, mid, lo + (hi - lo) * 0.88], lo, hi, mid };
}

/** The net as it grows: its runs and the knots of its temperature. */
class NetBuild {
  readonly runs: WaterRun[] = [];
  readonly stops: number[] = [];
  readonly level: number[] = [];

  knot(s: number, l: number): void {
    this.stops.push(s);
    this.level.push(l);
  }

  /** A run along `pts` from the loop coordinate `s0`; returns the coordinate at its end. */
  run(pts: readonly V3[], s0: number, look: { r: number; ph?: number }): number {
    const { r, ph = 0 } = look;
    let s = s0;
    for (let i = 1; i < pts.length; i++) {
      const a = must(pts[i - 1], 'run start'),
        b = must(pts[i], 'run end'),
        d = dist(a, b);
      if (d < 1) {
        continue;
      }
      this.runs.push({ a: copy(a), b: copy(b), sa: s, sb: s + d, r, ph });
      s += d;
    }
    return s;
  }
}

/**
 * The water's net from the two hoses (each from the pump's end to the radiator's, the hot one first) and the radiator's flow. The water goes in along one half
 * of the core, a half of its thickness inboard of the middle plane, turns in the far tank and comes back along the other half, outboard (seen from the glass
 * the lanes lie edge on, one over another: set apart across the core, the heat the water gives up shows along it). Null: not a loop.
 */
export function waterNet(
  hoses: readonly (readonly V3[])[],
  rad: WaterRad | null | undefined,
  block: WaterBlock,
): WaterNet | null {
  const [hot, cold] = hoses;
  if (!hot || !cold || hot.length < 2 || cold.length < 2 || !rad || rad.tubes.length === 0 || rad.ports.length < 2) {
    return null;
  }
  const net = new NetBuild();
  let s = pumpWay(net, { c0: must(cold[0], 'cold hose'), h0: must(hot[0], 'hot hose') }, block);
  // the hot hose to the radiator
  const hotLine = smooth(hot, HOSE_CUTS),
    coldLine = smooth(cold.toReversed(), HOSE_CUTS);
  s = net.run(hotLine, s, { r: WATER_R.hose });
  const core = coreOf(rad);
  const turned = inPass(net, core, { from: must(hotLine.at(-1), 'hot line end'), s });
  s = outPass(net, core, { to: must(coldLine[0], 'cold line start'), s: turned });
  s = net.run(coldLine, s, { r: WATER_R.hose });
  net.knot(s, 0);
  return { runs: net.runs, stops: net.stops, level: net.level, length: s };
}

/** The pump: in at the cold port, down to the plate, across it (the water takes the processor's heat there), up and out at the hot port. */
function pumpWay(net: NetBuild, ends: { c0: V3; h0: V3 }, block: WaterBlock): number {
  const { c0, h0 } = ends,
    look = { r: WATER_R.block };
  const pc: V3 = [c0[0], block.portY, c0[2]],
    ph: V3 = [h0[0], block.portY, h0[2]],
    qc: V3 = [c0[0], 0, block.plate],
    qh: V3 = [h0[0], 0, block.plate];
  net.knot(0, 0);
  let s = net.run([c0, pc, qc], 0, look);
  net.knot(s, 0);
  s = net.run([qc, qh], s, look);
  net.knot(s, 1);
  return net.run([qh, ph, h0], s, look);
}

/** The radiator as the water goes through it: the lanes in and out, and the points of the near and far tanks at a depth. */
function coreOf(rad: WaterRad) {
  // the tubes in the near half of its depth take the water in, the others bring it back
  const { tubes, ports, inward, half } = rad,
    zm = (must(ports[0], 'near port')[2] + must(ports[1], 'far port')[2]) / 2;
  let ins = tubes.filter((t) => t.a[2] < zm),
    outs = tubes.filter((t) => t.a[2] >= zm);
  if (ins.length === 0 || outs.length === 0) {
    const k = Math.max(1, Math.min(tubes.length - 1, Math.floor(tubes.length / 2)));
    ins = tubes.slice(0, k);
    outs = tubes.length > 1 ? tubes.slice(k) : [...tubes];
  }
  const off = half * 0.5,
    { a: A, b: B } = must(tubes[0], 'radiator tube');
  const place =
    (p: V3, side: 1 | -1) =>
    (z: number): V3 => [p[0] + inward[0] * off * side, p[1] + inward[1] * off * side, z];
  const nIn = place(A, 1),
    fIn = place(B, 1);
  return {
    zi: lanesOf(ins),
    zo: lanesOf(outs),
    nIn,
    fIn,
    nOut: place(A, -1),
    fOut: place(B, -1),
    reach: dist(nIn(0), fIn(0)),
  };
}

/** In at the near tank's middle, along the first lanes, and across the far tank; returns the coordinate where the other lanes' tank begins. */
function inPass(net: NetBuild, core: ReturnType<typeof coreOf>, start: { from: V3; s: number }): number {
  const { zi, zo, nIn, fIn, fOut, reach } = core,
    tank = { r: WATER_R.tank },
    hi = (zi.hi - zi.lo) / 2;
  // spread along the near tank to the lanes
  const s = net.run([start.from, nIn(zi.mid)], start.s, tank);
  net.run([nIn(zi.mid), nIn(zi.lo)], s, tank);
  net.run([nIn(zi.mid), nIn(zi.hi)], s, tank);
  const s1 = s + hi;
  net.knot(s1, 1);
  for (const [k, z] of zi.zs.entries()) {
    net.run([nIn(z), fIn(z)], s1, { r: WATER_R.lane, ph: 0.31 * k });
  }
  // the far tank: the lanes' water gathers, turns across the core and spreads to the other lanes
  const s2 = s1 + reach;
  net.knot(s2, 0.5);
  net.run([fIn(zi.lo), fIn(zi.mid)], s2, tank);
  net.run([fIn(zi.hi), fIn(zi.mid)], s2, tank);
  return net.run([fIn(zi.mid), fOut(zo.mid)], s2 + hi, tank);
}

/** Back along the other lanes and out of the near tank to the cold hose; returns the coordinate where the hose begins. */
function outPass(net: NetBuild, core: ReturnType<typeof coreOf>, end: { to: V3; s: number }): number {
  const { zo, nOut, fOut, reach } = core,
    tank = { r: WATER_R.tank },
    ho = (zo.hi - zo.lo) / 2;
  net.run([fOut(zo.mid), fOut(zo.lo)], end.s, tank);
  net.run([fOut(zo.mid), fOut(zo.hi)], end.s, tank);
  const s4 = end.s + ho;
  net.knot(s4, 0.5);
  for (const [k, z] of zo.zs.entries()) {
    net.run([fOut(z), nOut(z)], s4, { r: WATER_R.lane, ph: 0.31 * k + 0.15 });
  }
  // back at the near tank: it gathers at the other port and leaves by the cold hose
  const s5 = s4 + reach;
  net.knot(s5, 0);
  net.run([nOut(zo.lo), nOut(zo.mid)], s5, tank);
  net.run([nOut(zo.hi), nOut(zo.mid)], s5, tank);
  return net.run([nOut(zo.mid), end.to], s5 + ho, tank);
}

/** The share of the way from cold (0) to hot (1) the water is at loop coordinate `s`. */
export function levelAt(net: Pick<WaterNet, 'stops' | 'level'>, s: number): number {
  const { stops, level } = net,
    n = stops.length;
  if (n === 0) {
    return 0;
  }
  const stopAt = (i: number): number => stops[i] ?? 0,
    levelOf = (i: number): number => level[i] ?? 0;
  if (s <= stopAt(0)) {
    return levelOf(0);
  }
  for (let i = 1; i < n; i++) {
    if (s < stopAt(i)) {
      const share = (s - stopAt(i - 1)) / Math.max(1e-3, stopAt(i) - stopAt(i - 1));
      return levelOf(i - 1) + (levelOf(i) - levelOf(i - 1)) * share;
    }
  }
  return levelOf(n - 1);
}

/** The water's temperature at loop coordinate `s`, C: `hotC` where it leaves the pump, `coldC` where it comes back. */
export function waterAt(
  net: Pick<WaterNet, 'stops' | 'level'>,
  s: number,
  ends: { hotC: number; coldC: number },
): number {
  return ends.coldC + levelAt(net, s) * (ends.hotC - ends.coldC);
}
