// Game feature: the snapshot's keys (their stages) and the level block. snapshot.ts re-exports it, so every export is a `Game` method.

import { JobState, PchPhase } from '../../core/sim/memmap';
import { describeNeed, levelDef, MAX_LEVEL, needsMet } from '../../features/economy/sim/levels';
import type { Game } from './game';
import * as gameInternal from './internal';
import type { KeySnap, KeyStage, LevelSnap } from './types';

export function levelSnap(this: Game): LevelSnap {
  const lv = this.level;
  const def = levelDef(lv);
  const nextDef = lv < MAX_LEVEL ? levelDef(lv + 1) : null;
  const span = nextDef ? nextDef.threshold - def.threshold : 1;
  return {
    level: lv,
    name: def.name,
    clientBase: this.clientBase,
    floor: def.threshold,
    next: nextDef ? nextDef.threshold : null,
    progress: levelProgress(this.sandbox, !nextDef, (this.clientBase - def.threshold) / span),
    patienceMul: def.patienceMul,
    payMul: def.payMul,
    demandMul: def.demandMul,
    leveledUpAt: this.leveledUpAt,
    recentlyUnlocked: this.recentUnlocks.map((i) => ({ ...i })),
    upcoming: gameInternal.LEVEL_ROWS,
    sandbox: this.sandbox,
    classesOff: [...this.sandboxOff],
    kindsOff: [...this.sandboxKindsOff],
  };
}

/** 0 to 1 towards the next level: the sandbox has no progress, the top level is full. */
function levelProgress(sandbox: boolean, top: boolean, share: number): number {
  if (sandbox) {
    return 0;
  }
  return top ? 1 : Math.min(1, Math.max(0, share));
}

/** The key stage of a kernel job state. */
function byState(s: number): KeyStage {
  if (s === JobState.Result || s === JobState.Sending) {
    return 'result';
  }
  if (s === JobState.Running) {
    return 'running';
  }
  return s === JobState.Receiving ? 'ingesting' : 'queued';
}

export function stageOf(this: Game, k: gameInternal.Key, jobs: gameInternal.KernelJob[]): KeyStage {
  if (k.done) {
    return 'done';
  }
  const j = jobs.find((x) => x.key === k.id);
  if (this.offersQ.waiting().includes(k)) {
    return 'offer';
  }
  const down = this.downloads.find((t) => t.key === k);
  if (down) {
    return down.flow?.sending === false ? 'ingesting' : 'downloading'; // every segment is on the wire: the rest is the kernel's work
  }
  if (this.rx.includes(k)) {
    return 'ingesting';
  }
  if (this.spool.includes(k)) {
    if (this.uploads.some((t) => t.key === k)) {
      return 'uploading';
    }
    return j ? byState(j.state) : 'spooled';
  }
  if (k === this.plugged) {
    if (this.pch.flashing) {
      return 'flashing';
    }
    if (j) {
      return byState(j.state);
    }
    return this.pch.phase === PchPhase.OsIngest ? 'ingesting' : 'tray';
  }
  return j ? byState(j.state) : 'tray';
}

export function keySnap(this: Game, k: gameInternal.Key, jobs: gameInternal.KernelJob[]): KeySnap {
  const need = needsMet(k.needs, this.caps());
  const stage = this.stageOf(k, jobs);
  const sla = this.slaOf(k);
  return {
    stage,
    cls: k.cls,
    needs: k.needs.map((n) => describeNeed(n).short),
    runnable: need.ok,
    missing: need.missing,
    expiresTick: k.deadline,
    declinable:
      k !== this.plugged &&
      (stage === 'tray' || stage === 'offer' || stage === 'spooled' || (this.spool.includes(k) && stage === 'queued')),
    retired: k.retired,
    id: k.id,
    template: k.template,
    type: k.type,
    jobNo: k.jobNo,
    label: `#${String(k.jobNo).padStart(2, '0')} ${k.type}`,
    arrivalTick: k.arrival,
    deadlineTick: k.deadline,
    age: this.progress.poweredOn ? this.baseTick - k.arrival : 0,
    late: this.baseTick > k.deadline && this.progress.poweredOn,
    payoutEstimate: this.estimate(k),
    attempts: k.attempts,
    done: k.done,
    result: k.result,
    ...(sla === null ? {} : { slaTick: k.arrival + sla }),
    ...(stage !== 'tray' && stage !== 'offer' ? { startedAt: this.startOf(k) } : {}),
    ...(stage !== 'tray' && stage !== 'offer' && k.ranAt !== undefined
      ? { ranAt: Math.max(this.startOf(k), k.ranAt) }
      : {}),
    ...(k.reloaded ? { reloaded: true as const } : {}),
    ...(k.done ? { finishedAt: k.doneAt } : {}),
    ...(stage === 'running' ? this.liveOf(k) : {}),
  };
}
