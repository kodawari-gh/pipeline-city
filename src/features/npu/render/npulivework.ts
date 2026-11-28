import type { Rect } from '../../cpu/render/core/cpuplan';
import { must } from '../../cpu/sim/must';
import { NpuOp } from '@/core/sim/memmap';
import { cellsOfRange, memGeom, postGeom, tilesGeom } from './npugeom';
import type * as npugeomTypes from './npugeom';
import { cellKind, REGION_KINDS } from './npuregions';
import type * as npuregionsTypes from './npuregions';
import { isProduct, wave } from './npushow';
import type * as npushowTypes from './npushow';

// The live layer of the tile registers, the bias and relu stage and card memory (npulive.ts).

type TileGeom = npugeomTypes.TileGeom;
type NpuRegion = npuregionsTypes.NpuRegion;
type LiveDraw = npushowTypes.LiveDraw;

/** A product on show reads tile register `k`. */
const reads = ({ step }: LiveDraw, k: number): boolean =>
  step !== null && (step.op === NpuOp.Matmul || step.op === NpuOp.Macc) && (step.a === k || step.b === k);

/** Tile register `k`: lit when it holds a tile, filling while a load runs, flashing while a product reads it. */
function tileLive(d: LiveDraw, t: TileGeom, k: number): void {
  const { s, out, step } = d,
    K = s.grid,
    using = reads(d, k),
    loading = step !== null && step.op === NpuOp.Load && step.a === k,
    layer = step?.op === NpuOp.Layer,
    held = s.tiles[k] === true;
  if (held) {
    out.lit.push({ rect: t.box, color: 'ld', a: 0.16 });
  }
  let fill = held ? K * K : 0;
  if (step && loading) {
    fill = Math.floor(step.progress * K * K);
  }
  for (const [j, r] of t.cells.entries()) {
    if (j < fill) {
      out.lit.push({ rect: r, color: 'ld', a: loading && j >= fill - K ? 0.95 : 0.5 });
    }
    if (using || (layer && Math.floor(wave(s.ms, j + k, 1.4) * 2) === 1)) {
      out.lit.push({ rect: r, color: 'mul', a: using ? 0.8 : 0.4 });
    }
  }
  if (using || loading) {
    out.lit.push({ rect: t.box, color: using ? 'mul' : 'ld', a: 0.2 + 0.15 * wave(s.ms, k) });
  }
}

export function tilesLive(d: LiveDraw): void {
  for (const [k, t] of tilesGeom(d.a, d.s.grid).entries()) {
    tileLive(d, t, k);
  }
}

export function postLive({ a, s, out, step }: LiveDraw): void {
  if (!step) {
    return;
  }
  const K = s.grid,
    q = postGeom(a, K),
    { op, progress: p } = step;
  if (isProduct(op) && p > 0.55) {
    for (const [k, r] of q.inRow.cells.entries()) {
      if (k / K < (p - 0.55) / 0.45) {
        out.lit.push({ rect: r, color: 'mul', a: 0.6 });
      }
    }
  }
  if (op === NpuOp.Bias) {
    const { cx, cy, r } = q.add;
    out.lit.push(
      { rect: { x: cx - r, y: cy - r, w: 2 * r, h: 2 * r }, color: 'alu', a: 0.8 },
      { rect: q.inRow.box, color: 'alu', a: 0.2 },
    );
  }
  if (op === NpuOp.Relu) {
    out.lit.push({ rect: q.relu, color: 'mul', a: 0.8 });
  }
  if (op === NpuOp.Store || op === NpuOp.Layer) {
    out.lit.push({ rect: q.relu, color: 'mul', a: op === NpuOp.Layer ? 0.4 : 0 });
    for (const [k, r] of q.outRow.cells.entries()) {
      if (k / K < p) {
        out.lit.push({ rect: r, color: 'st', a: 0.7 });
      }
    }
  }
}

/** How strong a cell of the map is: as it is full; a stretch the descriptors name but nothing has filled yet shows faintly. */
function tintAlpha(full: number, kind: NpuRegion['kind'] | null): number {
  if (full > 0) {
    return 0.14 + 0.55 * full;
  }
  return kind === null ? 0 : 0.07;
}

/** Every cell tinted by what lives there. */
function tintsLive({ s, out }: LiveDraw, cells: readonly Rect[]): void {
  for (const [i, r] of cells.entries()) {
    const kind = cellKind(i, s.regions),
      region = REGION_KINDS.find((k) => k.kind === kind),
      a = tintAlpha(s.fill[i] ?? 0, kind);
    if (a > 0) {
      out.lit.push({ rect: r, color: kind === null ? 'mute' : must(region, 'region kind').color, a });
    }
  }
}

/** One access to card memory: its byte range, whether it writes, and how strong it shows. */
interface Access {
  lo: number;
  hi: number;
  store: boolean;
  k: number;
}

/** The cells an access covers, outlined as the RAM sticks do (a read cyan, a write magenta). */
function ring({ s, out }: LiveDraw, cells: readonly Rect[], { lo, hi, store, k }: Access): void {
  const [c0, c1] = cellsOfRange(lo, hi, s.memBytes);
  for (let c = c0; c <= c1; c++) {
    out.lit.push({
      rect: must(cells[c], 'memory cell'),
      color: store ? 'br' : 'alu',
      a: Math.min(1, 0.55 + 0.4 * k),
      ring: true,
    });
  }
}

/** The accesses: the card's own (the step on show) and the CPU's through the window. Returns the bytes read and written, and by whom. */
function accessesLive(d: LiveDraw, cells: readonly Rect[]): { rd: number; wr: number; who: string } {
  const { s, step } = d,
    total = { rd: 0, wr: 0, who: '' };
  if (step) {
    for (const [lo, hi] of step.reads) {
      ring(d, cells, { lo, hi, store: false, k: wave(s.ms, 0) });
      total.rd += hi - lo;
    }
    for (const [lo, hi] of step.writes) {
      ring(d, cells, { lo, hi, store: true, k: wave(s.ms, 1) });
      total.wr += hi - lo;
    }
    total.who = 'card';
  }
  const { touch } = s;
  if (touch && touch.reg < 0 && touch.fresh > 0.05) {
    ring(d, cells, { lo: touch.lo, hi: touch.hi, store: touch.store, k: touch.fresh });
    total[touch.store ? 'wr' : 'rd'] += touch.hi - touch.lo;
    total.who = total.who === '' ? 'cpu' : 'card + cpu';
  }
  return total;
}

export function cardMemLive(d: LiveDraw): void {
  const q = memGeom(d.a, d.s.memBytes);
  tintsLive(d, q.cells);
  const { rd, wr, who } = accessesLive(d, q.cells);
  const label = (n: number, verb: string): string => (n > 0 ? `${who} ${verb} ${n} B` : verb);
  d.out.texts.push(
    { rect: { ...q.rd, x: q.rd.x + 14, w: q.rd.w - 14 }, top: label(rd, 'reads'), small: true, ink: rd > 0, fit: 20 },
    { rect: { ...q.wr, x: q.wr.x + 14, w: q.wr.w - 14 }, top: label(wr, 'writes'), small: true, ink: wr > 0, fit: 20 },
  );
}
