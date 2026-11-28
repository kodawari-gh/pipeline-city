// Game feature: the snapshot. Everything the UI and renderer see each tick, assembled from the other features' state.
// The parts: snapshotMachine.ts and snapshotPlayer.ts (plain helpers). The re-exports are snapshotBoard.ts and
// snapshotJobs.ts. Every export of this file, re-exports included, is a `Game` method (see game.ts).

import type { Engine } from '../../core/sim/engine';
import * as boardSim from '../../features/board/sim';
import type * as cpuEngines from '../../features/cpu/sim/engines';
import { STEP_TRACE_CYCLES, TRACE_CYCLES } from '../../features/cpu/sim/pipesnap';
import type { Game } from './game';
import { machinePart, powerPart, queuePart, statusPart } from './snapshotMachine';
import { boardPart, purchasesOf, recordPart, shelfPart } from './snapshotPlayer';
import type { Snapshot } from './types';

export { boardSnap, deviceSnap, pendingSwapSnap, slotSnaps } from './snapshotBoard';
export { keySnap, levelSnap, stageOf } from './snapshotJobs';

/** The reference engine keeps no view. */
const isTimed = (e: Engine | null): e is cpuEngines.PipelineEngine => e !== null && 'view' in e;

export function snapshot(this: Game): Snapshot {
  const raw = this.machine.engine;
  const eng = isTimed(raw) ? raw : null;
  // a multicore CPU: every hardware core's pipeline, and `pipe` is the selected one's (the same object, so it crosses the thread boundary once)
  const cores = this.powered && eng?.view && this.machine.cores.length > 1 ? this.coresSnap() : null;
  const rep = this.reputation();
  const purchases = purchasesOf(this);
  const phase = this.currentPhase();
  const live = this.monitorLive();
  const chk = boardSim.bootCheck(this.board, this.cables);
  const jobs = this.kernelJobs();
  return {
    ...queuePart(this, raw),
    ...machinePart(this, { eng, cores, live, jobs }),
    ...recordPart(this, rep),
    ...boardPart(this, purchases),
    ...powerPart(this, { phase, live, chk }),
    ...shelfPart(this, jobs),
    ...statusPart(this, { phase, jobs }),
  };
}

/** A snapshot that carries the cycles of a step (up to `STEP_TRACE_CYCLES`), for the die and the Trace panel to show one by one. */
export function snapshotAfterStep(this: Game, cycles: number): Snapshot {
  this.traceCycles = Math.max(TRACE_CYCLES, Math.min(STEP_TRACE_CYCLES, cycles));
  try {
    return this.snapshot();
  } finally {
    this.traceCycles = TRACE_CYCLES;
  }
}
