import type { Rect } from '../../cpu/render/core/cpuplan';
import { NpuOp } from '@/core/sim/memmap';
import type { NpuRegion } from './npuregions';

// What the card is doing, as the symbols of its die read it (npuglyph.ts): the shapes of a step and of the card, and the small reads of both.

/** The descriptor on show: what it is, how far through it the card is, the memory it touches, and (for a layer) the size of the matrices. */
export interface NpuStepShow {
  op: number;
  a: number;
  b: number;
  /** How far through the descriptor (0..1). */
  progress: number;
  cost: number;
  fault: boolean;
  reads: [number, number][];
  writes: [number, number][];
  /** A layer's matrix size n (0 for the other ops). */
  n: number;
}

/** What the card is doing, as the symbols need it: the snapshot, or a replay of a launch that finished before the player looked. */
export interface NpuShow {
  phase: 'idle' | 'in' | 'run' | 'out';
  /** How far through the hop of the phase (0..1; 1 when idle). */
  progress: number;
  grid: number;
  memBytes: number;
  descAt: number;
  count: number;
  list: { op: number; a: number; b: number }[];
  /** The descriptor on show (-1: none yet) and what it is. */
  index: number;
  step: NpuStepShow | null;
  /** The accumulator after the descriptor on show and before it (grid x grid). */
  acc: number[];
  prevAcc: number[];
  tiles: boolean[];
  cycles: number;
  busy: boolean;
  error: boolean;
  done: boolean;
  fault: number;
  /** How full each cell of card memory is (0..1), and what the descriptors say the stretches of it are for. */
  fill: number[];
  regions: NpuRegion[];
  /** The CPU's latest access through the card's window (live only; null when none is recent). */
  touch: NpuTouch | null;
  /** A launch replayed after it finished (the registers are its), not the card's state now. */
  replay: boolean;
  /** The clock the motion runs on (ms). */
  ms: number;
}

/** What the CPU just did through the card's window: a word of card memory or a register, read or written. */
interface NpuTouch {
  store: boolean;
  /** The row of the control block's registers it hit (`ctlRowOf`), or -1 for card memory. */
  reg: number;
  /** The byte range of card memory it covered (several accesses in a row are merged). */
  lo: number;
  hi: number;
  /** 1 when it just happened, fading to 0. */
  fresh: number;
}

/** The colour of a lit rectangle, by its name in the theme. */
type LiveKey = 'alu' | 'mul' | 'ld' | 'st' | 'br' | 'bad' | 'mute';

interface NpuLiveItem {
  rect: Rect;
  color: LiveKey;
  a: number;
  /** Drawn as an outline (an access), not a fill. */
  ring?: boolean;
}

interface NpuLiveText {
  rect: Rect;
  top: string;
  ink?: boolean;
  small?: boolean;
  fit?: number;
}

export interface NpuLive {
  texts: NpuLiveText[];
  lit: NpuLiveItem[];
}

/** One block being lit: its area, what the card does, and the lists the block adds to. */
export interface LiveDraw {
  a: Rect;
  s: NpuShow;
  out: NpuLive;
  /** The step in progress, or null when the card runs none. */
  step: NpuStepShow | null;
}

/** A pulse from 0 to 1 that runs along the places `k`. */
export const wave = (ms: number, k: number, speed = 1): number => 0.5 + 0.5 * Math.sin(ms / (90 / speed) - k * 0.9);

/** A descriptor that runs data through the array. */
export const isProduct = (op: number): boolean => op === NpuOp.Matmul || op === NpuOp.Macc || op === NpuOp.Layer;

const CTL_ROW: Readonly<Record<number, number>> = {
  0x00: 0,
  0x04: 0,
  0x08: 1,
  0x0c: 2,
  0x10: 5,
  0x14: 5,
  0x1c: 3,
  0x20: 4,
};

/** The row of the control block a register offset belongs to (0 status and command, 1 desc, 2 count, 3 cycles, 4 fault, 5 grid and memory size). */
export const ctlRowOf = (off: number): number => CTL_ROW[off & ~3] ?? 0;

/** `n` as hexadecimal digits, at least `d` of them. */
export const hex = (n: number, d = 8): string => (n >>> 0).toString(16).padStart(d, '0');

/** The wavefront of a matrix product through the array: where on the diagonals (0 .. 2K) the data is at `progress`. A layer sweeps its T x T tiles one after the other. */
// oxlint-disable-next-line eslint/max-params -- the operation, its progress and the two sizes: the signature the tests hold
export function wavefront(
  op: number,
  progress: number,
  K: number,
  n: number,
): { front: number; tile: number; tiles: number } {
  const tiles = op === NpuOp.Layer && n > 0 ? (n / K) ** 2 : 1,
    q = Math.min(tiles - 1e-9, progress * tiles),
    tile = Math.floor(q);
  return { front: (q - tile) * 2 * K, tile, tiles };
}

/** The operand a descriptor shows in a column: a tile register, an address, a block, or nothing. */
export function operand(op: number, which: 'a' | 'b', v: number): string {
  switch (op) {
    case NpuOp.Load: {
      return which === 'a' ? `t${v}` : `@${hex(v, 4)}`;
    }
    case NpuOp.Matmul:
    case NpuOp.Macc: {
      return `t${v}`;
    }
    case NpuOp.Bias:
    case NpuOp.Store: {
      return which === 'a' ? '' : `@${hex(v, 4)}`;
    }
    case NpuOp.Layer: {
      return which === 'a' ? `@${hex(v, 4)}` : '';
    }
    default: {
      return '';
    }
  }
}
