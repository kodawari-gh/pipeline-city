// Game feature: loading a save. Putting a parsed save back into a fresh game, one part at a time (docs/SAVE.md).
// The exports are `Game` methods (persist.ts re-exports them, see game.ts); the unexported helpers are the parts, run in order.

import {
  allCables,
  boardFromJson,
  fittedRadiator,
  isFanCable,
  legacyRadiatorSlots,
  pruneCables,
  radiatorSlot,
  sideMounts,
} from '../../features/board/sim';
import { generate } from '../../features/jobs/sim/gen';
import { JOB_ROW } from '../../core/sim/memmap';
import { getOsSpec } from '../../features/os/sim';
import { SANDBOX_MONEY } from '../../features/economy/sim/economy';
import type { Game } from './game';
import * as dexTable from '../../features/jobs/sim/jobdex';
import * as jobHistory from '../../features/jobs/sim/joblog';
import * as levelTable from '../../features/economy/sim/levels';
import type * as saveFormat from './save';

function restoreBoard(g: Game, s: saveFormat.SaveV5): void {
  g.board = boardFromJson(s.board);
  // a save from before the radiators: its liquid loop kept the cooling of a slim radiator, so it gets one for free (top fan mount if the case has one)
  legacyRadiatorSlots(g.board);
  if (g.board.devices.some((d) => d.spec === 'cooler2') && !fittedRadiator(g.board)) {
    g.board.devices.push({
      id: `dev${g.board.nextId++}`,
      spec: 'rad1',
      slot: radiatorSlot(sideMounts(g.board.caseTier, 'top').length > 0 ? 'top' : 'front'),
    });
  }
}

/** The sandbox's own edits: the pinned level and what is switched off (an id that no longer exists is dropped). */
function restoreSandbox(g: Game, s: saveFormat.SaveV5): void {
  if (s.sandboxLevel !== undefined) {
    g.sandboxLevel = s.sandboxLevel;
  }
  const classes = new Set<string>(levelTable.JOB_CLASSES.map((c) => c.id)),
    kinds = new Set(dexTable.JOB_DEX.filter((e) => e.planned !== true).map((e) => e.id));
  g.sandboxOff = new Set((s.sandboxOff ?? []).filter((id): id is levelTable.JobClassId => classes.has(id)));
  g.sandboxKindsOff = new Set((s.sandboxKindsOff ?? []).filter((id) => kinds.has(id)));
}

/** The random stream, the money, the counters and the parts in the drawer. */
function restoreCounters(g: Game, s: saveFormat.SaveV5): void {
  g.machine.prng.setState(s.prngState);
  g.money = g.sandbox ? SANDBOX_MONEY : s.money;
  if (g.sandbox) {
    restoreSandbox(g, s);
  }
  g.baseTick = s.baseTick;
  g.nextKeyId = s.nextKeyId;
  g.completed = s.completed;
  g.errors = s.errors;
  g.dropped = s.dropped;
  g.avgTurnaround = s.avgTurnaround;
  g.lastCompleted = s.lastCompleted && { ...s.lastCompleted };
  g.inventory = s.inventory.map((i) => ({ ...i }));
  g.nextInvId = s.nextInvId;
}

function restoreCables(g: Game, s: saveFormat.SaveV5): void {
  g.cables = { ...s.cables, pcmains: s.cables['pcmains'] ?? true, monmains: s.cables['monmains'] ?? true }; // a save from before the wall cords had them plugged
  pruneCables(g.board, g.cables); // (a cord belongs to its PSU or monitor: one that has none comes off)
  // a save from before the fan cables had the machine running: every fan it has is plugged (a machine that used to run is not locked out of POST)
  for (const [k, v] of Object.entries(allCables(g.board))) {
    if (isFanCable(k) && g.cables[k] === undefined) {
      g.cables[k] = v;
    }
  }
}

// oxlint-disable-next-line unicorn/prefer-structured-clone, typescript/no-unsafe-type-assertion -- a save is JSON data: structuredClone keeps what JSON drops, and JSON gives back the shape it was given
const jsonCopy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/** A saved job-log line that still has its id and type (the file is untrusted: a line may be null). */
const isLogEntry = (e: Partial<jobHistory.JobLogEntry> | null | undefined): boolean =>
  typeof e?.id === 'number' && typeof e.type === 'string';

/** The lessons done, the job almanac and the job log. */
function restoreHistory(g: Game, s: saveFormat.SaveV5): void {
  g.progress = { ...s.progress, mainsConnected: s.progress.mainsConnected ?? true }; // a save from before the cords needs no lesson on them
  // The first boot marks when clients start arriving; a save without the field (older v4) restarts it at the load tick.
  g.firstBootTick = s.progress.poweredOn ? (s.firstBootTick ?? s.baseTick) : null;
  g.declined = s.declined ?? 0;
  g.dex = s.jobDex ? jsonCopy(s.jobDex) : {};
  g.jobLog = Array.isArray(s.jobLog)
    ? jsonCopy(s.jobLog)
        .filter((e) => isLogEntry(e))
        .slice(-jobHistory.JOB_LOG_CAP)
    : [];
  g.expired = s.expired ?? 0;
}

/** The client base and the level (campaign only). */
function restoreLevel(g: Game, s: saveFormat.SaveV5): void {
  if (g.sandbox) {
    return;
  }
  if (s.clientBase !== undefined) {
    g.clientBase = s.clientBase;
    g.lvl = levelTable.levelFor(g.clientBase);
    g.levelTicks = Object.fromEntries(Object.entries(s.levelTicks ?? {}).map(([k, v]) => [Number(k), v]));
    return;
  }
  // A save from before levels: an average point per job so far, the level derived from it, no celebration. Parts
  // already installed stay (the level only gates what can be bought).
  g.clientBase = s.completed * 1.1;
  g.lvl = levelTable.levelFor(g.clientBase);
  g.levelTicks = { [g.lvl]: s.baseTick };
}

function restoreBill(g: Game, s: saveFormat.SaveV5): void {
  if (!s.bill || g.sandbox) {
    return;
  }
  const b = s.bill;
  g.wattTicks = b.wh * 3600;
  g.billedWh = b.billedWh;
  // A saved clock keeps its due tick; a save from before the bill starts its clock at the first tick (see `billTick`).
  g.nextBillTick = b.nextTick;
  g.unpaid = b.unpaid;
  g.unpaidSince = b.unpaidSince;
  g.powerCut = b.powerCut;
  g.billPaid = b.paid;
  g.lastBill = b.last && { ...b.last };
}

/** The plan, the router and the ethernet cable. */
function restoreNet(g: Game, s: saveFormat.SaveV5): void {
  if (s.net) {
    g.ispTier = s.net.ispTier;
    g.routerTier = s.net.routerTier;
    g.lan = s.net.lan;
    g.networkLinked = s.net.networkLinked;
    g.deadTicks = s.net.deadTicks;
  }
  if (g.lan !== null && g.lan !== '' && g.lan !== 'board' && !g.board.devices.some((d) => d.id === g.lan)) {
    g.lan = null;
  }
  if (!g.routerTier) {
    g.lan = null;
  }
  g.cables['lan'] = g.lan !== null;
}

/** The video cable's port (absent: the board's); a card that is not there any more puts it back. */
function restoreVideo(g: Game, s: saveFormat.SaveV5): void {
  g.video = typeof s.video === 'string' ? s.video : 'board';
  if (g.video !== 'board' && !g.videoCard()) {
    g.video = 'board';
    g.cables['video'] = false;
  }
}

/** The OS menu's settings, the OS, the drives and the contracts. */
function restoreOs(g: Game, s: saveFormat.SaveV5): void {
  g.osCfg = {
    spoolSlots: typeof s.osConfig?.spoolSlots === 'number' ? s.osConfig.spoolSlots : null,
    spoolOff: Array.isArray(s.osConfig?.spoolOff) ? [...s.osConfig.spoolOff] : [],
    spoolAlloc: { ...s.osConfig?.spoolAlloc },
    dataReserve: { ...s.osConfig?.dataReserve },
  };
  if (s.os) {
    const spec = getOsSpec(s.os.spec);
    if (!spec) {
      throw new Error(`save: unknown OS "${s.os.spec}"`);
    }
    g.formatOs({ os: spec, deviceId: s.os.deviceId, count: false });
  }
  if (s.disks) {
    g.restoreDisks(s.disks);
  }
  if (s.contracts) {
    g.restoreContracts(s.contracts);
  }
}

/** The key in the machine: its program is generated again and handed to the PCH. */
function restorePlugged(g: Game, p: saveFormat.SavedPlugged, legacyRetired: boolean): void {
  const key = g.rebuild(p);
  key.attempts = p.attempts;
  key.pluggedAt = p.pluggedAt;
  key.done = p.done;
  key.doneAt = p.doneAt;
  if (p.done && p.ranAt !== undefined) {
    key.ranAt = p.ranAt;
  }
  key.result = p.result;
  key.retired = p.retired ?? (legacyRetired && !p.done);
  key.reloaded = true;
  g.plugged = key;
  g.pchKey = {
    id: key.id,
    program: generate(key.template, key.seed, {
      row: JOB_ROW,
      scale: key.scale,
      hosted: true,
      gpu: g.gpuTarget(),
      npu: g.npuTarget(),
    }).program,
    done: key.done,
    result: key.result,
  };
  g.pch.plug(g.pchKey);
}

/** The waiting keys, the network's offers and spool, and the plugged key. */
function restoreKeys(g: Game, s: saveFormat.SaveV5): void {
  // A save from before the retired flag, whose link had been up: its USB keys are retired (the rule of the link's return).
  const legacyRetired = s.net?.networkLinked === true;
  try {
    g.tray.set(s.tray.map((k) => g.rebuild({ ...k, retired: k.retired ?? legacyRetired })));
    if (s.net) {
      g.offersQ.set(s.net.offers.map((k) => g.rebuild(k)));
      g.spool = s.net.spool.map((k) => g.rebuild(k));
      for (const k of g.spool) {
        k.reloaded = true;
      }
    }
    if (s.plugged) {
      restorePlugged(g, s.plugged, legacyRetired);
    }
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`save: cannot regenerate a key (${reason})`, { cause: error });
  }
}

/**
 * Put a parsed save into this fresh game (`Game.fromSave` builds the game and calls this). The machine loads powered off; a
 * plugged key stays plugged and its job restarts from boot at the next power-on.
 */
export function restoreSave(this: Game, s: saveFormat.SaveV5): void {
  restoreBoard(this, s);
  restoreCounters(this, s);
  restoreCables(this, s);
  restoreHistory(this, s);
  restoreLevel(this, s);
  restoreBill(this, s);
  restoreNet(this, s);
  restoreVideo(this, s);
  this.log = [];
  restoreOs(this, s);
  restoreKeys(this, s);
  if (s.tripped) {
    this.thermal.power = { ...this.thermal.power, tripped: true };
  }
  this.powered = false;
  this.syncStorage();
  this.syncGpus();
  this.syncNpus();
  this.syncTpm();
  this.syncRates(false);
  this.link = this.computeLink();
}
