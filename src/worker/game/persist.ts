// Game feature: the save. Writing the game's state out (docs/SAVE.md); putting a parsed save back into a fresh game is in persistRestore.ts.
// Every export is a `Game` method (see game.ts).

import { boardToJson, cablesOf, deviceSpec } from '../../features/board/sim';
import type * as contractBook from '../../features/economy/sim/contracts';
import type { Game } from './game';
import type { Key } from './internal';
import type * as dexTable from '../../features/jobs/sim/jobdex';
import type * as jobHistory from '../../features/jobs/sim/joblog';
import * as saveFormat from './save';

export { restoreContracts, restoreDisks } from './persistDisks';
export { restoreSave } from './persistRestore';

type Save = saveFormat.SaveV5;

const savedKey = (k: Key): saveFormat.SavedKey => ({
  id: k.id,
  template: k.template,
  seed: k.seed,
  scale: k.scale,
  arrival: k.arrival,
  deadline: k.deadline,
  cls: k.cls,
  retired: k.retired,
  ...(k.pluggedAt ? { pluggedAt: k.pluggedAt } : {}),
});

const savedPlugged = (p: NonNullable<Game['plugged']>): saveFormat.SavedPlugged => ({
  ...savedKey(p),
  attempts: p.attempts,
  pluggedAt: p.pluggedAt,
  done: p.done,
  doneAt: p.doneAt,
  result: p.result,
  ...(p.done && p.ranAt !== undefined ? { ranAt: p.ranAt } : {}),
});

type CounterFields =
  | 'version'
  | 'seed'
  | 'prngState'
  | 'money'
  | 'baseTick'
  | 'nextKeyId'
  | 'completed'
  | 'errors'
  | 'dropped'
  | 'avgTurnaround'
  | 'lastCompleted'
  | 'board'
  | 'inventory'
  | 'nextInvId';

const savedCounters = (g: Game): Pick<Save, CounterFields> => ({
  version: saveFormat.SAVE_VERSION,
  seed: g.seed,
  prngState: g.machine.prng.getState(),
  money: g.money,
  baseTick: g.baseTick,
  nextKeyId: g.nextKeyId,
  completed: g.completed,
  errors: g.errors,
  dropped: g.dropped,
  avgTurnaround: g.avgTurnaround,
  lastCompleted: g.lastCompleted && { ...g.lastCompleted },
  board: boardToJson(g.board),
  inventory: g.inventory.map((i) => ({ ...i })),
  nextInvId: g.nextInvId,
});

type MachineFields = 'cables' | 'tray' | 'plugged' | 'tripped' | 'progress' | 'os' | 'firstBootTick';

const savedMachine = (g: Game): Pick<Save, MachineFields> => ({
  cables: {
    ...g.cables,
    ...Object.fromEntries(cablesOf(g.board).map((c) => [c.id, Boolean(g.cables[c.id])])),
  }, // every cable of this case said outright (a missing fan cable reads as plugged: the saves from before them)
  tray: [...g.tray.waiting()].sort((a, b) => a.id - b.id).map(savedKey),
  plugged: g.plugged && savedPlugged(g.plugged),
  tripped: g.thermal.power.tripped,
  progress: { ...g.progress },
  os: g.os && { spec: g.os.spec.id, deviceId: g.os.deviceId },
  firstBootTick: g.firstBootTick,
});

const savedSandbox = (g: Game): Partial<Pick<Save, 'sandbox' | 'sandboxLevel' | 'sandboxOff' | 'sandboxKindsOff'>> =>
  g.sandbox
    ? {
        sandbox: true,
        sandboxLevel: g.sandboxLevel,
        ...(g.sandboxOff.size > 0 ? { sandboxOff: [...g.sandboxOff] } : {}),
        ...(g.sandboxKindsOff.size > 0 ? { sandboxKindsOff: [...g.sandboxKindsOff] } : {}),
      }
    : {};

type ClientFields = 'clientBase' | 'level' | 'levelTicks' | 'declined' | 'expired' | 'jobDex' | 'jobLog';

const savedClients = (g: Game): Pick<Save, ClientFields> => ({
  clientBase: g.clientBase,
  level: g.lvl,
  levelTicks: Object.fromEntries(Object.entries(g.levelTicks).map(([k, v]) => [k, v])),
  declined: g.declined,
  expired: g.expired,
  ...(Object.keys(g.dex).length > 0
    ? { jobDex: JSON.parse(JSON.stringify(g.dex)) as Record<string, dexTable.DexRecord> }
    : {}),
  ...(g.jobLog.length > 0 ? { jobLog: JSON.parse(JSON.stringify(g.jobLog)) as jobHistory.JobLogEntry[] } : {}),
});

const savedContracts = (g: Game): Pick<Save, 'contracts'> =>
  g.contracts.length > 0 || g.contractOffers.length > 0 || g.nextContractId > 1
    ? {
        contracts: {
          nextId: g.nextContractId,
          rng: g.contractRng.getState(),
          offers: JSON.parse(JSON.stringify(g.contractOffers)) as contractBook.ContractOffer[],
          active: JSON.parse(JSON.stringify(g.contracts)) as contractBook.Contract[],
        },
      }
    : {};

/** The OS menu's settings, only the ones that differ from the default (none: no block). */
function savedOsConfig({ osCfg }: Game): Pick<Save, 'osConfig'> {
  const config = {
    ...(osCfg.spoolSlots !== null ? { spoolSlots: osCfg.spoolSlots } : {}),
    ...(osCfg.spoolOff.length > 0 ? { spoolOff: [...osCfg.spoolOff] } : {}),
    ...(Object.keys(osCfg.spoolAlloc).length > 0 ? { spoolAlloc: { ...osCfg.spoolAlloc } } : {}),
    ...(Object.keys(osCfg.dataReserve).length > 0 ? { dataReserve: { ...osCfg.dataReserve } } : {}),
  };
  return Object.keys(config).length > 0 ? { osConfig: config } : {};
}

const savedBill = (g: Game): Pick<Save, 'bill'> =>
  g.sandbox
    ? {}
    : {
        bill: {
          wh: g.wattTicks / 3600,
          billedWh: g.billedWh,
          nextTick: g.nextBillTick,
          unpaid: g.unpaid,
          unpaidSince: g.unpaidSince,
          powerCut: g.powerCut,
          paid: g.billPaid,
          last: g.lastBill && { ...g.lastBill },
        },
      };

/** Config-only save (no pipeline, registers or RAM). See docs/SAVE.md. */
export function toSave(this: Game): Save {
  const disks = this.savedDisks();
  return {
    ...savedCounters(this),
    ...savedMachine(this),
    ...savedSandbox(this),
    ...savedClients(this),
    net: this.savedNet(savedKey),
    ...(disks.length > 0 ? { disks } : {}),
    ...savedContracts(this),
    ...(this.video !== 'board' ? { video: this.video } : {}),
    ...savedOsConfig(this),
    ...savedBill(this),
  };
}

/**
 * The drives as logical records (docs/SAVE.md "Disks"): each ledger file, the blocks written outside files, the mount flag, the wear and bad groups
 * of the media (and of a mirror's second member). Never bytes. A drive that holds nothing and never wore is left out.
 */
export function savedDisks(this: Game): saveFormat.SavedDisk[] {
  const out: saveFormat.SavedDisk[] = [];
  for (const d of this.board.devices) {
    if (deviceSpec(d).kind !== 'storage') {
      continue;
    }
    const disk = this.disks.get(d.id);
    if (!disk) {
      continue;
    }
    const media = disk.mediaState();
    const twin = disk.twin?.mediaState();
    const files = disk.fs.records();
    const worn =
      media.wear.length > 0 || media.bad.length > 0 || (twin && (twin.wear.length > 0 || twin.bad.length > 0));
    if (disk.mount === 'unformatted' && files.length === 0 && !worn) {
      continue;
    }
    const written = disk.fs.writtenOutsideFiles();
    out.push({
      deviceId: d.id,
      mount: disk.mount,
      files,
      ...(written.length > 0 ? { written } : {}),
      media,
      ...(twin ? { twin } : {}),
    });
  }
  return out;
}

/** The network block of the save: plan, router, cable, offers (downloads in flight restart as offers) and the spool. */
export function savedNet(this: Game, sk: (k: Key) => saveFormat.SavedKey): saveFormat.SavedNet {
  const offers = [...this.offersQ.waiting(), ...this.downloads.map((t) => t.key), ...this.rx].sort(
    (a, b) => a.id - b.id,
  );
  return {
    ispTier: this.ispTier,
    routerTier: this.routerTier,
    lan: this.lan,
    networkLinked: this.networkLinked,
    deadTicks: this.deadTicks,
    offers: offers.map(sk),
    spool: this.spool.map(sk),
  };
}
