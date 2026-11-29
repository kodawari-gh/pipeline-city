// EXECUTE: the units count down, finished results become visible, and control transfers resolve (the wrong path is
// squashed). See ooostate.ts for the class chain.

import { OooCommit } from './ooocommit';
import { F_CTRL, Os } from './ooostate';
import { F } from './ops';
import { St } from './pool';
import { Counter, StageCode, Unit, UNIT_COUNT } from './view';

export abstract class OooExecute extends OooCommit {
  /** The units that finish in this cycle and the ids they hold, oldest first. */
  private readonly finU = new Int32Array(UNIT_COUNT);
  private readonly finId = new Int32Array(UNIT_COUNT);

  /** EXECUTE: units count down; finished results become visible; control transfers resolve. */
  protected executeStage(): void {
    const n = this.countDown();
    for (let k = 0; k < n; k++) {
      this.finish(k);
    }
  }

  /** Count every busy unit down one cycle; returns how many finish. */
  private countDown(): number {
    const v = this.ov;
    let n = 0;
    for (let u = 0; u < UNIT_COUNT; u++) {
      const s = this.unitS[u] ?? -1;
      if (s < 0) {
        continue;
      }
      if (u === Unit.LSU && ((this.pool.state[s] ?? 0) & St.Missing) !== 0) {
        this.bump(Counter.StallCache);
      }
      const left = (v.unitLeft[u] ?? 0) - 1;
      v.unitLeft[u] = left;
      if (left > 0) {
        continue;
      }
      this.sortIn(n, u, this.slotId[s] ?? 0);
      n++;
    }
    return n;
  }

  /** Insert unit `u`, holding instruction `id`, into the `n` finished ones, by id (oldest first). */
  private sortIn(n: number, u: number, id: number): void {
    let k = n;
    while (k > 0 && (this.finId[k - 1] ?? 0) > id) {
      this.finId[k] = this.finId[k - 1] ?? 0;
      this.finU[k] = this.finU[k - 1] ?? 0;
      k--;
    }
    this.finId[k] = id;
    this.finU[k] = u;
  }

  private finish(k: number): void {
    const u = this.finU[k] ?? 0;
    const s = this.unitS[u] ?? -1;
    // Squashed by an older branch finishing in this same cycle.
    if (s < 0 || this.slotId[s] !== this.finId[k]) {
      return;
    }
    this.unitS[u] = -1;
    const id = this.slotId[s] ?? 0;
    this.ost[s] = Os.Done;
    this.ov.mark(id, StageCode.R);
    const f = this.flagsOf(s);
    this.fillMiss(s);
    if ((f & F_CTRL) !== 0) {
      this.resolve(s, id);
    }
  }

  /** A load that missed has its line now. */
  private fillMiss(s: number): void {
    if (((this.pool.state[s] ?? 0) & St.Missing) === 0) {
      return;
    }
    this.dFill(this.pool.addr[s] ?? 0);
    this.pool.state[s] = (this.pool.state[s] ?? 0) & ~St.Missing;
  }

  /** A control transfer finished: train the predictor and, on a wrong next pc, squash what was fetched after it. */
  private resolve(s: number, id: number): void {
    const next = this.actual[s] ?? 0;
    const pc = this.pool.pc[s] ?? 0;
    const isBranch = (this.flagsOf(s) & F.Branch) !== 0;
    if (isBranch) {
      this.bump(Counter.Branches);
      this.trainPred(pc, next !== (pc + 4) >>> 0);
    }
    if (next === this.pool.predNext[s]) {
      return;
    }
    const L = this.lane(this.pool.thread[s] ?? 0);
    this.bump(Counter.Flushes);
    if (isBranch) {
      this.bump(Counter.BranchMispredicts);
    }
    this.squashAfter(L, id);
    L.pc = next;
    L.stopped = false;
  }
}
