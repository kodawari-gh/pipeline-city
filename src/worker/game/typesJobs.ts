// Snapshot shapes of jobs: a completed job, a key and its stages, and the player level. types.ts re-exports them.

import type { JobWindow } from '../../features/jobs/sim/joblog';
import type { ItemInfo, LevelRowSnap } from '../../features/economy/sim/levels';

export interface CompletedInfo {
  id: number;
  template: string;
  payout: number;
  /** Ticks from key arrival to key removal. */
  turnaround: number;
  /** Ticks from plugging the key in to the result being written (boot + program + result). */
  execTicks: number;
  late: boolean;
  attempts: number;
  /** Tick the key was removed. */
  completedAt: number;
}

/** Where a key's job stands. Legacy (no OS) keys are "tray", then "done" once the ROM wrote the result. */
export type KeyStage =
  | 'tray'
  | 'ingesting'
  | 'queued'
  | 'running'
  | 'result'
  | 'flashing'
  | 'done'
  | 'offer'
  | 'downloading'
  | 'spooled'
  | 'uploading';

export interface KeySnap {
  id: number;
  template: string;
  /** log, calc, checksum, scan. */
  type: string;
  /** The #NN the job prints on the monitor. */
  jobNo: number;
  /** "#72 scan". */
  label: string;
  arrivalTick: number;
  deadlineTick: number;
  /** Ticks since arrival. */
  age: number;
  /** Past the soft deadline (paid at the late factor). */
  late: boolean;
  /** Payout if served at the target turnaround. */
  payoutEstimate: number;
  attempts: number;
  /** Holds a result (only a plugged key can). */
  done: boolean;
  /** Result text on the key (when done). */
  result: string;
  /** With an OS: tray (not ingested), ingesting, queued/running/result (ingested: in the OS queue), flashing, done. */
  stage: KeyStage;
  /** Job class id: cli, scan, db, web, secure, gpu, npu, hpc. */
  cls: string;
  /** Short chips of what the job needs (`["OS", "SSD"]`), empty for a plain job. */
  needs: string[];
  /** The machine can run it now. An unrunnable job can be seen and declined but not plugged; it expires at `expiresTick`. */
  runnable: boolean;
  /** Long phrases of the unmet needs (`["a GPU"]`). */
  missing: string[];
  /** Tick the client takes an unrunnable job back (its deadline). */
  expiresTick: number;
  /** The job can be declined now (waiting: a tray key, or an ingested job that is not running yet). */
  declinable: boolean;
  /**
   * A retired USB key (docs/NETWORK.md "Retired keys"): no reputation hold, silent expiry, free decline. Optional and
   * additive: the sim always sets it; absent means false (old fixtures).
   */
  retired?: boolean;
  /** Web jobs only: the tick by which delivery pays in full (arrival plus the SLA); `payoutEstimate` falls after it. */
  slaTick?: number;
  /** The tick the machine took the job (key plugged, download begun); absent while it is still in the tray or on offer. */
  startedAt?: number;
  /** The tick the job first ran (the kernel began it); `startedAt` to here is the queue. Absent while queued and for older saves. */
  ranAt?: number;
  /** The game was loaded while the machine held this job: `live` counts only since the reload. */
  reloaded?: true;
  /** The tick the result was written, once it is. */
  finishedAt?: number;
  /** While it runs: what the engine has counted since the machine took it (the job log's window, still open). */
  live?: JobWindow;
  /** The job runs on a graphics card, so `live` is the host spinning, not the job's stalls. */
  gpu?: true;
}

/** The player level block (docs/PROGRESSION.md). In a sandbox `level` is the pinned rules level and `sandbox` is true. */
export interface LevelSnap {
  level: number;
  name: string;
  clientBase: number;
  /** Threshold of this level and of the next (null at the last level). */
  floor: number;
  next: number | null;
  /** 0..1 within the level. */
  progress: number;
  patienceMul: number;
  payMul: number;
  demandMul: number;
  /** Base tick of the latest level-up (for the celebration), null if none since the game started or loaded. */
  leveledUpAt: number | null;
  /** What the latest level-up unlocked (empty until one happens). */
  recentlyUnlocked: ItemInfo[];
  /** Every level, for the milestone screen. */
  upcoming: LevelRowSnap[];
  sandbox: boolean;
  /** Sandbox: the job classes switched off for the natural arrivals (empty elsewhere). */
  classesOff: string[];
  /** Sandbox: the kinds of job (job dex ids) switched off for the natural arrivals (empty elsewhere). */
  kindsOff: string[];
}
