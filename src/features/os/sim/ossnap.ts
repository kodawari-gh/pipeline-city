// Game feature: the operating system's snapshots, what the main thread sees of the drives, the OS and the USB key. Every
// export is a `Game` method (see game.ts; `os.ts` hands them on).

import * as boardSim from '../../board/sim';
import { BLOCK_BYTES, JobState, PchPhase } from '@/core/sim/memmap';
import { must } from '../../cpu/sim/must';
import type * as storageFs from '../../storage/sim/fs';
import * as osSim from '.';
import type { Game } from '@/worker/game/game';
import type { KernelJob } from '@/worker/game/internal';
import type { KeyActivity, OsJobSnap, OsSnap, StorageSnap } from '@/worker/game/types';

/** What the OS offers to data jobs now: its filesystem tier and the most free bytes on a drive that can hold a dataset (zero when the OS is down or no drive is mounted clean). */
export function fsCaps(this: Game): { fsTier: number; dataFreeBytes: number } {
  const { os } = this;
  if (!os || !this.osUp()) {
    return { fsTier: 0, dataFreeBytes: 0 };
  }
  let free = 0;
  let any = false;
  for (const d of this.board.devices) {
    if (boardSim.deviceSpec(d).kind !== 'storage' || !this.driveCanHold(d.id, 'dataset')) {
      continue;
    }
    any = true;
    free = Math.max(free, must(this.disks.get(d.id), 'disk').fs.freeBlocks() * BLOCK_BYTES);
  }
  return { fsTier: any ? os.spec.fsTier : 0, dataFreeBytes: free };
}

export function storageSnaps(this: Game): StorageSnap[] {
  return this.board.devices
    .filter((d) => boardSim.deviceSpec(d).kind === 'storage')
    .map((d) => {
      const s = boardSim.specOfDevice(d, 'storage');
      const disk = this.diskFor(d);
      const port = this.ports.find((p) => p.name === d.slot);
      const clk = this.thermal.state(d.id)?.effClock ?? 0;
      return {
        deviceId: d.id,
        slot: d.slot,
        spec: d.spec,
        name: s.name,
        burnt: d.burnt === true,
        capacityBytes: disk.capacityBytes,
        usedBytes: disk.usedBytes,
        bytesRead: disk.bytesRead,
        bytesWritten: disk.bytesWritten,
        busy: port?.isBusy === true && port.media === disk,
        latencyTicks: s.latencyTicks,
        blockTicks: s.blockTicks,
        bytesPerSecond: Math.round((clk * this.cfg.cpuCyclesPerClock * BLOCK_BYTES) / s.blockTicks),
        hasOs: this.os?.deviceId === d.id,
        fs: {
          runs: disk.fs.runs(),
          fragmentation: disk.fs.fragmentation(),
          byKind: disk.fs.usage().byKind,
          files: disk.fs.list().map((f) => ({ id: f.id, owner: f.owner, kind: f.kind, lost: f.lost })),
        },
        wear: disk.wearGroups(),
        headLba: port?.media === disk ? port.headLba : 0,
        cmds: port?.media === disk ? [...port.cmds] : [],
        wearPct: Math.round(disk.wearPct * 10) / 10,
        badGroups: disk.badGroups + (disk.twin?.badGroups ?? 0),
        lostBlocks: disk.fs.lostBlocks(),
        queueDepth: disk.queueDepth,
        queued: port ? port.queueLoad() : 0,
        mirror: disk.twin !== null,
        mount: this.mountSnap(d.id, disk.mount),
        format: { why: this.formatBlock(d.id), datasets: disk.fs.list('dataset').length },
      };
    });
}

export function mountSnap(this: Game, deviceId: string, state: storageFs.MountState): StorageSnap['mount'] {
  const m = this.powered ? this.mounts.get(deviceId) : undefined;
  if (!m) {
    return { state, phase: 'unmounted', progress: 0 };
  }
  const total = m.scanTicks + m.repairTicks;
  return { state, phase: m.phase, progress: total > 0 ? 1 - m.left / total : 1 };
}

/** The OS menu's job list: the running job, the waiting ones in order, then the results that are not sent yet. */
function queueRows(game: Game, jobs: KernelJob[]): OsJobSnap[] {
  const running = jobs.find((j) => j.state === JobState.Running);
  const queued = jobs.filter((j) => j.state === JobState.Queued).toSorted((a, b) => a.seq - b.seq);
  const results = jobs
    .filter((j) => j.state === JobState.Result || j.state === JobState.Sending)
    .toSorted((a, b) => a.seq - b.seq);
  const label = (id: number): string => {
    const k = game.plugged?.id === id ? game.plugged : game.spool.find((x) => x.id === id);
    return k ? game.keySnap(k, jobs).label : `key ${id}`;
  };
  const row = (j: KernelJob, state: OsJobSnap['state'], ahead: number): OsJobSnap => ({
    slot: j.slot,
    keyId: j.key,
    label: label(j.key),
    state,
    persisted: true,
    ahead,
  });
  return [
    ...(running ? [row(running, 'running', 0)] : []),
    ...queued.map((j, i) => row(j, 'queued', i + (running ? 1 : 0))),
    ...results.map((j) => row(j, 'result', -1)),
  ];
}

/** One drive's row on the OS menu's disk allocation page. */
function driveConfig(
  game: Game,
  os: NonNullable<Game['os']>,
  d: boardSim.InstalledDevice,
): NonNullable<OsSnap['config']>['drives'][number] {
  const s = boardSim.deviceSpec(d);
  const home = d.id === os.deviceId;
  const disk = game.diskFor(d);
  const reserve = game.osCfg.dataReserve[d.id];
  return {
    deviceId: d.id,
    slot: d.slot,
    name: s.name,
    tier: s.tier,
    home,
    on: !game.osCfg.spoolOff.includes(d.id),
    why: game.spoolDriveWhy(d, false),
    slots: game.spoolPlan.find((p) => p.deviceId === d.id)?.slots ?? (home ? os.homeSlots : 0),
    freeBytes: disk.capacityBytes - disk.usedBytes,
    alloc: game.osCfg.spoolAlloc[d.id] ?? null,
    maxSlots: game.spoolDriveMax(d),
    needsFormat: !home && disk.mount !== 'clean' && d.burnt !== true,
    formatWhy: game.formatBlock(d.id),
    reserveBytes: reserve === undefined ? null : reserve * BLOCK_BYTES,
    dataBytes: game.datasetBlocks(d.id) * BLOCK_BYTES,
    capacityBytes: disk.capacityBytes,
    usedBytes: disk.usedBytes,
    osBytes: home ? os.spec.diskBytes : 0,
  };
}

export function osSnap(this: Game, jobs: KernelJob[]): OsSnap | null {
  const { os } = this;
  if (!os) {
    return null;
  }
  const dev = must(
    this.board.devices.find((d) => d.id === os.deviceId),
    'OS drive',
  );
  const spool = this.spoolSnap();
  return {
    spec: os.spec.id,
    tier: os.spec.tier,
    name: os.spec.name,
    deviceId: os.deviceId,
    slot: dev.slot,
    programSlots: this.osProgramSlots(os.spec),
    queueSlots: os.queueSlots,
    up: this.powered && this.pch.osMode && !this.postError,
    queue: queueRows(this, jobs),
    runningKeyId: jobs.find((j) => j.state === JobState.Running)?.key ?? null,
    spool,
    spoolFull: spool.full,
    config: {
      spoolWanted: this.osCfg.spoolSlots,
      spoolMax: osSim.tableSlots(os.spec),
      spoolAuto: os.spec.queueSlots,
      drives: this.board.devices
        .filter((d) => boardSim.deviceSpec(d).kind === 'storage')
        .map((d) => driveConfig(this, os, d)),
    },
  };
}

export function spoolSnap(this: Game): OsSnap['spool'] {
  const slotBytes = osSim.SPOOL_BLOCKS_PER_JOB * BLOCK_BYTES;
  const { os } = this;
  const slots = os?.queueSlots ?? 0;
  const used = Math.min(slots, this.reserved());
  const dev = os && this.board.devices.find((d) => d.id === os.deviceId);
  const free = dev ? this.diskFor(dev).capacityBytes - this.diskFor(dev).usedBytes : 0;
  return { slotBytes, slots, used, freeBytes: free, full: slots > 0 && used >= slots };
}

/** Without an OS the ROM looks at the port once at boot: a key that is in the port after that is never read. */
export function keyIgnored(this: Game): boolean {
  const k = this.plugged;
  return k !== null && !k.done && this.powered && !this.os && !this.postError && this.currentPhase() === 'halted';
}

export function keyActivity(this: Game): KeyActivity {
  const k = this.plugged;
  if (!k) {
    return 'none';
  }
  if (k.done) {
    return 'done';
  }
  if (this.pch.flashing) {
    return 'flashing';
  }
  if (!this.pch.ready) {
    return 'enumerating';
  }
  return this.pch.phase === PchPhase.OsIngest ? 'ingesting' : 'none';
}
