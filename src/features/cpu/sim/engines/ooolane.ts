// One thread's front end and ROB partition in the out-of-order engine.

/** Remove the oldest of the `n` slots in a queue and return it. */
function takeOldest(queue: Int32Array, n: number): number {
  const s = queue[0] ?? 0;
  for (let i = 1; i < n; i++) {
    queue[i - 1] = queue[i] ?? 0;
  }
  queue[n - 1] = -1;
  return s;
}

/** One thread's front end and ROB partition. */
export class Lane {
  readonly fq: Int32Array;
  readonly dq: Int32Array;
  readonly rob: Int32Array;
  /** Rename table: slot of the newest in-flight writer of each register, or -1. */
  readonly rat = new Int32Array(16);
  /** The instruction fetch in progress for this thread (see `EngineBase.swapFetchWait`). */
  readonly fw = new Int32Array(3);
  fqN = 0;
  dqN = 0;
  robN = 0;
  robHead = 0;
  /** The next pc to fetch. */
  pc = 0;
  stopped = false;
  hold = false;
  halted = false;

  constructor(
    readonly t: number,
    sizes: { fq: number; width: number; rob: number },
  ) {
    this.fq = new Int32Array(sizes.fq);
    this.dq = new Int32Array(sizes.width);
    this.rob = new Int32Array(sizes.rob);
  }

  reset(pc: number): void {
    this.fq.fill(-1);
    this.dq.fill(-1);
    this.rob.fill(-1);
    this.rat.fill(-1);
    this.fw[0] = -1;
    this.fw[1] = 0;
    this.fw[2] = 0;
    this.fqN = 0;
    this.dqN = 0;
    this.robN = 0;
    this.robHead = 0;
    this.pc = pc >>> 0;
    this.stopped = false;
    this.hold = false;
    this.halted = false;
  }

  get inflight(): number {
    return this.fqN + this.dqN + this.robN;
  }

  /** Remove the oldest instruction of the fetch queue and return its slot. */
  takeFetched(): number {
    const s = takeOldest(this.fq, this.fqN);
    this.fqN--;
    return s;
  }

  /** Remove the oldest decoded instruction and return its slot. */
  takeDecoded(): number {
    const s = takeOldest(this.dq, this.dqN);
    this.dqN--;
    return s;
  }
}
