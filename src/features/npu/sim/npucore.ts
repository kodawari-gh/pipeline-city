import { NPU_DESC_WORDS, NPU_LAYER_WORDS, NPU_NO_BIAS, NPU_TILES, NpuOp } from '@/core/sim/memmap';
import { NpuFaultError } from './npufault';

export interface NpuConfig {
  /** The array is `grid` x `grid` cells. */
  grid: number;
  /** Card memory in bytes (a multiple of 4). */
  memBytes: number;
}

/** The int32 sum, wrapping as the array's adders do. */
// oxlint-disable-next-line unicorn/prefer-math-trunc -- `| 0` wraps the sum to int32; Math.trunc does not
const add32 = (a: number, b: number): number => (a + b) | 0;

/** The functional core: tile registers, an accumulator and card memory. `exec` runs one descriptor and returns its cost in ticks. */
export class NpuCore {
  readonly grid: number;
  readonly mem: Uint32Array;
  /** Card memory read as int32 words (the same bytes as `mem`). */
  readonly words: Int32Array;
  private readonly tiles: Int32Array[];
  private readonly acc: Int32Array;
  /** Tile registers loaded since the last reset (for the view). */
  readonly loaded: boolean[] = Array.from({ length: NPU_TILES }, () => false);

  constructor(cfg: NpuConfig) {
    if (!Number.isInteger(cfg.grid) || cfg.grid < 1 || cfg.grid > 16) {
      throw new RangeError(`bad grid ${cfg.grid}`);
    }
    if (cfg.memBytes % 4 !== 0 || cfg.memBytes < 4) {
      throw new RangeError(`bad card memory size ${cfg.memBytes}`);
    }
    this.grid = cfg.grid;
    this.mem = new Uint32Array(cfg.memBytes / 4);
    this.words = new Int32Array(this.mem.buffer);
    this.tiles = Array.from({ length: NPU_TILES }, () => new Int32Array(cfg.grid * cfg.grid));
    this.acc = new Int32Array(cfg.grid * cfg.grid);
  }

  /** Registers back to zero. Card memory is left as it is. */
  reset(): void {
    for (const t of this.tiles) {
      t.fill(0);
    }
    this.acc.fill(0);
    this.loaded.fill(false);
  }

  /** The accumulator, row-major, as plain numbers (for the view). */
  accNow(): number[] {
    return [...this.acc];
  }

  /**
   * The byte ranges of card memory a descriptor reads and writes (for the view; read before it runs, so a Layer's block is what it will use). Ranges the op would fault on
   * are returned as they are asked for.
   */
  touched(op: number, a: number, b: number): { reads: [number, number][]; writes: [number, number][] } {
    const K = this.grid,
      n = K * K * 4,
      reads: [number, number][] = [],
      writes: [number, number][] = [];
    switch (op) {
      case NpuOp.Load: {
        reads.push([b, b + n]);
        break;
      }
      case NpuOp.Bias: {
        reads.push([b, b + K * 4]);
        break;
      }
      case NpuOp.Store: {
        writes.push([b, b + n]);
        break;
      }
      case NpuOp.Layer: {
        return this.layerTouched(a);
      }
      default: {
        break;
      }
    }
    return { reads, writes };
  }

  /** What the Layer whose parameter block is at `a` reads and writes. */
  private layerTouched(a: number): { reads: [number, number][]; writes: [number, number][] } {
    const reads: [number, number][] = [[a, a + NPU_LAYER_WORDS * 4]],
      writes: [number, number][] = [];
    const blk = a >>> 2;
    if (a % 4 === 0 && blk + NPU_LAYER_WORDS <= this.mem.length) {
      const f = (k: number): number => this.mem[blk + k] ?? 0,
        m = f(4),
        sz = m * m * 4;
      if (Number.isInteger(m) && m >= 1 && m <= 16) {
        reads.push([f(0), f(0) + sz], [f(1), f(1) + sz]);
        if (f(3) !== NPU_NO_BIAS) {
          reads.push([f(3), f(3) + m * 4]);
        }
        writes.push([f(2), f(2) + sz]);
      }
    }
    return { reads, writes };
  }

  private addr(a: number, words: number): number {
    if (a % 4 !== 0 || a < 0 || a / 4 + words > this.mem.length) {
      throw new NpuFaultError(`address 0x${(a >>> 0).toString(16)} is outside card memory or misaligned`);
    }
    return a >>> 2;
  }

  /** The Layer command: OUT = relu(W X + bias) over n x n row-major matrices, as the command processor's walk over the tiles. Returns the cost. */
  private layer(blockAt: number): number {
    const blk = this.addr(blockAt, NPU_LAYER_WORDS);
    const f = (k: number): number => this.mem[blk + k] ?? 0;
    const w = f(0),
      x = f(1),
      out = f(2),
      bias = f(3),
      n = f(4),
      relu = f(5);
    if (!Number.isInteger(n) || n < this.grid || n > 16 || n % this.grid !== 0) {
      throw new NpuFaultError(`layer size ${n} does not fit a ${this.grid} x ${this.grid} grid`);
    }
    const W = this.addr(w, n * n),
      X = this.addr(x, n * n),
      O = this.addr(out, n * n),
      B = bias === NPU_NO_BIAS ? -1 : this.addr(bias, n);
    const res = new Int32Array(n * n);
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        let s = B < 0 ? 0 : (this.words[B + i] ?? 0);
        for (let k = 0; k < n; k++) {
          s = add32(s, Math.imul(this.words[W + i * n + k] ?? 0, this.words[X + k * n + j] ?? 0));
        }
        res[i * n + j] = relu === 1 && s < 0 ? 0 : s;
      }
    }
    this.words.set(res, O);
    return this.layerCost(n);
  }

  private tile(slot: number): Int32Array {
    const t = this.tiles[slot];
    if (!t) {
      throw new NpuFaultError(`no tile register ${slot}`);
    }
    return t;
  }

  /** A Layer's cost for an n x n product on this grid. */
  layerCost(n: number): number {
    const T = n / this.grid;
    return T * T * (T * (2 + 3 * this.grid) + 2 + this.grid);
  }

  /** The cost, in ticks, of an op on this grid (for Layer, `exec` knows the size; this is the fixed ops only). */
  cost(op: number): number {
    const K = this.grid;
    switch (op) {
      case NpuOp.Load:
      case NpuOp.Store:
      case NpuOp.Bias: {
        return 1 + K;
      }
      case NpuOp.Matmul:
      case NpuOp.Macc: {
        return 2 + 3 * K;
      }
      case NpuOp.Relu: {
        return 2;
      }
      default: {
        throw new NpuFaultError(`unknown descriptor op ${op}`);
      }
    }
  }

  /** MATMUL / MACC: tile `a` times tile `b` into the accumulators (MACC adds the product to what they hold, MATMUL replaces it). */
  private matmul(op: number, a: number, b: number): void {
    const K = this.grid,
      n = K * K;
    const x = this.tile(a),
      y = this.tile(b);
    const out = new Int32Array(n);
    for (let i = 0; i < K; i++) {
      for (let j = 0; j < K; j++) {
        let s = 0;
        for (let k = 0; k < K; k++) {
          s = add32(s, Math.imul(x[i * K + k] ?? 0, y[k * K + j] ?? 0));
        }
        out[i * K + j] = s;
      }
    }
    for (let k = 0; k < n; k++) {
      const v = out[k] ?? 0;
      this.acc[k] = op === NpuOp.Macc ? add32(this.acc[k] ?? 0, v) : v;
    }
  }

  /** BIAS: add word `i` of the vector at `b` to every accumulator of row `i`. */
  private bias(b: number): void {
    const K = this.grid,
      at = this.addr(b, K);
    for (let i = 0; i < K; i++) {
      for (let j = 0; j < K; j++) {
        this.acc[i * K + j] = add32(this.acc[i * K + j] ?? 0, this.words[at + i] ?? 0);
      }
    }
  }

  exec(op: number, a: number, b: number): number {
    const n = this.grid * this.grid;
    switch (op) {
      case NpuOp.Load: {
        const at = this.addr(b, n);
        this.tile(a).set(this.words.subarray(at, at + n));
        this.loaded[a] = true;
        break;
      }
      case NpuOp.Matmul:
      case NpuOp.Macc: {
        this.matmul(op, a, b);
        break;
      }
      case NpuOp.Bias: {
        this.bias(b);
        break;
      }
      case NpuOp.Relu: {
        for (let k = 0; k < n; k++) {
          this.acc[k] = Math.max(0, this.acc[k] ?? 0);
        }
        break;
      }
      case NpuOp.Layer: {
        return this.layer(a);
      }
      case NpuOp.Store: {
        const at = this.addr(b, n);
        this.words.set(this.acc, at);
        break;
      }
      default: {
        throw new NpuFaultError(`unknown descriptor op ${op}`);
      }
    }
    return this.cost(op);
  }

  /** Run a descriptor list to the end (the reference the port is checked against). Returns the cycles. */
  run(descAt: number, count: number): number {
    this.reset();
    let cycles = 0;
    const base = this.addr(descAt, count * NPU_DESC_WORDS);
    for (let d = 0; d < count; d++) {
      const w = base + d * NPU_DESC_WORDS;
      cycles += this.exec(this.mem[w] ?? 0, this.words[w + 1] ?? 0, this.mem[w + 2] ?? 0);
    }
    return cycles;
  }
}
