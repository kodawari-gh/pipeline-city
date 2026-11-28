import { NPU_DESC_WORDS, NPU_LAYER_WORDS, NpuOp } from '@/core/sim/memmap';
import type { NpuCore } from './npucore';

// What an NPU card shows from the outside: the shapes of its view and the parts of it read out of card memory.

/** Descriptors the view lists from the card's list, and steps kept in the log the board view replays. */
export const NPU_LIST_SHOWN = 8;
export const NPU_LOG = 16;
/** Words of card memory one entry of `NpuView.fill` covers: a 4 x 4 tile, the smallest unit the card moves. */
export const NPU_CELL_WORDS = 16;

export type NpuPhase = 'idle' | 'in' | 'run' | 'out';

/** The parameter block of a Layer descriptor, read out of card memory: where the weights, the activations in and out and the biases lie, the matrix size and whether relu follows. */
interface NpuLayerBlock {
  w: number;
  x: number;
  out: number;
  bias: number;
  n: number;
  relu: number;
}

/** One descriptor the card ran (or faulted on), for the view: what it was, what it cost, the card memory it read and wrote (byte ranges) and the accumulator after it. */
export interface NpuStep {
  seq: number;
  /** The launch it belongs to, its place in the list and the list's length. */
  run: number;
  index: number;
  count: number;
  op: number;
  a: number;
  b: number;
  cost: number;
  fault: boolean;
  reads: [number, number][];
  writes: [number, number][];
  acc: number[];
}

/** What the card shows from the outside (docs/ACCEL.md "NPU internal view"): where a launch is, the registers, the descriptor list, the tiles, the accumulator and the last steps. */
export interface NpuView {
  phase: NpuPhase;
  busy: boolean;
  error: boolean;
  done: boolean;
  fault: number;
  grid: number;
  memBytes: number;
  descAt: number;
  count: number;
  cycles: number;
  /** Ticks left in the PCIe hop of this phase and how long it is. */
  wait: number;
  span: number;
  /** The launch in flight (or the last one), the descriptor on show (-1: none yet) with the ticks left in it and its cost. */
  run: number;
  index: number;
  stepWait: number;
  stepSpan: number;
  /** The first NPU_LIST_SHOWN descriptors of the list, as the card memory holds them now (empty when the registers point nowhere). */
  list: {
    op: number;
    a: number;
    b: number;
    c: number;
    /** For a Layer descriptor whose block lies in card memory. */ layer?: NpuLayerBlock;
  }[];
  /** A map of card memory, `NPU_CELL_WORDS` words a cell: 0 empty to 1 full. */
  fill: number[];
  /** Words the CPU has written into and read out of card memory through its window since power-on, and the card-memory byte address of the last of each (-1: none yet). */
  hostWrites: number;
  hostReads: number;
  lastWrite: number;
  lastRead: number;
  /** Which tile registers have been loaded this launch, and the accumulator now (grid x grid, row-major). */
  tiles: boolean[];
  acc: number[];
  launches: number;
  descriptors: number;
  log: NpuStep[];
}

/** How full card memory is, cell by cell: the share of words that are not zero in each `NPU_CELL_WORDS`. */
export function fillMap(mem: Uint32Array): number[] {
  const out = Array.from({ length: Math.ceil(mem.length / NPU_CELL_WORDS) }, () => 0);
  for (let k = 0; k < mem.length; k++) {
    if (mem[k] !== 0) {
      const cell = Math.floor(k / NPU_CELL_WORDS);
      out[cell] = (out[cell] ?? 0) + 1;
    }
  }
  return out.map((n) => n / NPU_CELL_WORDS);
}

/** The descriptor at word `w` of card memory, with its Layer block where it has one. */
function listed(core: NpuCore, w: number): NpuView['list'][number] {
  const { mem, words } = core;
  const d: NpuView['list'][number] = {
    op: mem[w] ?? 0,
    a: words[w + 1] ?? 0,
    b: mem[w + 2] ?? 0,
    c: mem[w + 3] ?? 0,
  };
  const blk = d.op === NpuOp.Layer ? d.a : -1;
  if (blk >= 0 && blk % 4 === 0 && blk / 4 + NPU_LAYER_WORDS <= mem.length) {
    const f = (j: number): number => mem[blk / 4 + j] ?? 0;
    d.layer = { w: f(0), x: f(1), out: f(2), bias: f(3), n: f(4), relu: f(5) };
  }
  return d;
}

/** The first descriptors of the list at byte `descAt`, or none when the registers point nowhere. */
export function descriptorList(core: NpuCore, descAt: number, count: number): NpuView['list'] {
  const list: NpuView['list'] = [];
  const base = descAt / 4;
  if (count > 0 && descAt % 4 === 0 && base + count * NPU_DESC_WORDS <= core.mem.length) {
    for (let k = 0; k < Math.min(count, NPU_LIST_SHOWN); k++) {
      list.push(listed(core, base + k * NPU_DESC_WORDS));
    }
  }
  return list;
}

/** A copy of the log that the viewer can keep. */
export const copyLog = (log: readonly NpuStep[]): NpuStep[] =>
  log.map((e) => ({
    ...e,
    reads: e.reads.map((r): [number, number] => [...r]),
    writes: e.writes.map((r): [number, number] => [...r]),
    acc: [...e.acc],
  }));
