// The face of a memory stick's PCB (docs/render/three.md "memory sticks"): the solder mask, the gold fingers down the bottom edge and the copper that runs from each finger up to
// the chip it feeds. A stick is a ladder of short runs, as a real one is: every finger rises, jogs at 45 degrees to close to its chip's ball columns, and goes on up to the pad under the chip. The fingers of the
// gap between the two chip groups feed the stick's own small parts (the SPD, the power chip, the ECC or register chip); a finger no chip takes ends in a via. Along the top edge the clock and command
// pairs run the stick's length and drop into the gaps between the chips. Pure geometry here (`ramRoutes`, in the PCB's own frame: u along the stick from its south end, v up from its bottom edge); the paint is `ramFace` (rampaint3d.ts).
import { paintLow, shareTex } from '@/core/render/three/geometry';
import { sheetCut } from '@/core/render/three/detail';
import type { Texture } from 'three';
import { paintFace } from './rampaint3d';

export type Pt = readonly [number, number];
/** A part's footprint on the face (PCB frame): the chips, and the small parts of the gap. */
export interface Foot {
  u0: number;
  u1: number;
  v0: number;
  v1: number;
  kind: 'dram' | 'reg' | 'pmic' | 'spd';
}

export interface FaceIn {
  /** The PCB's length and height (units), the key notch's place along it, how many fingers, and the depth the socket hides of the fingers. */
  L: number;
  H: number;
  notchU: number;
  pins: number;
  sink: number;
  foot: readonly Foot[];
}

export interface Routes {
  /** The runs and the pads that end them (circle centres), the vias, the fingers' centres along the stick. */
  lines: Pt[][];
  pads: Pt[];
  vias: Pt[];
  fingers: number[];
}

/** The side margin of the finger row, the gap at the key (units). */
const FINGER_MARGIN = 54,
  KEY_GAP = 24;

/** The fingers' centres along the stick: `pins` of them at an even pitch, a gap where the key notch is. */
export function fingerCentres(L: number, notchU: number, pins: number): number[] {
  const pitch = (L - 2 * FINGER_MARGIN - KEY_GAP) / pins,
    out: number[] = [];
  for (let k = 0, u = FINGER_MARGIN; k < pins; k++, u += pitch) {
    if (Math.abs(u + pitch / 2 - notchU) < 12) {
      u += KEY_GAP;
    }
    out.push(u + pitch / 2);
  }
  return out;
}

/** Where the runs start (over the fingers' tops), and where the 45-degree jogs start. */
const V_START = 98,
  V_JOG = 140;
/** A run's pad ends this far under the part. */
const PAD_UNDER = 7;

/** How many fingers a small part takes, by kind (the rest of the gap's fingers feed the register chip, or end in vias). */
const TAKES: Record<Foot['kind'], number> = { spd: 3, pmic: 6, reg: 40, dram: 40 };
/** The order in which the parts take their fingers. */
const FIRST: Record<Foot['kind'], number> = { spd: 0, pmic: 1, reg: 2, dram: 3 };

const mid = (f: Foot): number => (f.u0 + f.u1) / 2;

/** Which part takes each finger (-1: none). The small parts and the register chip take the fingers nearest them first, then each chip takes the fingers nearest to it. */
function claimFingers(fingers: readonly number[], foot: readonly Foot[]): number[] {
  const owner = new Array<number>(fingers.length).fill(-1);
  const order = [...foot.entries()].toSorted(([, p], [, q]) => FIRST[p.kind] - FIRST[q.kind]);
  for (const [i, f] of order) {
    const reach = f.kind === 'dram' ? 140 : (f.u1 - f.u0) / 2 + 10,
      free: { k: number; d: number }[] = [];
    for (const [k, u] of fingers.entries()) {
      const d = Math.abs(u - mid(f));
      if (owner[k] === -1 && d <= reach) {
        free.push({ k, d });
      }
    }
    for (const x of free.toSorted((p, q) => p.d - q.d).slice(0, TAKES[f.kind])) {
      owner[x.k] = i;
    }
  }
  return owner;
}

/** One run from the finger at `u` to its pad at `t` under the part, with a length-matching `serpentine` where it asks for one and there is room. */
function run(u: number, end: { t: number; v: number }, serpentine: boolean): Pt[] {
  const { t, v } = end,
    ad = Math.abs(t - u);
  const pts: Pt[] =
    ad < 0.5
      ? [
          [u, V_START],
          [u, v],
        ]
      : [
          [u, V_START],
          [u, V_JOG],
          [t, V_JOG + ad],
          [t, v],
        ];
  if (serpentine && v - 60 > V_JOG + ad + 70) {
    const y = V_JOG + ad + 40;
    pts.splice(
      pts.length - 1,
      0,
      [t, y],
      [t + 4, y + 4],
      [t + 4, y + 16],
      [t - 4, y + 20],
      [t - 4, y + 32],
      [t, y + 36],
    );
  }
  return pts;
}

/** The runs of one part from its fingers `mine`, spread under it, each with its pad. */
function partRuns(r: Routes, f: Foot, mine: readonly number[]): void {
  const n = mine.length,
    w = f.u1 - f.u0,
    span = Math.min(w * 0.84, Math.max(0, n - 1) * 11),
    c = mid(f),
    step = n > 1 ? span / (n - 1) : 0;
  const v = f.v0 - PAD_UNDER;
  for (const [j, u] of mine.entries()) {
    const t = c + (j - (n - 1) / 2) * step;
    // a length-matching serpentine on some lines of a chip (the runs are not all one length)
    r.lines.push(run(u, { t, v }, f.kind === 'dram' && j % 5 === 2));
    r.pads.push([t, v]);
  }
}

export function ramRoutes(a: FaceIn): Routes {
  const fingers = fingerCentres(a.L, a.notchU, a.pins),
    owner = claimFingers(fingers, a.foot);
  const r: Routes = { lines: [], pads: [], vias: [], fingers };
  for (const [i, f] of a.foot.entries()) {
    const mine = fingers.filter((_, k) => owner[k] === i);
    if (mine.length > 0) {
      partRuns(r, f, mine);
    }
  }
  // a finger that no part took ends in a via just over its dog-leg
  for (const [k, u] of fingers.entries()) {
    if (owner[k] === -1) {
      r.lines.push([
        [u, V_START],
        [u, V_START + 14],
      ]);
      r.vias.push([u, V_START + 14]);
    }
  }
  return r;
}

const cache = new Map<string, Texture | null>();

/**
 * The PCB's face: `color` the solder mask, the copper of `ramRoutes` under it (a shade lighter, a dark edge under each run), the footprints' silkscreen rims, a clock and command pair along the top
 * edge that drop into the gaps between the chips, test pads, the finger row at the bottom with the key's gap, and `marks` (the stick's model and rank) printed in silk.
 */
export function ramFace(color: string, a: FaceIn, marks: readonly string[]): Texture | null {
  const W = 2048,
    H = Math.round((W * a.H) / a.L);
  const parts = a.foot.map((f) => `${f.kind}${f.u0 | 0},${f.v0 | 0}`).join(';'),
    cut = sheetCut(W, H);
  const key = `${color}|${a.L}|${a.notchU}|${a.pins}|${parts}|${marks.join('/')}|${cut}`;
  if (cache.has(key)) {
    return cache.get(key)!;
  }
  const r = ramRoutes(a),
    pitch = (a.L - 2 * FINGER_MARGIN - KEY_GAP) / a.pins;
  const t = paintLow({ w: W, h: H }, (c) => paintFace(c, { W, H }, { color, a, r, pitch, marks }));
  if (t) {
    t.repeat.set(1 / a.L, 1 / a.H);
  }
  cache.set(key, shareTex(t));
  return t;
}
