// Worker-side logic without globals or timers, so it can be unit tested: message handling and the
// time-to-ticks accumulator. src/sim/worker.ts wires it to postMessage and setInterval.

import { Game } from './game/game';
import { CAMPAIGN_POWER_RATE, CAMPAIGN_START_MONEY } from '../features/economy/sim/economy';
import * as crashReports from './crash';
import type { FromSim, Speed, ToSim } from './protocol';

export interface HostState {
  game: Game | null;
  speed: Speed;
  /** Fractional base ticks owed (elapsed time x speed not yet simulated). */
  owed: number;
  /** A crash report not yet posted (`takeCrash`). */
  crash: crashReports.CrashReport | null;
}

/** Catch-up cap per call. The worker calls every 100 ms, so this is far above what 64x needs (6.4 ticks per call). */
const MAX_TICKS_PER_FRAME = 128;

export function newHost(): HostState {
  return { game: null, speed: 1, owed: 0, crash: null };
}

/** The sim threw: pause it, and keep a report of the state it died in for `takeCrash`. A throw while one is waiting is its echo and is dropped. */
export function recordCrash(state: HostState, e: unknown): void {
  state.speed = 0;
  if (state.crash) {
    return;
  }
  try {
    state.crash = crashReports.crashReport(state.game, e);
  } catch {
    state.crash = crashReports.crashReport(null, e);
  }
}

/** The crash message to post, once, or nothing. */
export function takeCrash(state: HostState): FromSim[] {
  const report = state.crash;
  state.crash = null;
  return report ? [{ type: 'crash', report }] : [];
}

type Action = Exclude<ToSim, { type: 'init' }>;
type Handler<M> = (g: Game, msg: M, state: HostState) => FromSim[];

/** Each message by its type. */
type Messages = { [K in Action['type']]: Extract<Action, { type: K }> };

/** What each message does to a started game. */
const HANDLERS: { [K in keyof Messages]: Handler<Messages[K]> } = {
  setSpeed: (g, msg, state) => {
    if (msg.speed === 64 && !g.sandbox) {
      return [{ type: 'error', message: 'setSpeed: 64x is for the sandbox only' }];
    }
    state.speed = msg.speed;
    return [];
  },
  step: (g, msg) => {
    const ran = g.stepCycles(msg.cycles);
    return [{ type: 'snapshot', snapshot: g.snapshotAfterStep(ran) }];
  },
  stepTick: (g) => {
    const c0 = g.cycleNow();
    g.advanceBaseTick();
    return [{ type: 'snapshot', snapshot: g.snapshotAfterStep(g.cycleNow() - c0) }];
  },
  stepGpu: (g, msg) => {
    g.stepGpu(msg.slot, msg.cycles);
    return [{ type: 'snapshot', snapshot: g.snapshot() }];
  },
  viewCore: (g, msg) => {
    g.setViewCore(msg.core);
    return [{ type: 'snapshot', snapshot: g.snapshot() }];
  },
  spawnKey: (g, msg) => refusable(g, 'spawnKey', g.spawnKey(msg.template, msg.scale)),
  clearQueue: (g) => refusable(g, 'clearQueue', g.clearQueue()),
  repairAll: (g) => refusable(g, 'repairAll', g.repairAll()),
  setReputation: (g, msg) => refusable(g, 'setReputation', g.setReputation(msg.value)),
  setLevel: (g, msg) => refusable(g, 'setLevel', g.setLevel(msg.level)),
  setJobClasses: (g, msg) => refusable(g, 'setJobClasses', g.setJobClasses(msg.off)),
  setJobKinds: (g, msg) => refusable(g, 'setJobKinds', g.setJobKinds(msg.off)),
  purchase: (g, msg) => refusable(g, `purchase ${msg.id}`, g.purchase(msg.id)),
  sell: (g, msg) => refusable(g, 'sell', g.sell(msg.invId)),
  cancelSwap: (g, msg) => refusable(g, 'cancelSwap', g.cancelSwap(msg.invId)),
  setCpuClock: (g, msg) => refusable(g, 'setCpuClock', g.setCpuClock(msg.clock)),
  setRamClock: (g, msg) => refusable(g, 'setRamClock', g.setRamClock(msg.deviceId, msg.clock)),
  install: (g, msg) => refusable(g, 'install', g.swapInstall(msg.invId, msg.slotId)),
  uninstall: (g, msg) => refusable(g, 'uninstall', g.uninstall(msg.deviceId)),
  connectCable: (g, msg) => refusable(g, 'connectCable', g.connectCable(msg.cable, msg.port)),
  disconnectCable: (g, msg) => refusable(g, 'disconnectCable', g.disconnectCable(msg.cable)),
  powerButton: (g) => refusable(g, 'powerButton', g.powerButton()),
  plugKey: (g, msg) => refusable(g, 'plugKey', g.plugAndBoot(msg.keyId)),
  ejectKey: (g) => refusable(g, 'ejectKey', g.ejectKey()),
  declineKey: (g, msg) => refusable(g, 'declineKey', g.declineKey(msg.keyId)),
  declineJob: (g, msg) => refusable(g, 'declineJob', g.declineJob(msg.id)),
  uninstallOs: (g) => refusable(g, 'uninstallOs', g.uninstallOs()),
  formatDrive: (g, msg) => refusable(g, 'formatDrive', g.formatDrive(msg.deviceId, msg.confirm)),
  setSpoolSlots: (g, msg) => refusable(g, 'setSpoolSlots', g.setSpoolSlots(msg.slots)),
  setDataReserve: (g, msg) => refusable(g, 'setDataReserve', g.setDataReserve(msg.deviceId, msg.blocks)),
  setSpoolAlloc: (g, msg) => refusable(g, 'setSpoolAlloc', g.setSpoolAlloc(msg.deviceId, msg.slots)),
  setSpoolDrive: (g, msg) => refusable(g, 'setSpoolDrive', g.setSpoolDrive(msg.deviceId, msg.on)),
  acceptContract: (g, msg) => refusable(g, 'acceptContract', g.acceptContract(msg.offerId, msg.deviceId)),
  ignoreContract: (g, msg) => refusable(g, 'ignoreContract', g.ignoreContract(msg.offerId)),
  powerCycle: (g) => {
    g.powerCycle();
    return [{ type: 'snapshot', snapshot: g.snapshot() }];
  },
  requestSave: (g) => [{ type: 'saved', save: g.toSave() }],
};

function startGame(msg: Extract<ToSim, { type: 'init' }>): Game {
  if (msg.save) {
    return Game.fromSave(msg.save, { powerRatePerWh: CAMPAIGN_POWER_RATE });
  }
  return new Game({
    seed: msg.seed ?? 1,
    sandbox: Boolean(msg.sandbox),
    preassembled: Boolean(msg.preassembled),
    maxed: Boolean(msg.maxed),
    ...(msg.sandbox === true
      ? {}
      : { economy: { startMoney: CAMPAIGN_START_MONEY, powerRatePerWh: CAMPAIGN_POWER_RATE } }),
  });
}

/** Runs the handler of `type`; the type parameter ties the handler to its message. */
function dispatch<K extends keyof Messages>(
  type: K,
  msg: Messages[K],
  { g, state }: { g: Game; state: HostState },
): FromSim[] {
  return HANDLERS[type](g, msg, state);
}

/** Apply one message; returns the replies to post. Never throws; a throw inside the sim also pauses it and adds a `crash` reply. */
export function handleMessage(state: HostState, msg: ToSim): FromSim[] {
  try {
    if (msg.type === 'init') {
      state.game = startGame(msg);
      state.owed = 0;
      state.speed = 1;
      return [{ type: 'ready' }, { type: 'snapshot', snapshot: state.game.snapshot() }];
    }
    const g = state.game;
    if (!g) {
      return [{ type: 'error', message: `${msg.type}: sim not started` }];
    }
    return dispatch(msg.type, msg, { g, state });
  } catch (error) {
    // A refused action returns a reason; a throw after the game started is a bug or a machine fault, so keep the state it died in.
    if (state.game && msg.type !== 'init') {
      recordCrash(state, error);
    }
    return [{ type: 'error', message: error instanceof Error ? error.message : String(error) }, ...takeCrash(state)];
  }
}

/** Reply to a game action: an error message if it was refused, then the new snapshot. */
function refusable(g: Game, what: string, r: { ok: boolean; reason?: string }): FromSim[] {
  const out: FromSim[] = [];
  if (!r.ok) {
    out.push({ type: 'error', message: `${what}: ${r.reason}` });
  }
  out.push({ type: 'snapshot', snapshot: g.snapshot() });
  return out;
}

/**
 * Advance by `elapsedMs` of wall time at the current speed (1 base tick per second at 1x). Catches up after a
 * throttled tab but at most `maxTicks` per call; time beyond that is dropped (offline catch-up is out of scope).
 * Returns the number of ticks simulated. Deterministic: the sim only sees whole base ticks.
 */
export function advance(state: HostState, elapsedMs: number, maxTicks = MAX_TICKS_PER_FRAME): number {
  const g = state.game;
  if (!g || state.speed === 0) {
    return 0;
  }
  state.owed += (Math.max(0, elapsedMs) / 1000) * state.speed;
  const n = Math.min(Math.floor(state.owed), maxTicks);
  state.owed -= n;
  if (state.owed >= 1) {
    state.owed -= Math.floor(state.owed); // drop the backlog beyond the cap
  }
  try {
    for (let i = 0; i < n; i++) {
      g.advanceBaseTick();
    }
  } catch (error) {
    recordCrash(state, error); // paused now: the worker posts the report instead of throwing again every 100 ms
  }
  return n;
}
