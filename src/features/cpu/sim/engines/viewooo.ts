// The view of the out-of-order engine: the timed view plus the occupancy of its structures.

import * as base from './view';

/**
 * Out-of-order observability: structure occupancy as typed arrays (all live, read only). Unused slots have id -1.
 * Queues list the oldest instruction first. ROB arrays are the physical ring: logical entry k (0 = oldest) is at
 * index (occ[RobHead] + k) % rob.length for k < occ[Rob]. Scheduler slots are fixed (an entry keeps its slot until issue).
 * The inherited stage* arrays are unused (empty) for this engine.
 */
export interface OooView extends base.EngineView {
  readonly robSize: number;
  readonly schedSize: number;
  readonly fetchQueueSize: number;
  readonly fetchId: Int32Array;
  readonly fetchPc: Uint32Array;
  readonly decodeId: Int32Array;
  readonly decodePc: Uint32Array;
  readonly robId: Int32Array;
  readonly robPc: Uint32Array;
  /** RobState per physical ROB index. */
  readonly robState: Uint8Array;
  readonly schedId: Int32Array;
  readonly schedPc: Uint32Array;
  /** SchedWhy per scheduler slot (why it did not issue this cycle; None for an empty slot or one that just issued). */
  readonly schedWhy: Uint8Array;
  /** Per unit ALU0 ALU1 MUL LSU: occupant id (-1 idle), pc, cycles left, total latency. */
  readonly unitId: Int32Array;
  readonly unitPc: Uint32Array;
  readonly unitLeft: Uint8Array;
  readonly unitTotal: Uint8Array;
  /** Counts indexed by Occ (with several threads: those of thread 0; `laneOcc` has them all). */
  readonly occ: Int32Array;
  /**
   * Full SMT (docs/MULTICORE.md section 5): the threads in the pipeline (1 on the plain engine), and how the structures split between them. Thread t's fetch queue is
   * `fetchId[t * fetchCap ..]`, its decode slots `decodeId[t * width ..]` and its ROB partition `robId[t * robCap ..]` (a ring of `robCap`). `laneOcc[t * 4 ..]` is its fetch
   * queue, decode, ROB counts and ROB head. `threadRetired` and `threadIssued` count per thread.
   */
  lanes: number;
  robCap: number;
  fetchCap: number;
  readonly laneOcc: Int32Array;
  readonly threadRetired: Float64Array;
  readonly threadIssued: Float64Array;
  /** Per OooPart: FetchStall / DispatchStall / CommitStall cause this cycle. */
  readonly stall: Uint8Array;
}

/** The sizes an out-of-order view is made for. `maxThreads` is how many threads the engine can hold (the decode slots and the per-thread arrays are sized for them). */
export interface OooViewShape {
  rows: number;
  cols: number;
  width: number;
  robSize: number;
  schedSize: number;
  fetchQueueSize: number;
  maxThreads?: number;
}

export class OooViewState extends base.ViewState implements OooView {
  readonly robSize: number;
  readonly schedSize: number;
  readonly fetchQueueSize: number;
  readonly fetchId: Int32Array;
  readonly fetchPc: Uint32Array;
  readonly decodeId: Int32Array;
  readonly decodePc: Uint32Array;
  readonly robId: Int32Array;
  readonly robPc: Uint32Array;
  readonly robState: Uint8Array;
  readonly schedId: Int32Array;
  readonly schedPc: Uint32Array;
  readonly schedWhy: Uint8Array;
  readonly unitId = new Int32Array(base.UNIT_COUNT);
  readonly unitPc = new Uint32Array(base.UNIT_COUNT);
  readonly unitLeft = new Uint8Array(base.UNIT_COUNT);
  readonly unitTotal = new Uint8Array(base.UNIT_COUNT);
  readonly occ = new Int32Array(6);
  readonly stall = new Uint8Array(3);
  lanes = 1;
  robCap: number;
  fetchCap: number;
  readonly laneOcc: Int32Array;
  readonly threadRetired: Float64Array;
  readonly threadIssued: Float64Array;

  constructor(shape: OooViewShape) {
    const { rows, cols, width, robSize, schedSize, fetchQueueSize, maxThreads = 1 } = shape;
    super(rows, cols, width);
    this.robSize = robSize;
    this.schedSize = schedSize;
    this.fetchQueueSize = fetchQueueSize;
    this.robCap = robSize;
    this.fetchCap = fetchQueueSize;
    this.laneOcc = new Int32Array(4 * maxThreads);
    this.threadRetired = new Float64Array(maxThreads);
    this.threadIssued = new Float64Array(maxThreads);
    this.fetchId = new Int32Array(fetchQueueSize);
    this.fetchPc = new Uint32Array(fetchQueueSize);
    this.decodeId = new Int32Array(width * maxThreads);
    this.decodePc = new Uint32Array(width * maxThreads);
    this.robId = new Int32Array(robSize);
    this.robPc = new Uint32Array(robSize);
    this.robState = new Uint8Array(robSize);
    this.schedId = new Int32Array(schedSize);
    this.schedPc = new Uint32Array(schedSize);
    this.schedWhy = new Uint8Array(schedSize);
    this.reset();
  }

  override reset(): void {
    super.reset();
    // Called from the base constructor before the fields exist.
    if (!('fetchId' in this)) {
      return;
    }
    this.fetchId.fill(-1);
    this.fetchPc.fill(0);
    this.decodeId.fill(-1);
    this.decodePc.fill(0);
    this.robId.fill(-1);
    this.robPc.fill(0);
    this.robState.fill(0);
    this.schedId.fill(-1);
    this.schedPc.fill(0);
    this.schedWhy.fill(0);
    this.unitId.fill(-1);
    this.unitPc.fill(0);
    this.unitLeft.fill(0);
    this.unitTotal.fill(0);
    this.occ.fill(0);
    this.stall.fill(0);
    this.lanes = 1;
    this.robCap = this.robSize;
    this.fetchCap = this.fetchQueueSize;
    this.laneOcc.fill(0);
    this.threadRetired.fill(0);
    this.threadIssued.fill(0);
  }
}
