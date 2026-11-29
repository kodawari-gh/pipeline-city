// The CPU die's live state in the snapshot (docs/DIE.md "Levels of detail and live state"): the stage occupants of an in-order engine
// per lane, and the structures of the out-of-order engine (queues, scheduler, reorder buffer, execution units). A snapshot is a sampled
// instant (36 or more CPU cycles apart), so these are states, not streams; the renderer adds event counts by diffing `counters`.

import type { PipelineEngine } from './engines';
import type { EngineView, TimelineView } from './engines/view';
import type { OooView } from './engines/viewooo';
import { disassemble, OPS } from './isa';
import type { StageSnap } from '@/worker/game/game';
import type { RamRegion } from '../../memory/sim/ramregions';

/** One slot of an out-of-order structure: the mnemonic ("" when empty) and a state code (see each field). */
interface OooSlot {
  op: string;
  state: number;
}

export interface OooSnap {
  /** Fetch queue, oldest first (its length is the occupancy). */
  fetchQ: string[];
  /** Per decode lane: mnemonic, "" when empty. */
  decode: string[];
  /** The reorder buffer's physical ring: state = RobState (0 empty .. 3 done). */
  rob: OooSlot[];
  robHead: number;
  robCount: number;
  /** Scheduler slots: state = SchedWhy (0 none, 1 operands, 2 memory, 3 unit, 4 head); op "" = empty slot. */
  sched: OooSlot[];
  /** ALU0 ALU1 MUL LSU: op "" when idle; `left` of `total` cycles to go. */
  units: { op: string; left: number; total: number }[];
  /** The fetch queue's capacity (a thread's share on an SMT core). */
  fetchCap?: number;
  /** Why fetch, dispatch and commit made no progress this cycle (0 = fine). */
  stall: [number, number, number];
}

/**
 * The last `n` cycles of the engine as they happened, for the die view to play back slowly (docs/DIE.md "Motion"): a snapshot is a sampled
 * instant, the cycles between two snapshots are not in it, but the engine keeps a ring of what every instruction did in each recent cycle.
 */
export interface TraceSnap {
  /** The engine cycle of the last column. */
  end: number;
  /** Cycles covered (the columns are end - n + 1 .. end). */
  n: number;
  /** Instructions that did something in the window, oldest first. `codes` has one character per cycle (STAGE_CODE_CHARS: F D X M W for the in-order engines; F D S X R C for the out-of-order one; x flushed; space nothing). */
  rows: { id: number; pc: number; text: string; codes: string; /** The raw instruction word. */ word?: number }[];
}

/** Cycles of history in a snapshot. */
export const TRACE_CYCLES = 24;
/** Most cycles a step's snapshot carries (the engine's timeline keeps 64 columns). */
export const STEP_TRACE_CYCLES = 64;

/** One cache: `tags[slot]` is the line number held (address / lineBytes), -1 empty; `words` the words of each line (slot-major, lineBytes / 4 each) as RAM holds them now. */
export interface CacheSnap {
  lines: number;
  ways: number;
  lineBytes: number;
  tags: number[];
  words: number[];
}

/**
 * What is stored, for the die to show: the register file, the cache lines, the predictor counters, and the writes of the trace window
 * (`events`, flat [cycle, kind, a, b, c, d]: Ev.Reg reg new old; Ev.Hit cache slot line; Ev.Fill cache slot line evicted; Ev.Pred index new old)
 * so the replay can rewind to the start of the window and apply them cycle by cycle.
 */
export interface StoredSnap {
  regs: number[];
  d: CacheSnap;
  i?: CacheSnap;
  l2?: CacheSnap;
  pred: { entries: number; bits: number; table: number[] };
  events: number[];
  /** The MMU's TLB: the virtual page and the frame of every entry (-1: empty). Present when the CPU has an MMU. */
  tlb?: { vpn: number[]; frame: number[] };
}

/** One logical core of a multicore CPU, for the die's tiles: which hardware core's pipeline it shares, whether it sleeps, and the job thread it runs (OS 3 and 4). */
export interface CoreLive {
  core: number;
  /** The hardware core (engine) this logical core runs on: logical cores of one hardware core share a pipeline. */
  hw: number;
  parked: boolean;
  /** The context running here: the slot word of the job (0 = none: the kernel or an idle core) and the thread number in it. */
  job: number;
  thread: number;
}

/** A hardware core's cumulative counters since the machine started: the main thread turns two readings into rates (render/die/corestats.ts). */
export interface CoreStats {
  cycles: number;
  retired: number;
  /** Cycles lost to every kind of stall (hazards, flushes, cache misses, the shared L2 port, thread switches). */
  stalls: number;
  /** Of them, the cycles waited for the shared L2 port: the cost of the other cores. */
  l2Wait: number;
  /** This core's L1 misses on a line another core's store dropped. */
  coherence: number;
}

/** What a multicore die shows: every logical core, a pipeline snapshot per hardware core (the selected one has the stored state too), and the core the detailed view follows. */
export interface CoresSnap {
  selected: number;
  live: CoreLive[];
  /** Per hardware core: stage occupants or the out-of-order structures, and the recent cycles. */
  tiles: PipeSnap[];
  /** Per hardware core, like `tiles`: its counters. */
  stats?: CoreStats[];
}

export interface PipeSnap {
  /** Lanes per stage. `stages` is indexed stage * width + lane. */
  width: number;
  stages: StageSnap[];
  ooo?: OooSnap;
  trace?: TraceSnap;
  stored?: StoredSnap;
}

const wordAt = (ram: Uint8Array, a: number): number =>
  a + 4 <= ram.length
    ? (ram[a] ?? 0) | ((ram[a + 1] ?? 0) << 8) | ((ram[a + 2] ?? 0) << 16) | ((ram[a + 3] ?? 0) << 24)
    : 0;

function cacheSnap(c: { lines: number; ways: number; lineBytes: number; tags: number[] }, ram: Uint8Array): CacheSnap {
  const per = c.lineBytes / 4;
  const words = c.tags.flatMap((tag) =>
    Array.from({ length: per }, (_, k) => (tag < 0 ? 0 : wordAt(ram, tag * c.lineBytes + 4 * k))),
  );
  return { lines: c.lines, ways: c.ways, lineBytes: c.lineBytes, tags: c.tags, words };
}

/** The stored state of an engine and the writes since cycle `from`. */
function storedOf(eng: PipelineEngine, ram: Uint8Array, from: number): StoredSnap {
  const st = eng.storedState();
  return {
    regs: st.regs,
    d: cacheSnap(st.d, ram),
    ...(st.i ? { i: cacheSnap(st.i, ram) } : {}),
    ...(st.l2 ? { l2: cacheSnap(st.l2, ram) } : {}),
    pred: st.pred,
    events: st.events.since(from),
  };
}

/** How full the RAM is, in `RAM_BUCKETS` equal parts of the address space, for the memory sticks to show. */
export interface RamMap {
  bytes: number;
  /** Per bucket: 0..255, the share of its 16-byte lines that hold anything. */
  filled: number[];
  /** Per bucket: 0..255, the share of its lines that hold only legal instructions (the program, as opposed to data). */
  code: number[];
  /** What lives where (boot ROM, OS, the running program), see ramregions.ts. */
  regions: RamRegion[];
  /** A copy of the memory itself: the sticks show its bytes, and the program's instructions at deep zoom. */
  image: Uint8Array;
  /** The DRAM's banks and the row open in each (-1: closed); a row is a 256-byte page when `rowBytes` is 256. Absent without a CPU engine that models it. */
  dram?: { channels: number; banks: number; rowBytes: number; open: number[] };
  /** The address spaces of the programs that run under a paged OS, read out of their page tables (docs/VM.md "Seen"), and the last page fault. */
  vm?: VmSnap | undefined;
}

/** One address space: its job, the level 1 table's physical address, its mapped pages (flat vpn, frame, flags) and the frames its tables are in. */
export interface VSpaceSnap {
  label: string;
  owner?: number;
  table: number;
  pages: number[];
  tables: number[];
}
export interface VmSnap {
  spaces: VSpaceSnap[];
  fault?: { addr: number; cause: number };
}
export const RAM_BUCKETS = 256;

const LEGAL = new Set<number>(OPS.map((o) => o.op));

export function ramMapOf(ram: Uint8Array, regions: RamRegion[] = []): RamMap {
  const per = Math.max(16, Math.ceil(ram.length / RAM_BUCKETS / 16) * 16);
  const filled: number[] = [],
    code: number[] = [];
  for (let b = 0; b < RAM_BUCKETS; b++) {
    const lo = b * per,
      hi = Math.min(ram.length, lo + per);
    let lines = 0,
      nz = 0,
      cd = 0;
    for (let a = lo; a < hi; a += 16) {
      lines++;
      let any = false,
        legal = true;
      for (let k = 0; k < 4; k++) {
        const w = wordAt(ram, a + 4 * k);
        any ||= w !== 0;
        legal &&= w !== 0 && LEGAL.has(w & 0x7f);
      }
      nz += any ? 1 : 0;
      cd += any && legal ? 1 : 0;
    }
    filled.push(lines ? Math.round((255 * nz) / lines) : 0);
    code.push(lines ? Math.round((255 * cd) / lines) : 0);
  }
  return { bytes: ram.length, filled, code, regions, image: new Uint8Array(ram) };
}

function textOf(t: TimelineView, id: number): string {
  const row = id % t.rows;
  return id >= 0 && t.id[row] === id ? disassemble(t.word[row] ?? 0) : '';
}

function opOf(t: TimelineView, id: number): string {
  return textOf(t, id).split(' ')[0] ?? '';
}

function oooOf(v: OooView): OooSnap {
  const t = v.timeline;
  const { occ } = v;
  /** The mnemonic of the instruction in slot `k` of `ids` (-1: no slot). */
  const at = (ids: ArrayLike<number>, k: number): string => opOf(t, ids[k] ?? -1);
  const fetchQ = Array.from({ length: occ[0] ?? 0 }, (_, k) => at(v.fetchId, k));
  const decode = Array.from({ length: v.decodeId.length }, (_, k) => at(v.decodeId, k));
  const rob = Array.from({ length: v.robSize }, (_, k) => ({ op: at(v.robId, k), state: v.robState[k] ?? 0 }));
  const sched = Array.from({ length: v.schedSize }, (_, k) => ({ op: at(v.schedId, k), state: v.schedWhy[k] ?? 0 }));
  const units = Array.from({ length: v.unitId.length }, (_, k) => ({
    op: at(v.unitId, k),
    left: v.unitLeft[k] ?? 0,
    total: v.unitTotal[k] ?? 0,
  }));
  return {
    fetchQ,
    decode,
    rob,
    robHead: occ[5] ?? 0,
    robCount: occ[2] ?? 0,
    sched,
    units,
    fetchCap: v.fetchCap,
    stall: [v.stall[0] ?? 0, v.stall[1] ?? 0, v.stall[2] ?? 0],
  };
}

/** The recent cycles of an engine's timeline ring. */
export function traceOf(v: EngineView, end: number, want = TRACE_CYCLES): TraceSnap {
  const t = v.timeline;
  const n = Math.max(1, Math.min(want, t.cols, end));
  const rows: TraceSnap['rows'] = [];
  const CH = ' FDXMWxSRC';
  for (let r = 0; r < t.rows; r++) {
    const id = t.id[r] ?? -1;
    if (id >= 0) {
      let codes = '',
        any = false;
      for (let k = 0; k < n; k++) {
        const c = end - n + 1 + k;
        const code = c > 0 ? (t.codes[r * t.cols + (c % t.cols)] ?? 0) : 0;
        any ||= code !== 0;
        codes += CH[code] ?? ' ';
      }
      if (any) {
        const word = t.word[r] ?? 0;
        rows.push({ id, pc: t.pc[r] ?? 0, text: disassemble(word), codes, word });
      }
    }
  }
  rows.sort((a, b) => a.id - b.id);
  return { end, n, rows };
}

const isOooView = (v: EngineView): v is OooView => 'robId' in v;

export function pipeSnapOf(eng: PipelineEngine, ram?: Uint8Array, cycles = TRACE_CYCLES): PipeSnap {
  const v: EngineView = eng.view;
  const t = v.timeline;
  const stages: StageSnap[] = [];
  const n = 5 * v.width;
  for (let i = 0; i < n; i++) {
    const kind = v.stageKind[i] ?? 0;
    const id = v.stageId[i] ?? -1;
    const text = kind === 1 ? textOf(t, id) : '';
    stages.push({
      kind,
      id,
      op: text.split(' ')[0] ?? '',
      text,
      cause: v.stageCause[i] ?? 0,
      stalled: (v.stageStalled[i] ?? 0) !== 0,
    });
  }
  const ooo = isOooView(v) ? oooOf(v) : undefined;
  const trace = eng.cycle > 0 ? traceOf(v, eng.cycle, cycles) : undefined;
  return {
    width: v.width,
    stages: ooo ? [] : stages,
    ...(ooo ? { ooo } : {}),
    ...(trace ? { trace, ...(ram ? { stored: storedOf(eng, ram, eng.cycle - trace.n + 1) } : {}) } : {}),
  };
}
