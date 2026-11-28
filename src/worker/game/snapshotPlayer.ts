// Snapshot parts of the player's side: the records, the board and the shop, and the inventory, cables, keys and drives.
// Plain helpers for snapshot.ts, not `Game` methods.

import * as boardSim from '../../features/board/sim';
import { Counter } from '../../features/cpu/sim/engines';
import { catalog } from '../../features/economy/sim/economy';
import { dexState, JOB_DEX } from '../../features/jobs/sim/jobdex';
import type { Game } from './game';
import type * as gameInternal from './internal';
import type { PurchaseSnap, Snapshot } from './types';

type RecordPart = Pick<
  Snapshot,
  | 'completed'
  | 'errors'
  | 'faults'
  | 'mmu'
  | 'eccCorrected'
  | 'health'
  | 'dex'
  | 'jobLog'
  | 'contracts'
  | 'bitFlips'
  | 'dropped'
  | 'lastCompleted'
  | 'avgTurnaround'
  | 'reputation'
  | 'demandRate'
>;

export function recordPart(game: Game, reputation: Snapshot['reputation']): RecordPart {
  return {
    completed: game.completed,
    errors: game.errors,
    faults: game.faults,
    ...(game.machine.mmu.tlbEntries > 0 ? { mmu: mmuOf(game) } : {}),
    eccCorrected: game.eccCorrected,
    health: game.health(),
    dex: JOB_DEX.map((e) => {
      const r = game.dex[e.id];
      return { id: e.id, state: dexState(e, r), runs: r?.runs ?? 0, best: r?.best ?? 0, seenTick: r?.seen ?? 0 };
    }),
    jobLog: game.jobLog.map((e) => ({ ...e })),
    contracts: game.contractsSnap(),
    bitFlips: game.bitFlips,
    dropped: game.dropped,
    lastCompleted: game.lastCompleted && { ...game.lastCompleted },
    avgTurnaround: game.avgTurnaround,
    reputation,
    demandRate: game.demand(),
  };
}

function mmuOf(game: Game): NonNullable<Snapshot['mmu']> {
  const { mmu } = game.machine;
  return {
    tlb: mmu.tlbEntries,
    hits: game.mmuCount(Counter.TlbHits),
    misses: game.mmuCount(Counter.TlbMisses),
    faults: mmu.faults,
    on: mmu.enabled,
  };
}

type BoardPart = Pick<Snapshot, 'devices' | 'board' | 'power' | 'cpuClock' | 'purchases' | 'pendingPurchases'>;

export function boardPart(game: Game, purchases: PurchaseSnap[]): BoardPart {
  return {
    devices: game.board.devices.map((d) => game.deviceSnap(d)),
    board: game.boardSnap(),
    power: { ...game.thermal.power },
    cpuClock: cpuClockOf(game),
    purchases,
    pendingPurchases: [],
  };
}

/** The clock of the (first) CPU and its range, null without a CPU that has one. */
function cpuClockOf(game: Game): Snapshot['cpuClock'] {
  const [cpu] = boardSim.findDevices(game.board, 'cpu');
  const spec = cpu ? boardSim.deviceSpec(cpu) : undefined;
  return cpu && spec?.clock ? { value: cpu.clock ?? spec.clock.base, min: spec.clock.min, max: spec.clock.max } : null;
}

/** The shop: every part, then the operating systems, routers and plans; each is locked below its level. */
export function purchasesOf(game: Game): PurchaseSnap[] {
  const parts = catalog().map((s): PurchaseSnap => {
    const price = game.cost(s.price);
    return { id: s.id, name: s.name, kind: s.kind, price, affordable: game.money >= price };
  });
  const purchases = [...parts, ...game.extraOffers().map((o) => offerSnap(game, o))];
  for (const p of purchases) {
    const lock = game.levelLock(p.id);
    if (lock) {
      p.locked = lock;
    }
  }
  return purchases;
}

function offerSnap(game: Game, o: PurchaseSnap): PurchaseSnap {
  const p: PurchaseSnap = { id: o.id, name: o.name, kind: o.kind, price: o.price, affordable: game.money >= o.price };
  if (o.blocked !== undefined && o.blocked !== '') {
    p.blocked = o.blocked;
  }
  if (o.later === true) {
    p.later = true;
  }
  if (o.description !== undefined && o.description !== '') {
    p.description = o.description;
  }
  return p;
}

type ShelfPart = Pick<
  Snapshot,
  'inventory' | 'slots' | 'cables' | 'videoPort' | 'tray' | 'plugged' | 'progress' | 'log' | 'storage' | 'os'
>;

export function shelfPart(game: Game, jobs: gameInternal.KernelJob[]): ShelfPart {
  const { plugged } = game;
  return {
    inventory: game.inventorySnap(),
    slots: game.slotSnaps(),
    // The PCIe lead is listed only while a card asks for it (or it is plugged): a machine with no accelerator has no such cable to show.
    cables: cableSnaps(game),
    videoPort: game.video,
    tray: game.tray.waiting().map((k) => game.keySnap(k, jobs)),
    plugged: plugged && game.keySnap(plugged, jobs),
    progress: { ...game.progress },
    log: game.log.map((e) => ({ ...e })),
    storage: game.storageSnaps(),
    os: game.osSnap(jobs),
  };
}

function cableSnaps(game: Game): Snapshot['cables'] {
  return boardSim
    .cablesOf(game.board)
    .filter((c) => Boolean(game.cables[c.id]) || boardSim.cableNeeded(game.board, c.id))
    .map((c) => cableSnap(game, c));
}

function cableSnap(game: Game, c: ReturnType<typeof boardSim.cablesOf>[number]): Snapshot['cables'][number] {
  const connected = Boolean(game.cables[c.id]);
  const blocked = blockedOf(game, c.id);
  const snap: Snapshot['cables'][number] = { id: c.id, name: c.name, connected };
  if (blocked !== null && blocked !== '' && !connected) {
    snap.blocked = blocked;
  }
  return snap;
}

/** Why a cable cannot be plugged: the LAN lead also needs a router. */
function blockedOf(game: Game, id: Parameters<typeof boardSim.cableBlocked>[1]): string | null {
  if (id !== 'lan') {
    return boardSim.cableBlocked(game.board, id);
  }
  return game.routerTier === 0 ? 'needs a router next to the monitor' : null;
}
