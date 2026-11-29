// The view arrays of the out-of-order engine, filled from its slot structures once per cycle, and the timeline marks.
// See ooostate.ts for the class chain.

import { Os, OooState } from './ooostate';
import { Occ, RobState, SchedWhy, StageCode, UNIT_COUNT } from './view';

/** The view's ROB state of an instruction in lifecycle state `st`. */
function robStateOf(st: number | undefined): number {
  if (st === Os.Wait) {
    return RobState.Waiting;
  }
  return st === Os.Issued ? RobState.Executing : RobState.Done;
}

export abstract class OooSnapshot extends OooState {
  /** Fill the view arrays (ids, pcs, states, counts) from the slot structures. Thread t's part of each array starts at t times its share (see `OooView.lanes`). */
  protected snapshot(): void {
    this.snapFront();
    this.snapRob();
    this.snapSched();
    this.snapOcc(this.snapUnits());
  }

  /** Timeline: everything in flight shows where it is this cycle. */
  protected markTimeline(): void {
    for (let t = 0; t < this.cores.length; t++) {
      const L = this.lane(t);
      this.markQueue(L.fq, L.fqN, StageCode.F);
      this.markQueue(L.dq, L.dqN, StageCode.D);
      for (let k = 0; k < L.robN; k++) {
        this.markRobEntry(this.robSlot(L, k));
      }
    }
  }

  private markQueue(queue: Int32Array, n: number, stage: number): void {
    for (let i = 0; i < n; i++) {
      this.ov.mark(this.slotId[queue[i] ?? 0] ?? 0, stage);
    }
  }

  /** A mark made earlier in the cycle wins, except for an instruction in a unit. */
  private markRobEntry(s: number): void {
    const id = this.slotId[s] ?? 0;
    const st = this.ost[s];
    if (st === Os.Issued) {
      this.ov.mark(id, StageCode.X);
      return;
    }
    this.ov.markIfEmpty(id, st === Os.Wait ? StageCode.S : StageCode.R);
  }

  /** The slot at position `i` of a queue the threads share by `share` entries each, or -1. */
  private slotAt(queue: 'fq' | 'dq' | 'rob', i: number, share: number): number {
    const t = Math.floor(i / share);
    return t < this.cores.length ? (this.lanes[t]?.[queue][i % share] ?? -1) : -1;
  }

  private idOrNone(s: number): number {
    return s >= 0 ? (this.slotId[s] ?? -1) : -1;
  }

  private pcOrZero(s: number): number {
    return s >= 0 ? (this.pool.pc[s] ?? 0) : 0;
  }

  private snapFront(): void {
    const v = this.ov;
    for (let i = 0; i < v.fetchId.length; i++) {
      const s = this.slotAt('fq', i, this.fqCap);
      v.fetchId[i] = this.idOrNone(s);
      v.fetchPc[i] = this.pcOrZero(s);
    }
    for (let i = 0; i < v.decodeId.length; i++) {
      const s = this.slotAt('dq', i, this.width);
      v.decodeId[i] = this.idOrNone(s);
      v.decodePc[i] = this.pcOrZero(s);
    }
  }

  private snapRob(): void {
    const v = this.ov;
    for (let i = 0; i < v.robId.length; i++) {
      const s = this.slotAt('rob', i, this.rcap);
      v.robId[i] = this.idOrNone(s);
      v.robPc[i] = this.pcOrZero(s);
      v.robState[i] = s < 0 ? RobState.Empty : robStateOf(this.ost[s]);
    }
  }

  private snapSched(): void {
    const v = this.ov;
    for (let i = 0; i < v.schedId.length; i++) {
      const s = this.rsS[i] ?? -1;
      v.schedId[i] = this.idOrNone(s);
      v.schedPc[i] = this.pcOrZero(s);
      if (s < 0) {
        v.schedWhy[i] = SchedWhy.None;
      }
    }
  }

  /** Returns the number of busy units. */
  private snapUnits(): number {
    const v = this.ov;
    let busy = 0;
    for (let u = 0; u < UNIT_COUNT; u++) {
      const s = this.unitS[u] ?? -1;
      v.unitId[u] = this.idOrNone(s);
      v.unitPc[u] = this.pcOrZero(s);
      if (s < 0) {
        v.unitLeft[u] = 0;
        v.unitTotal[u] = 0;
      } else {
        busy++;
      }
    }
    return busy;
  }

  private snapOcc(busy: number): void {
    const v = this.ov;
    const first = this.lane(0);
    v.occ[Occ.Fetch] = first.fqN;
    v.occ[Occ.Decode] = first.dqN;
    v.occ[Occ.Rob] = first.robN;
    v.occ[Occ.Sched] = this.rsN;
    v.occ[Occ.Units] = busy;
    v.occ[Occ.RobHead] = first.robHead;
    for (let t = 0; t < this.cores.length; t++) {
      const L = this.lane(t);
      v.laneOcc[4 * t] = L.fqN;
      v.laneOcc[4 * t + 1] = L.dqN;
      v.laneOcc[4 * t + 2] = L.robN;
      v.laneOcc[4 * t + 3] = L.robHead;
    }
  }
}
