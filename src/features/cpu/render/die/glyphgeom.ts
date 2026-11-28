import type { Block, BlockKind, Pt, Rect } from '../core/cpuplan';
import { clean, intoPin, outOfPin } from './wiring';

// The geometry of the symbols drawn inside blocks (blockart.ts) that the wires need to know: where a symbol's pins are, so a link can run into the
// symbol (the A and B of an ALU, the +4 / branch / interrupt inputs of the next-PC multiplexer) instead of stopping at the block's edge
// (docs/DIE.md "Pins"). Pure, no drawing. blockart.ts draws the symbols with the same numbers: change them together (blockart.test.ts checks it).

/** The kinds drawn as symbols (the others keep their cell arrays). */
const GLYPH_KINDS: ReadonlySet<BlockKind> = new Set<BlockKind>([
  'pc',
  'pcadd',
  'nextpc',
  'fetch',
  'imm',
  'decode',
  'alu',
  'mul',
  'lsu',
  'wb',
  'branch',
  'hazard',
  'forward',
  'bundle',
  'mmio',
  'latch',
]);

/** Whether a block is drawn as a symbol (the dispatch stage is a queue by kind but a set of lanes by look). */
const isGlyph = (b: Block): boolean => GLYPH_KINDS.has(b.kind) || b.id === 'disp';
/** The lanes a dispatch stage passes at once ("4 a cycle"). */
export const laneCount = (b: Pick<Block, 'sub'>): number => Number(/^(?<lanes>\d+)/u.exec(b.sub ?? '')?.[1] ?? 2);
/** The number of words a fetch block reads at once ("FETCH × 4"). */
export const fetchWidth = (b: Pick<Block, 'label'>): number => Number(/×\s*(?<words>\d+)/u.exec(b.label)?.[1] ?? 1);

/** A narrow tall block (a queue, a latch) carries its name rotated along its left side. */
export const isTall = (b: { kind: string; rect: Rect; label: string }): boolean => {
  const r = b.rect;
  return (
    b.kind === 'latch' ||
    (r.w < 56 && r.h > r.w * 2.2) ||
    (r.w <= 110 && r.h >= r.w * 2.4 && b.label.length * 8.5 > r.w - 14)
  );
};

/** A decoder in a narrow column (the two lanes of the 2-wide die) draws its word standing up. */
export const isVertical = (b: { kind: string; rect: Rect; label: string }): boolean => b.kind === 'decode' && isTall(b);
/** Whether a block draws a symbol: the symbol kinds, except the narrow ones (a queue, a latch), and the decoder in a column. */
export const hasSymbol = (b: Block): boolean => isGlyph(b) && (!isTall(b) || isVertical(b) || b.kind === 'latch');

/** The drawing area of a block's symbol: the box under the name (the same as its cell grid's). */
export function glyphArea(b: Block): Rect | null {
  const r = b.rect;
  if (b.kind === 'latch') {
    const a = { x: r.x + 4, y: r.y + 8, w: 12, h: r.h - 16 };
    return a.h > 20 ? a : null;
  }
  if (isVertical(b)) {
    const a = { x: r.x + 24, y: r.y + 8, w: r.w - 30, h: r.h - 16 };
    return a.w > 14 && a.h > 40 ? a : null;
  }
  const head = r.h >= 70 ? 44 : r.h * 0.55;
  const a = { x: r.x + 8, y: r.y + head, w: r.w - 16, h: r.y + r.h - 6 - (r.y + head) };
  return a.w > 14 && a.h > 8 ? a : null;
}

/** The rectangles of the pipeline latch's register slots (a column of flip-flops). */
export function latchSlots(a: Rect): Rect[] {
  const n = Math.max(1, Math.floor(a.h / 14));
  return Array.from({ length: n }, (_, k) => ({ x: a.x, y: a.y + k * (a.h / n) + 1.5, w: a.w, h: a.h / n - 3 }));
}

export interface HazardGeom {
  bx: number;
  rd: Rect;
  rs: Rect;
  r: number;
  cx: number;
  cy: number;
  lamp: Rect;
}
export interface ForwardGeom {
  busx: number;
  muxes: { mx: number; my: number; mw: number; mh: number }[];
  xo: number;
}
export interface BundleGeom {
  box: Rect;
  lanes: Rect[];
  xo: number;
}
export interface DeviceGeom {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  upY: number;
  downY: number;
}

/** The geometry of the small control symbols (shared by the drawing, the pins and the live lamps). */
export function hazardGeom(a: Rect): HazardGeom {
  const bx = a.x + 2,
    rd = { x: bx + 6, y: a.y + a.h * 0.12, w: Math.min(30, a.w * 0.2), h: a.h * 0.3 },
    rs = { x: bx + 6, y: a.y + a.h * 0.58, w: rd.w, h: a.h * 0.3 };
  const r = Math.min(a.h * 0.3, 12),
    cx = a.x + a.w * 0.46,
    cy = a.y + a.h / 2;
  const lamp = {
    x: a.x + a.w * 0.66,
    y: cy - Math.min(9, a.h * 0.22),
    w: Math.min(44, a.w * 0.28),
    h: Math.min(18, a.h * 0.44),
  };
  return { bx, rd, rs, r, cx, cy, lamp };
}
export function forwardGeom(a: Rect): ForwardGeom {
  const busx = a.x + a.w * 0.1,
    mx = a.x + a.w * 0.36,
    mw = Math.min(34, a.w * 0.2),
    mh = a.h * 0.42;
  const muxes = [0, 1].map((k) => ({ mx, my: a.y + a.h * (k ? 0.54 : 0.04), mw, mh }));
  return { busx, muxes, xo: mx + mw + 16 };
}
export function bundleGeom(a: Rect): BundleGeom {
  const box = { x: a.x, y: a.y + a.h * 0.2, w: a.w * 0.34, h: a.h * 0.6 };
  const lanes = [0, 1].map((k) => ({
    x: a.x + a.w * 0.52,
    y: a.y + a.h * (k ? 0.58 : 0.06),
    w: a.w * 0.3,
    h: a.h * 0.34,
  }));
  return { box, lanes, xo: a.x + a.w - 6 };
}
export function deviceGeom(a: Rect): DeviceGeom {
  const cx = a.x + a.w * 0.36,
    cy = a.y + a.h / 2,
    rx = Math.min(a.w * 0.2, 34),
    ry = Math.min(a.h * 0.42, 20);
  return { cx, cy, rx, ry, upY: a.y + a.h * 0.2, downY: a.y + a.h * 0.78 };
}

/** The pins of a block's symbol: where each input enters and where the output leaves, in die coordinates. */
export interface Pins {
  ins: Record<string, Pt>;
  out: Pt | null;
}

type PinsOf = (a: Rect, b: Block) => Pins;

/** In at the middle of the left edge, out at the middle of the right one. */
const through: PinsOf = ({ x, y, w, h }) => ({ ins: { in: [x, y + h / 2] }, out: [x + w, y + h / 2] });

const decodePins: PinsOf = ({ x, y, w, h }, b) => {
  const at = isVertical(b) ? y + h * 0.2 : y + Math.min(14, h * 0.4) / 2;
  return { ins: { in: [x, at] }, out: [x + w, at] };
};

/** A multiplexer with three inputs: `at` is where it starts, `mw` its width. */
function muxPins({ y, h }: Rect, { at: mx, mw }: { at: number; mw: number }, names: [string, string, string]): Pins {
  const mh = Math.min(h, 40),
    my = y + (h - mh) / 2;
  const ins = Object.fromEntries(names.map((name, k): [string, Pt] => [name, [mx - 7, my + mh * ((k + 0.5) / 3)]]));
  return { ins, out: [mx + mw + 7, my + mh / 2] };
}

const nextPcPins: PinsOf = (a) =>
  muxPins(a, { at: a.x + a.w * 0.38, mw: Math.min(a.w * 0.35, 46) }, ['+4', 'br', 'irq']);

const writeBackPins: PinsOf = (a) =>
  muxPins(a, { at: a.x + a.w * 0.4, mw: Math.min(a.w * 0.3, 40) }, ['alu', 'mem', 'pc+4']);

const adderPins: PinsOf = ({ x, y, w, h }) => {
  const r = Math.min(h / 2, w / 5, 17),
    cx = x + w / 2,
    cy = y + h / 2;
  return { ins: { in: [cx - r - 7, cy - r * 0.55] }, out: [cx + r + 7, cy] };
};

const aluPins: PinsOf = ({ x, y, w, h }) => {
  const ah = Math.min(h, 56),
    ay = y + (h - ah) / 2,
    aw = Math.min(w * 0.5, 88),
    ax = x + w * 0.2,
    ow = Math.max(0, Math.min(40, x + w - (ax + aw + 8)));
  return { ins: { in: [ax - 18, ay + ah / 2] }, out: [ax + aw + 8 + ow, ay + ah / 2] };
};

const branchPins: PinsOf = ({ x, y, w, h }) => {
  const bh = Math.min(h, 40),
    by = y + (h - bh) / 2,
    bw = Math.min(w * 0.4, 56),
    bx = x + w * 0.25;
  return { ins: { in: [bx - 14, by + bh / 2] }, out: [bx + bw + 32, by + bh / 2] };
};

const hazardPins: PinsOf = (a) => ({ ins: { in: [hazardGeom(a).bx, a.y + a.h / 2] }, out: null });

const forwardPins: PinsOf = (a) => ({
  ins: { in: [forwardGeom(a).busx, a.y + a.h / 2] },
  out: [a.x + a.w, a.y + a.h / 2],
});

const bundlePins: PinsOf = (a) => ({ ins: {}, out: [bundleGeom(a).xo, a.y + a.h / 2] });

const devicePins: PinsOf = (a) => {
  const g = deviceGeom(a);
  return { ins: { in: [a.x, g.cy] }, out: [a.x + a.w, g.downY] };
};

const mulPins: PinsOf = ({ x, y, w, h }) => ({
  ins: { in: [x + 2, y + h / 2] },
  out: [x + w * 0.62 + Math.min(60, w * 0.3), y + h / 2],
});

const lsuPins: PinsOf = ({ x, y, w, h }) => {
  const r = Math.min(h / 2.4, 14),
    cx = x + r + 10;
  return { ins: { in: [cx - r - 12, y + h / 2] }, out: [x + w, y + h / 2] };
};

/** The pins by kind of symbol (a latch has none). */
const PINS: Partial<Record<BlockKind, PinsOf>> = {
  pc: through,
  fetch: through,
  imm: through,
  decode: decodePins,
  nextpc: nextPcPins,
  wb: writeBackPins,
  pcadd: adderPins,
  alu: aluPins,
  branch: branchPins,
  hazard: hazardPins,
  forward: forwardPins,
  bundle: bundlePins,
  mmio: devicePins,
  mul: mulPins,
  lsu: lsuPins,
};

export function glyphPins(b: Block): Pins | null {
  const a = hasSymbol(b) ? glyphArea(b) : null;
  if (!a) {
    return null;
  }
  const pinsOf = b.id === 'disp' ? through : PINS[b.kind];
  return pinsOf ? pinsOf(a, b) : null;
}

/** Which input of the next-PC multiplexer a link feeds. */
function nextPcInput(linkId: string): string {
  if (linkId.includes('pcadd')) {
    return '+4';
  }
  return linkId.includes('irq') ? 'irq' : 'br';
}

/** The input pin a link enters a symbol at (the next-PC multiplexer has three, write-back three). */
export function inPinFor(b: Block, linkId: string, pins: Pins): Pt | undefined {
  if (b.kind === 'nextpc') {
    return pins.ins[nextPcInput(linkId)];
  }
  if (b.kind === 'wb') {
    return pins.ins[/lsu|l3|mem/u.test(linkId) ? 'mem' : 'alu'];
  }
  return pins.ins['in'] ?? Object.values(pins.ins)[0];
}

/**
 * Run a routed link on into the symbols it joins: out of the output pin of its `from` block, in at the input pin of its `to` block (where those
 * blocks have a symbol). The routed part between the two edges is unchanged.
 */
export function dockLink({ from, to, id }: { from: Block; to: Block; id: string }, pts: Pt[]): Pt[] {
  const [first] = pts,
    last = pts.at(-1);
  if (pts.length < 2 || !first || !last) {
    return pts;
  }
  const pf = glyphPins(from),
    pt = glyphPins(to);
  const head = pf?.out ? outOfPin(from, pf.out, first) : [first];
  const pin = pt ? inPinFor(to, id, pt) : undefined;
  const tail = pin ? intoPin(to, last, pin) : [last];
  return clean([...head, ...pts.slice(1, -1), ...tail]);
}
