// The copper's drawing hand (niccopper.ts): runs, vias, pads and passives onto one sheet (mm), and a QFN's rows of pads.
import type * as layoutTypes from '../layout/layout';
import { chamfer, clean } from './niccugeom';
import { MM, PKG, SIG } from './niccuspec';
import type { CopperSheet, PadSpot, Part, Pen, Pt } from './niccutypes';

function padOn(sheet: CopperSheet, id: string, { net, face, x, y, w, h }: PadSpot & { net: string }): Pt {
  sheet.pads.push({ id, net, face, r: { x: x - w / 2, y: y - h / 2, w, h }, c: [x, y] });
  return [x, y];
}

function partOn(sheet: CopperSheet, ref: string, spec: Omit<Part, 'ref'>): [Pt, Pt] {
  const { pkg, face, x, y, turn, nets } = spec,
    [l, w] = PKG[pkg],
    e = l * 0.3,
    k = 2 / MM,
    o = l / 2 - e / 2;
  sheet.parts.push({ ref, ...spec });
  const end = (s: -1 | 1, net: string): Pt => {
    const id = `${ref}.${s < 0 ? 1 : 2}`;
    return turn
      ? padOn(sheet, id, { net, face, x, y: y + s * o, w: w + 2 * k, h: e + 2 * k })
      : padOn(sheet, id, { net, face, x: x + s * o, y, w: e + 2 * k, h: w + 2 * k });
  };
  return [end(-1, nets[0]), end(1, nets[1])];
}

export function newPen(): Pen {
  const sheet: CopperSheet = { traces: [], vias: [], pads: [], holes: [], npth: [], parts: [] };
  const count = { cap: 0, res: 0 };
  const nextRef = (kind: Part['kind']): string => `${kind === 'cap' ? 'C' : 'R'}${++count[kind]}`;
  return {
    sheet,
    nextRef,
    run: (net, pts, { w = SIG, layer = 'top' } = {}) => {
      sheet.traces.push({ net, layer, w, pts: chamfer(clean(pts)) });
    },
    via: (net, x, y) => {
      sheet.vias.push({ net, x, y });
    },
    pad: (id, net, spot) => padOn(sheet, id, { net, ...spot }),
    part: (spec) => partOn(sheet, nextRef(spec.kind), spec),
  };
}

/** Where a QFN's pad or line `k` stands along a side starting at `from` (16 at a 0.5 mm pitch). */
export const qfnAt = (from: number, k: number): number => from + 0.75 + 0.5 * k;

type Side = 'N' | 'S' | 'W' | 'E';
/** A QFN pad `o` along its side, by side. */
const QFN_PAD: Record<Side, (chip: layoutTypes.Rect, o: number) => Omit<PadSpot, 'face'>> = {
  N: (c, o) => ({ x: c.x + o, y: c.y + 0.05, w: 0.25, h: 0.8 }),
  S: (c, o) => ({ x: c.x + o, y: c.y + c.h - 0.05, w: 0.25, h: 0.8 }),
  W: (c, o) => ({ x: c.x + 0.05, y: c.y + o, w: 0.8, h: 0.25 }),
  E: (c, o) => ({ x: c.x + c.w - 0.05, y: c.y + o, w: 0.8, h: 0.25 }),
};

/** A QFN's pads along side `side` (16 at a 0.5 mm pitch, from its north or west end): the given ones on their nets, the rest bare. */
export function qfnSide(pen: Pen, chip: layoutTypes.Rect, { side, on }: { side: Side; on: [number, string][] }): void {
  const nets = new Map(on);
  for (let k = 0; k < 16; k++) {
    const net = nets.get(k) ?? `NC U1.${side}${k}`;
    pen.pad(`U1.${side}${k}`, net, { face: 'top', ...QFN_PAD[side](chip, 0.75 + 0.5 * k) });
  }
}
