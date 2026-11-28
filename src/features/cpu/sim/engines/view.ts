// Observability for the timed engines: typed-array views only (no per-instruction objects). See docs/ENGINES.md.
// The counters are in `counters.ts`, the out-of-order view in `viewooo.ts`.

import { COUNTER_COUNT } from './counters';

export * from './counters';

const STAGE_NAMES = ['IF', 'ID', 'EX', 'MEM', 'WB'] as const;
export const Stage = { IF: 0, ID: 1, EX: 2, MEM: 3, WB: 4 } as const;

/** What occupies a stage this cycle. */
export const SlotKind = { Empty: 0, Instr: 1, Bubble: 2 } as const;

/** Why a bubble exists. */
export const Cause = { None: 0, Load: 1, Data: 2, Flush: 3, Struct: 4, Switch: 5 } as const;

/** Timeline cell codes. Index into STAGE_CODE_CHARS for the letter. */
export const StageCode = { None: 0, F: 1, D: 2, X: 3, M: 4, W: 5, Flushed: 6, S: 7, R: 8, C: 9 } as const;
/** In-order uses F D X M W x; the out-of-order engine uses F D S X R C x (S scheduler wait, R result ready in the ROB, C commit). */
export const STAGE_CODE_CHARS = ' FDXMWxSRC';

/** Timeline row fate. */
export const Fate = { InFlight: 0, Retired: 1, Flushed: 2 } as const;

/**
 * Ring buffer of the last `rows` instructions (row = id % rows) by `cols` cycles (column = cycle % cols).
 * A cell is valid if its row's `id` matches and the cycle is within the last `cols` cycles.
 * cell(row, cycle) = codes[row * cols + cycle % cols]; 0 = nothing.
 */
export interface TimelineView {
  readonly rows: number;
  readonly cols: number;
  /** Dynamic instruction id in each row, -1 if unused. */
  readonly id: Int32Array;
  readonly pc: Uint32Array;
  /** Raw instruction word (disassemble with src/sim/isa). */
  readonly word: Uint32Array;
  /** Fate enum. */
  readonly fate: Uint8Array;
  readonly codes: Uint8Array;
  /** The thread (index of the engine's logical cores) each row's instruction belongs to; 0 on an engine with one. */
  readonly thread: Uint8Array;
}

/** Read-only observability surface of an engine. All arrays are live (mutated in place every cycle): read, do not write. */
export interface EngineView {
  readonly stageNames: readonly string[];
  /** Lanes per stage (pipeline width; 1 for the scalar engines). Stage arrays are indexed stage * width + lane. */
  readonly width: number;
  /** Per stage (IF ID EX MEM WB): SlotKind. */
  readonly stageKind: Uint8Array;
  /** Per stage: dynamic instruction id (-1 if empty or bubble). */
  readonly stageId: Int32Array;
  /** Per stage: pc of the occupant (0 for non-instructions). */
  readonly stagePc: Uint32Array;
  /** Per stage: Cause of a bubble (Cause.None otherwise). */
  readonly stageCause: Uint8Array;
  /** Per stage: 1 if the occupant is held this cycle (hazard stall or cache freeze). */
  readonly stageStalled: Uint8Array;
  /** Float64Array indexed by `Counter`. */
  readonly counters: Float64Array;
  readonly timeline: TimelineView;
  /** Ids handed out so far; the newest instruction has id nextId - 1. */
  readonly nextId: number;
}

/** Mutable implementation behind EngineView; engines write through it. */
export class ViewState implements EngineView {
  readonly stageNames = STAGE_NAMES;
  readonly stageKind: Uint8Array;
  readonly stageId: Int32Array;
  readonly stagePc: Uint32Array;
  readonly stageCause: Uint8Array;
  readonly stageStalled: Uint8Array;
  readonly counters = new Float64Array(COUNTER_COUNT);
  readonly timeline: TimelineView;
  nextId = 0;
  private col = 0;

  constructor(
    rows: number,
    cols: number,
    readonly width = 1,
  ) {
    if (rows < 8) {
      throw new RangeError('timeline needs at least 8 rows');
    }
    const n = 5 * width;
    this.stageKind = new Uint8Array(n);
    this.stageId = new Int32Array(n);
    this.stagePc = new Uint32Array(n);
    this.stageCause = new Uint8Array(n);
    this.stageStalled = new Uint8Array(n);
    this.timeline = {
      rows,
      cols,
      id: new Int32Array(rows),
      pc: new Uint32Array(rows),
      word: new Uint32Array(rows),
      fate: new Uint8Array(rows),
      codes: new Uint8Array(rows * cols),
      thread: new Uint8Array(rows),
    };
    this.reset();
  }

  reset(): void {
    this.stageKind.fill(0);
    this.stageId.fill(-1);
    this.stagePc.fill(0);
    this.stageCause.fill(0);
    this.stageStalled.fill(0);
    this.counters.fill(0);
    const t = this.timeline;
    t.id.fill(-1);
    t.pc.fill(0);
    t.word.fill(0);
    t.fate.fill(0);
    t.codes.fill(0);
    t.thread.fill(0);
    this.nextId = 0;
    this.col = 0;
  }

  /** Start a cycle: recycle that cycle's column in the timeline. */
  beginCycle(cycle: number): void {
    const t = this.timeline;
    this.col = cycle % t.cols;
    for (let r = 0; r < t.rows; r++) {
      t.codes[r * t.cols + this.col] = 0;
    }
  }

  /** Give instruction `id` its row, as thread 0's (`setThread` says otherwise). */
  startRow(id: number, pc: number, word: number): void {
    const t = this.timeline;
    const r = id % t.rows;
    t.id[r] = id;
    t.pc[r] = pc;
    t.word[r] = word;
    t.fate[r] = Fate.InFlight;
    t.thread[r] = 0;
    t.codes.fill(0, r * t.cols, (r + 1) * t.cols);
  }

  setThread(id: number, thread: number): void {
    const t = this.timeline;
    const r = id % t.rows;
    if (t.id[r] === id) {
      t.thread[r] = thread;
    }
  }

  mark(id: number, code: number): void {
    const t = this.timeline;
    const r = id % t.rows;
    if (t.id[r] === id) {
      t.codes[r * t.cols + this.col] = code;
    }
  }

  setFate(id: number, fate: number): void {
    const t = this.timeline;
    const r = id % t.rows;
    if (t.id[r] === id) {
      t.fate[r] = fate;
    }
  }

  /** Mark only if the cell is still empty (bulk end-of-cycle marking that must not override explicit marks). */
  markIfEmpty(id: number, code: number): void {
    const t = this.timeline;
    const r = id % t.rows;
    if (t.id[r] === id && t.codes[r * t.cols + this.col] === 0) {
      t.codes[r * t.cols + this.col] = code;
    }
  }

  /** An instruction takes stage slot `s`. */
  setInstr(s: number, id: number, pc: number): void {
    this.stageKind[s] = SlotKind.Instr;
    this.stageId[s] = id;
    this.stagePc[s] = pc;
    this.stageCause[s] = Cause.None;
  }

  /** A bubble takes stage slot `s`. */
  setBubble(s: number, cause: number): void {
    this.vacate(s, SlotKind.Bubble, cause);
  }

  private vacate(s: number, kind: number, cause: number): void {
    this.stageKind[s] = kind;
    this.stageId[s] = -1;
    this.stagePc[s] = 0;
    this.stageCause[s] = cause;
  }

  moveStage(dst: number, src: number): void {
    this.stageKind[dst] = this.stageKind[src] ?? 0;
    this.stageId[dst] = this.stageId[src] ?? -1;
    this.stagePc[dst] = this.stagePc[src] ?? 0;
    this.stageCause[dst] = this.stageCause[src] ?? 0;
  }

  clearStage(s: number): void {
    this.vacate(s, SlotKind.Empty, Cause.None);
  }
}

// ---- Out-of-order view ----

/** Execution units of the ooo engine (index into the unit* arrays). */
export const Unit = { ALU0: 0, ALU1: 1, MUL: 2, LSU: 3 } as const;

export const UNIT_COUNT = 4;

/** State of a reorder buffer entry. */
export const RobState = { Empty: 0, Waiting: 1, Executing: 2, Done: 3 } as const;

/** Why a scheduler entry did not issue this cycle. */
export const SchedWhy = { None: 0, Operands: 1, Memory: 2, Unit: 3, Head: 4 } as const;

/** Indices into OooView.stall: why each front/back end part made no progress this cycle (0 = fine). */
export const OooPart = { Fetch: 0, Dispatch: 1, Commit: 2 } as const;
export const FetchStall = { None: 0, QueueFull: 1, Stopped: 2, ICache: 3 } as const;
export const DispatchStall = { None: 0, Empty: 1, RobFull: 2, SchedFull: 3 } as const;
export const CommitStall = { None: 0, Empty: 1, HeadPending: 2 } as const;

/** Indices into OooView.occ. */
export const Occ = { Fetch: 0, Decode: 1, Rob: 2, Sched: 3, Units: 4, RobHead: 5 } as const;
