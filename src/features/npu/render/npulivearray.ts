import type { Rect } from '../../cpu/render/core/cpuplan';
import { must } from '../../cpu/sim/must';
import { NpuOp } from '@/core/sim/memmap';
import { arrayGeom } from './npugeom';
import type * as npugeomTypes from './npugeom';
import { isProduct, wavefront } from './npushow';
import type * as npushowTypes from './npushow';

// The live layer of the array (npulive.ts): the wave of a product through the cells, the row-wise steps, and the line under them.

type ArrayGeom = npugeomTypes.ArrayGeom;
type LiveDraw = npushowTypes.LiveDraw;
type NpuStepShow = npushowTypes.NpuStepShow;
type Wave = ReturnType<typeof wavefront>;

/** One cell of the array: where it lights and which one it is (row-major). */
interface Cell {
  r: Rect;
  k: number;
}

/** The sum cell `k` holds after the step on show, and before it. */
const after = ({ s }: LiveDraw, k: number): number => s.acc[k] ?? 0;
const before = ({ s }: LiveDraw, k: number): number => s.prevAcc[k] ?? 0;

/** A cell as the wave of a product passes it; returns the sum it shows. */
function waveCell(d: LiveDraw, q: ArrayGeom, { r, k, op, front }: Cell & { op: number; front: number }): number {
  const { s, out } = d,
    diff = Math.floor(k / s.grid) + (k % s.grid) - front;
  if (Math.abs(diff) < 1.3) {
    out.lit.push(
      { rect: r, color: 'mul', a: 0.9 },
      { rect: must(q.east[k], 'array stub'), color: 'alu', a: 0.95 },
      { rect: must(q.south[k], 'array stub'), color: 'ld', a: 0.95 },
    );
  } else if (diff < 0) {
    out.lit.push({ rect: r, color: 'mul', a: 0.22 });
  }
  // the value changes as the wave passes; before it a cell still holds the sum from before this step
  return op !== NpuOp.Layer && diff + 2 > 0 ? before(d, k) : after(d, k);
}

/** A cell during a relu, a bias or a store, which sweep the array row by row; returns the sum it shows. */
function rowCell(d: LiveDraw, { r, k }: Cell, step: NpuStepShow): number {
  const K = d.s.grid,
    i = Math.floor(k / K),
    at = step.progress * K,
    head = i === Math.floor(at);
  switch (step.op) {
    case NpuOp.Relu: {
      if (i >= at) {
        return before(d, k);
      }
      const clamped = before(d, k) < 0;
      d.out.lit.push({ rect: r, color: clamped ? 'bad' : 'mul', a: clamped ? 0.85 : 0.2 });
      return after(d, k);
    }
    case NpuOp.Bias: {
      if (i >= at) {
        return before(d, k);
      }
      d.out.lit.push({ rect: r, color: 'alu', a: head ? 0.85 : 0.25 });
      return after(d, k);
    }
    case NpuOp.Store: {
      if (i <= at) {
        d.out.lit.push({ rect: r, color: 'st', a: head ? 0.8 : 0.3 });
      }
      return after(d, k);
    }
    default: {
      return after(d, k);
    }
  }
}

function cellsLive(d: LiveDraw, q: ArrayGeom, wf: Wave | null): void {
  const { step } = d;
  for (const [k, r] of q.cells.entries()) {
    let shown = after(d, k);
    if (step && wf) {
      shown = waveCell(d, q, { r, k, op: step.op, front: wf.front });
    } else if (step) {
      shown = rowCell(d, { r, k }, step);
    }
    if (shown !== 0 || step !== null) {
      const text = String(shown);
      d.out.texts.push({ rect: r, top: text, ink: shown !== 0, fit: Math.max(3, Math.min(7, text.length)) });
    }
  }
}

/** The inputs: the activation rows from the west and the weight columns from the north, each while its data is on the way in. */
function inputsLive({ s, out }: LiveDraw, q: ArrayGeom, { front }: Wave): void {
  const flowing = (i: number): boolean => front > i - 1 && front < i + s.grid + 1;
  for (const [i, r] of q.rowIn.entries()) {
    if (flowing(i)) {
      out.lit.push({ rect: r, color: 'alu', a: 0.9 });
    }
  }
  for (const [j, r] of q.colIn.entries()) {
    if (flowing(j)) {
      out.lit.push({ rect: r, color: 'ld', a: 0.9 });
    }
  }
}

/** What the line under the array says of a product. */
function productCaption({ op, a, b, n }: NpuStepShow, { tile, tiles }: Wave): string {
  if (op === NpuOp.Layer) {
    return `layer ${n} x ${n}: tile ${tile + 1} of ${tiles}`;
  }
  return `t${a} x t${b}${op === NpuOp.Macc ? ' added to the sums' : ''}`;
}

/** What it says of the other steps. */
const CAPTIONS: Readonly<Partial<Record<number, string>>> = {
  [NpuOp.Relu]: 'negative sums become 0',
  [NpuOp.Bias]: 'one bias added to each row',
  [NpuOp.Store]: 'rows out to card memory',
};

export function arrayLive(d: LiveDraw): void {
  const { s, step } = d,
    q = arrayGeom(d.a, s.grid),
    wf = step && isProduct(step.op) ? wavefront(step.op, step.progress, s.grid, step.n) : null;
  cellsLive(d, q, wf);
  if (!step) {
    return;
  }
  if (wf) {
    inputsLive(d, q, wf);
  }
  const top = wf ? productCaption(step, wf) : (CAPTIONS[step.op] ?? 'array waits for the tile');
  d.out.texts.push({ rect: q.cap, top, small: true, ink: true, fit: 30 });
}
