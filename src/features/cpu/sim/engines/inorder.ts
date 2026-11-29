// Classic 5-stage in-order pipeline (IF ID EX MEM WB), scalar or `width`-wide superscalar (default 1; inorder2 is width 2).
//
// Per step (one cycle), evaluated back to front like the legacy engine: WB, MEM (cache; a miss freezes everything behind
// it), EX (operands, ALU, branch resolution, flush), then ID hazard check / issue, shift, fetch.
// Stage latches are the typed arrays in `view` (kind/id/pc/cause, `width` lanes per stage, stage * width + lane, lane 0
// oldest); the fields of the live instructions sit in the instruction pool, keyed by id & mask.
//
// Width > 1: ID holds up to `width` instructions in program order and issues them together (a bundle) when
//  - none has a data hazard against the previous bundle (same rules as width 1),
//  - no instruction reads or writes a register an earlier one in the bundle writes (RAW / WAW),
//  - at most one is a load/store,
//  - a branch/jal/jalr/ecall ends the bundle (nothing issues behind it).
// Fetch brings in up to `width` instructions per cycle and ends a group after any control instruction.
//
// Threads (width 1 only; docs/MULTICORE.md section 5): a core can run several logical cores, one at a time. When the thread in MEM misses the data
// cache and another thread could run, the load leaves MEM for that thread's miss buffer (it writes its register when the miss ends), the thread's
// younger instructions in EX, ID and IF are squashed, and fetch goes on at the other thread's pc. A thread is picked again when it is the next one
// that is ready. With one thread none of this runs and the cycles are the plain engine's.
//
// The parts of the engine are listed in inorderstate.ts. This file: the cycle.

import { InOrderFront } from './inorderfetch';
import { OP_ECALL } from './ops';
import { Counter, SlotKind, Stage } from './view';

export type { InOrderSettings } from './inorderstate';

export class InOrderEngine extends InOrderFront {
  step(): void {
    if (this.isHalted) {
      return;
    }
    const { v } = this;
    this.cycleNo++;
    this.bump(Counter.Cycles);
    v.beginCycle(this.cycleNo);
    v.stageStalled.fill(0);
    if (this.cores.length > 1) {
      this.threadTick();
    }
    this.writebackStage();
    const frozen = this.memoryStage();
    this.executeStage();
    if (frozen) {
      // A data cache miss holds IF, ID, EX and MEM.
      v.stageStalled.fill(1, 0, Stage.MEM * this.width + this.width);
    } else {
      this.advance();
      this.fetchStage();
      this.retireEcall();
    }
    this.log();
  }

  /** ecall in WB: everything older has retired (the rest of its bundle retires now) and everything younger was squashed. */
  private retireEcall(): void {
    const { v, pool: p, mask } = this;
    for (let l = 0; l < this.width; l++) {
      const i = Stage.WB * this.width + l;
      const s = (v.stageId[i] ?? 0) & mask;
      if (v.stageKind[i] === SlotKind.Instr && p.op[s] === OP_ECALL) {
        this.writeback();
        if (this.cores.length > 1) {
          this.endThread(p.thread[s] ?? 0);
        } else {
          this.isHalted = true;
        }
        break;
      }
    }
  }
}
