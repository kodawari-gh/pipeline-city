// The job log's records and phases: what one entry holds, the counter window of a run and where a job's time went.

import { COUNTER_NAMES } from '../../cpu/sim/engines/view';

const COUNTER_INDEX = new Map<string, number>(COUNTER_NAMES.map((n, i) => [n, i]));

/** How a job ended. */
/**
 * How a job ended. A cloud-storage contract (docs/JOBS.md "Contracts") ends as `completed` (held to its end), `lost` (its data was lost) or
 * `breached` (too many reads missed).
 */
export type JobOutcome = 'done' | 'expired' | 'declined' | 'lost' | 'breached' | 'completed';

/** What a contract log entry adds: who, where, how it went. `type` is the contract kind (`cloud.archive`, `cloud.hot`), `payout` the net money. */
interface ContractLogInfo {
  client: string;
  /** Name of the drive that held the data. */
  drive: string;
  blocks: number;
  mirrored: boolean;
  served: number;
  missed: number;
  /** Hold pay and bonus, and the fees and penalty paid (all dollars). */
  earned: number;
  fees: number;
}

/** What the engine counted between the job being taken and its result landing. It is the whole machine, so with several programs running it is shared. */
export interface JobWindow {
  cycles: number;
  retired: number;
  /** Stall cycles by cause. */
  stallLoad: number;
  stallData: number;
  stallFlush: number;
  stallStruct: number;
  stallCache: number;
  cacheHits: number;
  cacheMisses: number;
  tlbMisses: number;
  pageFaults: number;
}

export interface JobLogEntry {
  /** Key id (the job number on the monitor is separate). */
  id: number;
  /** Job type id (the almanac's id: "log", "db.index", ...). */
  type: string;
  scale: number;
  outcome: JobOutcome;
  /** Base ticks: the client's key arrived, the machine took it (key plugged, or the download began), the result landed, the client collected it. */
  arrival: number;
  start: number;
  /** The tick the job first ran (the kernel began it, or the plug without an OS): `start` to here is the queue phase. Absent on older saves and when the run was never seen. */
  ran?: number;
  finish: number;
  end: number;
  deadline: number;
  payout: number;
  late: boolean;
  attempts: number;
  /** OS tier installed when it ended (0 none). */
  os: number;
  /** The job's work ran on a graphics card (the host only spun on its status), so the window's CPU stalls are not the job's. Absent on older saves. */
  gpu?: true;
  /** The game was loaded while this job was on the machine: `win` counts only since the reload (the counters restart), and there is none if the result was already in. */
  reloaded?: true;
  /** Absent for jobs that never ran, and when the machine rebooted mid-job. */
  win?: JobWindow | undefined;
  /** Set on a contract entry (outcome `completed`, `lost` or `breached`). The job fields then read: arrival = accepted, finish = the contract end, end = settled. */
  contract?: ContractLogInfo;
}

/** How many entries the game keeps and sends. */
export const JOB_LOG_CAP = 60;

/** The counter names a window is made of, in the order `windowOf` reads them. */
export const WINDOW_COUNTERS = [
  'cycles',
  'retired',
  'stallLoad',
  'stallData',
  'stallFlush',
  'stallStruct',
  'stallCache',
  'cacheHits',
  'cacheMisses',
  'tlbMisses',
  'pageFaults',
] as const;

/** The change in the counters between two readings, or undefined when they went backwards (the machine was reset in between). */
export function windowOf(before: readonly number[] | undefined, after: readonly number[]): JobWindow | undefined {
  if (!before || before.length !== after.length) {
    return undefined;
  }
  const w: Record<string, number> = {};
  for (const n of WINDOW_COUNTERS) {
    // oxlint-disable-next-line typescript/no-non-null-assertion -- the index map holds every window counter
    const i = COUNTER_INDEX.get(n)!;
    // oxlint-disable-next-line typescript/no-non-null-assertion -- both readings hold every counter: their lengths match
    const d = after[i]! - before[i]!;
    if (d < 0) {
      return undefined;
    }
    w[n] = d;
  }
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the loop has filled every counter of a window
  return w as unknown as JobWindow;
}

export interface Phases {
  wait: number;
  queue: number;
  run: number;
  collect: number;
  total: number;
}

/**
 * Where a finished job's time went: waiting for the machine to take it, queued inside the machine (USB or download ingest, spool, the
 * kernel queue: from taken until it first ran), running, and the result waiting to be collected. An entry without `ran` (an older save)
 * has no queue phase: its run reads from the machine taking the job, as it always did.
 */
export function phasesOf(e: JobLogEntry): Phases {
  if (e.outcome !== 'done') {
    return {
      wait: Math.max(0, e.end - e.arrival),
      queue: 0,
      run: 0,
      collect: 0,
      total: Math.max(0, e.end - e.arrival),
    };
  }
  const wait = Math.max(0, e.start - e.arrival),
    collect = Math.max(0, e.end - e.finish);
  const ran = e.ran === undefined ? e.start : Math.min(Math.max(e.start, e.ran), Math.max(e.start, e.finish));
  const queue = ran - e.start,
    run = Math.max(0, e.finish - ran);
  return { wait, queue, run, collect, total: wait + queue + run + collect };
}

/** A job still on the machine, as the key snapshot shows it (docs/JOBS.md "On the machine now"). */
export interface LiveShape {
  arrivalTick: number;
  deadlineTick: number;
  startedAt?: number;
  ranAt?: number;
  finishedAt?: number;
  live?: JobWindow;
  gpu?: true;
  reloaded?: true;
}

/** Where a job's time has gone so far: waiting for the machine, queued in it, running on it, and (once the result is written) the result waiting to be collected. */
export function livePhases(k: LiveShape, now: number): Phases {
  const at = Math.max(k.arrivalTick, now);
  if (k.startedAt === undefined) {
    return { wait: at - k.arrivalTick, queue: 0, run: 0, collect: 0, total: at - k.arrivalTick };
  }
  const start = Math.min(Math.max(k.arrivalTick, k.startedAt), at);
  const fin = k.finishedAt === undefined ? at : Math.min(Math.max(start, k.finishedAt), at);
  const ran = k.ranAt === undefined ? start : Math.min(Math.max(start, k.ranAt), fin);
  const wait = start - k.arrivalTick,
    queue = ran - start,
    run = fin - ran,
    collect = at - fin;
  return { wait, queue, run, collect, total: wait + queue + run + collect };
}
