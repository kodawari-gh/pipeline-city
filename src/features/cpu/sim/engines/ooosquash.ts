// Squash: everything of one thread younger than an instruction leaves the pipeline, and its rename table is rebuilt from
// what remains. See ooostate.ts for the class chain.

import type { Lane } from './ooolane';
import { OooSnapshot } from './ooosnapshot';
import { Os } from './ooostate';
import { F } from './ops';
import { Counter, Fate, SchedWhy, StageCode, UNIT_COUNT } from './view';

export abstract class OooSquash extends OooSnapshot {
  /** Squash everything of lane `L` younger than id `bid`: ROB tail, queues, units; rebuild the RAT from what remains. */
  protected squashAfter(L: Lane, bid: number): void {
    this.squashRob(L, bid);
    this.squashQueues(L);
    this.squashUnits(L, bid);
    this.rebuildRat(L);
  }

  /** Free the scheduler slot of the waiting instruction in slot `s`. */
  protected unschedule(s: number): void {
    const pos = this.rsPos[s] ?? 0;
    this.rsS[pos] = -1;
    this.ov.schedWhy[pos] = SchedWhy.None;
    this.rsN--;
  }

  private squashRob(L: Lane, bid: number): void {
    while (L.robN > 0) {
      const idx = (L.robHead + L.robN - 1) % this.rcap;
      const s = L.rob[idx] ?? 0;
      if ((this.slotId[s] ?? 0) <= bid) {
        return;
      }
      if (this.ost[s] === Os.Wait) {
        this.unschedule(s);
      }
      this.kill(s);
      L.rob[idx] = -1;
      L.robN--;
    }
  }

  /** Everything not yet dispatched is younger than any ROB entry. */
  private squashQueues(L: Lane): void {
    this.killQueue(L.dq, L.dqN);
    this.killQueue(L.fq, L.fqN);
    L.dqN = 0;
    L.fqN = 0;
  }

  private killQueue(queue: Int32Array, n: number): void {
    for (let i = 0; i < n; i++) {
      this.kill(queue[i] ?? 0);
      queue[i] = -1;
    }
  }

  private squashUnits(L: Lane, bid: number): void {
    for (let u = 0; u < UNIT_COUNT; u++) {
      const s = this.unitS[u] ?? -1;
      if (s >= 0 && this.pool.thread[s] === L.t && (this.slotId[s] ?? 0) > bid) {
        this.unitS[u] = -1;
      }
    }
  }

  private rebuildRat(L: Lane): void {
    L.rat.fill(-1);
    for (let k = 0; k < L.robN; k++) {
      const s = this.robSlot(L, k);
      const rd = this.pool.rd[s] ?? 0;
      if ((this.flagsOf(s) & F.Writes) !== 0 && rd !== 0) {
        L.rat[rd] = s;
      }
    }
  }

  private kill(s: number): void {
    const id = this.slotId[s] ?? 0;
    this.ov.mark(id, StageCode.Flushed);
    this.ov.setFate(id, Fate.Flushed);
    this.bump(Counter.FlushedInstrs);
    this.ost[s] = Os.Free;
    this.freeSlots[this.freeN++] = s;
  }
}
