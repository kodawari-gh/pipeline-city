// The out-of-order engine is a chain of classes, one part of the cycle each:
//   EngineBase <- ooostate <- ooosnapshot <- ooosquash <- ooocommit <- oooexecute <- oooload <- oooissue <- ooodispatch <- ooofetch <- ooo
// This file: the slot structures every part works on.

import { EngineBase } from './base';
import { Lane } from './ooolane';
import * as ooosettings from './ooosettings';
import { F, OPF } from './ops';
import { UNIT_COUNT } from './view';
import * as viewooo from './viewooo';

/** Per-slot lifecycle. */
export const Os = {
  Free: 0,
  Fetched: 1,
  Decoded: 2,
  Wait: 3,
  Issued: 4,
  Done: 5,
  Committed: 6,
} as const;

/** The flags of the instructions that transfer control. */
export const F_CTRL = F.Branch | F.Jal | F.Jalr;

/** Cycles a load that hits the cache takes. */
export const HIT_LAT = 2;

/** Add to a counter of the view. */
export function countUp(counts: Float64Array, i: number, by = 1): void {
  counts[i] = (counts[i] ?? 0) + by;
}

function viewFor(settings: ooosettings.OooSettings, cfg: ooosettings.OooSizes, size: number): viewooo.OooViewState {
  const { width, robSize, schedSize, fetchQueueSize } = cfg;
  return new viewooo.OooViewState({
    rows: settings.timelineRows ?? Math.max(32, 2 * size),
    cols: settings.timelineCols ?? 64,
    width,
    robSize,
    schedSize,
    fetchQueueSize,
    maxThreads: cfg.threads,
  });
}

export abstract class OooState extends EngineBase {
  readonly width: number;
  readonly commitWidth: number;
  readonly robSize: number;
  readonly schedSize: number;
  readonly fetchQueueSize: number;
  protected readonly ov: viewooo.OooViewState;
  // Per pool slot.
  protected readonly slotId: Int32Array;
  protected readonly ost: Uint8Array;
  /** Producer of each source operand: slot and the id that was in it (valid while slotId[slot] still matches), or -1. */
  protected readonly prodSA: Int32Array;
  protected readonly prodIA: Int32Array;
  protected readonly prodSB: Int32Array;
  protected readonly prodIB: Int32Array;
  protected readonly rsPos: Int32Array;
  protected readonly actual: Uint32Array;
  protected readonly freeSlots: Int32Array;
  protected freeN = 0;
  // Structures, as slots (-1 = empty).
  protected readonly lanes: Lane[];
  protected readonly rsS: Int32Array;
  protected readonly unitS = new Int32Array(UNIT_COUNT);
  protected rsN = 0;
  /** ROB entries and fetch queue entries each lane may use with the threads it has now. */
  protected rcap: number;
  protected fqCap: number;

  constructor(settings: ooosettings.OooSettings = {}) {
    const cfg = ooosettings.resolveOooSizes(settings);
    // At most this many instructions are in flight.
    const size = cfg.fetchQueueSize + cfg.width * cfg.threads + cfg.robSize;
    const view = viewFor(settings, cfg, size);
    super(settings, size, view);
    this.width = cfg.width;
    this.commitWidth = cfg.commitWidth;
    this.robSize = cfg.robSize;
    this.schedSize = cfg.schedSize;
    this.fetchQueueSize = cfg.fetchQueueSize;
    this.ov = view;
    this.rcap = cfg.robSize;
    this.fqCap = cfg.fetchQueueSize;
    const laneSizes = { fq: cfg.fetchQueueSize, width: cfg.width, rob: cfg.robSize };
    this.lanes = Array.from({ length: cfg.threads }, (_, t) => new Lane(t, laneSizes));
    this.slotId = new Int32Array(size);
    this.ost = new Uint8Array(size);
    this.prodSA = new Int32Array(size);
    this.prodIA = new Int32Array(size);
    this.prodSB = new Int32Array(size);
    this.prodIB = new Int32Array(size);
    this.rsPos = new Int32Array(size);
    this.actual = new Uint32Array(size);
    this.freeSlots = new Int32Array(size);
    this.rsS = new Int32Array(cfg.schedSize);
  }

  protected lane(t: number): Lane {
    const L = this.lanes[t];
    if (L === undefined) {
      throw new RangeError(`no thread ${String(t)} on this core`);
    }
    return L;
  }

  /** Make thread `t` the one the helpers (registers, MMU, interrupt state, the protection unit) act for. A core with one thread has nothing to switch. */
  protected on(t: number): void {
    if (this.cores.length < 2) {
      return;
    }
    this.useThread(t);
    const c = this.cores[t];
    if (c !== undefined) {
      this.bus.serve(c.index, c.mpu);
    }
  }

  /** ROB entries in use over all threads. */
  protected robTotal(): number {
    let n = 0;
    for (let t = 0; t < this.cores.length; t++) {
      n += this.lanes[t]?.robN ?? 0;
    }
    return n;
  }

  /** The `F` flags of the instruction in slot `s`. */
  protected flagsOf(s: number): number {
    return OPF[this.pool.op[s] ?? 0] ?? 0;
  }

  /** The slot of entry `k` (0 = oldest) of lane `L`'s ROB. */
  protected robSlot(L: Lane, k: number): number {
    return L.rob[(L.robHead + k) % this.rcap] ?? 0;
  }
}
