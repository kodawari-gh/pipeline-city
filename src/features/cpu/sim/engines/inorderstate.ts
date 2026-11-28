// The in-order engine is a chain of classes, one part of the cycle each:
//   EngineBase <- inorderstate <- inorderthreads <- inorderback <- inorderissue <- inorderfetch <- inorder
// This file: the options, the per-thread state and the stage helpers every part works on.

import { EngineBase } from './base';
import type { EngineSettings } from './contract';
import { F, OPF } from './ops';
import { Counter, Fate, SlotKind, StageCode, ViewState } from './view';

export interface InOrderSettings extends EngineSettings {
  /** Bypass EX operands from the MEM latch; only load-use stalls remain. Off: wait until the producer has written back. Default true. */
  forwarding?: boolean;
  /** One memory port: fetch loses to a load/store in MEM (struct bubble). Default false. */
  sharedPort?: boolean;
  /** Instructions per cycle (1..4). Default 1. */
  width?: number;
}

/** The flags of the instructions that transfer control. */
export const F_CTRL = F.Branch | F.Jal | F.Jalr;
/** Threads a core can hold. */
export const MAX_THREADS = 4;

function widthOf(settings: InOrderSettings): number {
  const w = settings.width ?? 1;
  if (!Number.isInteger(w) || w < 1 || w > 4) {
    throw new RangeError('width must be 1..4');
  }
  return w;
}

/** In flight: 5 stages x `width` lanes; round up to a power of two. */
function poolSize(width: number): number {
  let size = 8;
  while (size < 5 * width) {
    size *= 2;
  }
  return size;
}

export abstract class InOrderState extends EngineBase {
  /** Live options; may be toggled between steps. */
  readonly options: { forwarding: boolean; sharedPort: boolean };
  readonly width: number;
  protected fetchStopped = false;
  protected readonly mask: number;
  // Per thread: where it resumes fetching, whether it ended, and its outstanding load miss (at most one).
  protected readonly resume = new Uint32Array(MAX_THREADS);
  protected readonly tHalted = new Uint8Array(MAX_THREADS);
  protected readonly missOn = new Uint8Array(MAX_THREADS);
  protected readonly missWait = new Int32Array(MAX_THREADS);
  protected readonly missAddr = new Uint32Array(MAX_THREADS);
  protected readonly missOp = new Uint8Array(MAX_THREADS);
  protected readonly missRd = new Uint8Array(MAX_THREADS);
  protected readonly missId = new Int32Array(MAX_THREADS);
  /** The thread a switch to waits for (the pipeline must empty first), or -1. */
  protected want = -1;
  /** Cycles the thread being fetched has had the pipeline since the last switch. */
  protected runLen = 0;

  constructor(settings: InOrderSettings = {}) {
    const w = widthOf(settings);
    const size = poolSize(w);
    super(settings, size, new ViewState(settings.timelineRows ?? 32, settings.timelineCols ?? 64, w));
    this.width = w;
    this.mask = size - 1;
    this.options = { forwarding: settings.forwarding ?? true, sharedPort: settings.sharedPort ?? false };
  }

  /** Nothing in any stage (bubbles do not count), and none still waiting in WB to write back. */
  get drained(): boolean {
    for (let i = 0; i < 5 * this.width; i++) {
      if (this.v.stageKind[i] === SlotKind.Instr) {
        return false;
      }
    }
    return true;
  }

  protected override onReset(): void {
    this.fetchStopped = false;
    this.resume.fill(0);
    this.tHalted.fill(0);
    this.missOn.fill(0);
    this.want = -1;
    for (let s = 0; s < 5 * this.width; s++) {
      this.v.clearStage(s);
    }
  }

  /** The `F` flags of the instruction in slot `s`. */
  protected flagsOf(s: number): number {
    return OPF[this.pool.op[s] ?? 0] ?? 0;
  }

  /** Kill the occupant of stage index `i`, if it is an instruction, and leave the place empty. */
  protected kill(i: number): void {
    const { v } = this;
    if (v.stageKind[i] === SlotKind.Instr) {
      const id = v.stageId[i] ?? 0;
      v.mark(id, StageCode.Flushed);
      v.setFate(id, Fate.Flushed);
      this.bump(Counter.FlushedInstrs);
    }
    v.clearStage(i);
  }

  /** Write each instruction's stage into its timeline row. */
  protected log(): void {
    const { v } = this;
    for (let s = 0; s < 5; s++) {
      for (let l = 0; l < this.width; l++) {
        const i = s * this.width + l;
        if (v.stageKind[i] === SlotKind.Instr) {
          v.mark(v.stageId[i] ?? 0, s + 1);
        }
      }
    }
  }
}
