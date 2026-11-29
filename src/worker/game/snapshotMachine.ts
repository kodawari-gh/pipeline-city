// Snapshot parts of the running machine: the request on it, the chips, the power and boot state, and the patience, level and network block.
// Plain helpers for snapshot.ts, not `Game` methods.

import type * as boardSim from '../../features/board/sim';
import * as cpuEngines from '../../features/cpu/sim/engines';
import { must } from '../../features/cpu/sim/must';
import { PchPhase } from '../../core/sim/memmap';
import { postTicks } from '../../features/economy/sim/economy';
import type { Game } from './game';
import type * as gameInternal from './internal';
import type { Snapshot } from './types';

type Engine = cpuEngines.PipelineEngine | null;
type Cores = Snapshot['cores'] | null;

type QueuePart = Pick<
  Snapshot,
  'money' | 'sandbox' | 'cycle' | 'baseTick' | 'queueLength' | 'queueCap' | 'request' | 'boardTier' | 'caseTier'
>;

export function queuePart(game: Game, eng: Pick<cpuEngines.PipelineEngine, 'cycle'> | null): QueuePart {
  const { plugged } = game;
  return {
    money: game.money,
    sandbox: game.sandbox,
    cycle: game.machine.clock.ticks('cpu'),
    baseTick: game.baseTick,
    queueLength: game.tray.waiting().length,
    queueCap: game.cfg.queueCap,
    request: plugged && {
      id: plugged.id,
      template: plugged.template,
      arrivalTick: plugged.arrival,
      deadlineTick: plugged.deadline,
      payoutEstimate: game.estimate(plugged),
      engineCycle: eng ? eng.cycle : 0,
      attempts: plugged.attempts,
    },
    boardTier: game.board.tier,
    caseTier: game.board.caseTier,
  };
}

type MachinePart = Pick<Snapshot, 'pipe' | 'cores' | 'ram' | 'gpus' | 'npus' | 'tpm' | 'display' | 'counters'>;

export function machinePart(
  game: Game,
  at: { eng: Engine; cores: Cores; live: boolean; jobs: gameInternal.KernelJob[] },
): MachinePart {
  const { eng, cores } = at;
  const tpm = game.powered && game.tpm.present ? game.tpm.view() : null;
  return {
    pipe: pipeOf(game, cores, eng),
    ...(cores ? { cores } : {}),
    ram: game.powered ? game.ramSnap(at.jobs) : null,
    ...(game.powered && game.gpus.some((p) => p.present) ? { gpus: game.gpuSnaps() } : {}),
    ...(game.powered && game.npus.some((p) => p.present) ? { npus: game.npuSnaps() } : {}),
    ...(tpm ? { tpm } : {}),
    display: game.powered && at.live ? game.machine.display.text() : '',
    counters: countersOf(eng),
  };
}

function pipeOf(game: Game, cores: Cores, eng: Engine): Snapshot['pipe'] {
  if (cores) {
    return cores.tiles[must(cores.live[cores.selected], 'selected core').hw] ?? null;
  }
  return game.powered && eng?.view ? game.pipeSnap(game.viewEngine() ?? eng) : null;
}

/** Every engine counter by name, zero without an engine that has a view. */
function countersOf(eng: Engine): Snapshot['counters'] {
  return Object.fromEntries(cpuEngines.COUNTER_NAMES.map((n, i) => [n, eng?.view?.counters[i] ?? 0]));
}

type PowerPart = Pick<
  Snapshot,
  | 'phase'
  | 'phaseReason'
  | 'powered'
  | 'bootProgress'
  | 'monitorLive'
  | 'monitorPowered'
  | 'energy'
  | 'bill'
  | 'noPowerReason'
  | 'postBlocker'
>;

export function powerPart(
  game: Game,
  at: { phase: Snapshot['phase']; live: boolean; chk: ReturnType<typeof boardSim.bootCheck> },
): PowerPart {
  const { phase } = at;
  return {
    phase,
    phaseReason: phase === 'error' ? (game.postError?.reason ?? game.fault()) : null,
    powered: game.powered,
    bootProgress: game.bootProgress(phase),
    monitorLive: at.live,
    monitorPowered: Boolean(game.cables['monmains']),
    energy: { wallW: game.wallW, wh: game.wattTicks / 3600 },
    bill: game.billSnap(),
    noPowerReason: game.cutReason() ?? at.chk.noPower,
    postBlocker: at.chk.post?.reason ?? null,
  };
}

type StatusPart = Pick<
  Snapshot,
  | 'keyActivity'
  | 'haltReason'
  | 'keyIgnored'
  | 'autoEject'
  | 'pendingSwaps'
  | 'postFailed'
  | 'patience'
  | 'level'
  | 'expired'
  | 'declined'
  | 'postTicks'
  | 'net'
>;

export function statusPart(game: Game, at: { phase: Snapshot['phase']; jobs: gameInternal.KernelJob[] }): StatusPart {
  return {
    keyActivity: game.keyActivity(),
    haltReason: haltReasonOf(game, at.phase),
    keyIgnored: game.keyIgnored(),
    autoEject: game.cfg.autoEjectTicks > 0,
    pendingSwaps: game.pendingSwaps.map((p) => game.pendingSwapSnap(p)),
    postFailed: Boolean(game.postError),
    patience: {
      mul: game.patience(),
      targetTurnaround: game.targetTurnaround(),
      deadlineTicks: game.deadlineTicks(),
      sinceFirstBoot: game.sinceFirstBoot(),
    },
    level: game.levelSnap(),
    expired: game.expired,
    declined: game.declined,
    postTicks: postTicks(game.cfg, game.board),
    net: game.netSnap(at.jobs),
  };
}

function haltReasonOf(game: Game, phase: Snapshot['phase']): Snapshot['haltReason'] {
  if (phase !== 'halted') {
    return null;
  }
  return game.pch.phase === PchPhase.Halted ? 'job-done' : 'no-boot-media';
}
