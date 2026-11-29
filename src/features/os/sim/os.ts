// Game feature: the operating system. Installing it on a drive, formatting the drives and the boot area. Every export is a
// `Game` method (see game.ts); the spool, the kernel's jobs, the mounts and the snapshots have their own files.

import * as boardSim from '../../board/sim';
import { BLOCK_BYTES } from '@/core/sim/memmap';
import { must } from '../../cpu/sim/must';
import * as osSim from '.';
import type { Game } from '@/worker/game/game';
import type { InvItem } from '@/worker/game/internal';
import type { Result } from '@/worker/game/types';

export { freeKernelSlot, kernelJobs, kernelResult, returnSpool } from './osjobs';
export {
  canServe,
  driveCanHold,
  driveUp,
  isMounted,
  mountProgress,
  mountTick,
  mountTicksLeft,
  osUp,
  startMountScan,
} from './osmount';
export { fsCaps, keyActivity, keyIgnored, mountSnap, osSnap, spoolSnap, storageSnaps } from './ossnap';
export {
  datasetBlocks,
  layoutSpool,
  reserveLeft,
  setDataReserve,
  setSpoolAlloc,
  setSpoolDrive,
  setSpoolSlots,
  spoolDriveMax,
  spoolDriveWhy,
  spoolTarget,
} from './osspool';

/** Why the OS cannot go on this drive, or null. */
export function osBlock(this: Game, os: osSim.OsSpec, d: boardSim.InstalledDevice): string | null {
  const s = boardSim.deviceSpec(d);
  if (d.burnt === true) {
    return `${s.name} is burnt out`;
  }
  const ram = this.installedRamBytes();
  if (ram < os.minRamBytes) {
    return `${os.name} needs ${os.minRamBytes / 1024}K of RAM, only ${ram / 1024}K installed`;
  }
  if (os.needsMmu === true && !this.cpuHasMmu()) {
    return `${os.name} needs a CPU with an MMU (virtual memory): Tiny-5F or better`;
  }
  if (s.kind === 'storage' && s.mirror === true) {
    return `${os.name} cannot boot from a RAID module: it holds data volumes only`;
  }
  const disk = this.diskFor(d);
  const need = os.diskBytes + osSim.SPOOL_BLOCKS_PER_JOB * BLOCK_BYTES;
  if (disk.hasLostBlocks(0, Math.ceil(need / BLOCK_BYTES))) {
    return `${s.name} has bad blocks where ${os.name} must go`;
  }
  const free = disk.capacityBytes - disk.usedBytes;
  if (free < need) {
    return `${os.name} needs ${need / 1024}K free on ${s.name}, only ${Math.floor(free / 1024)}K free`;
  }
  return null;
}

/** Install the OS item on the first drive that can take it (or the drive in `slotId`). */
export function installOs(
  this: Game,
  { item, os, slotId }: { item: InvItem; os: osSim.OsSpec; slotId?: string | undefined },
): Result<{ deviceId: string | null; slot: string }> {
  if (this.powered) {
    return { ok: false, reason: 'power the machine off first' };
  }
  if (os.later === true) {
    return { ok: false, reason: `${os.name} is not available yet` };
  }
  if (this.os) {
    return { ok: false, reason: `${this.os.spec.name} is already installed: uninstall it first` };
  }
  const drives = this.board.devices.filter(
    (d) => boardSim.deviceSpec(d).kind === 'storage' && (slotId === undefined || d.slot === slotId),
  );
  if (drives.length === 0) {
    return {
      ok: false,
      reason: slotId === undefined ? 'install a storage drive first' : `no storage drive in slot "${slotId}"`,
    };
  }
  let why: string | null = null;
  for (const d of drives) {
    const block = this.osBlock(os, d);
    if (block !== null) {
      why ??= block;
      continue;
    }
    this.formatOs({ os, deviceId: d.id });
    this.removeItem(item.id);
    this.progress.osInstalled = true;
    this.note('install', `${os.name} installed on ${boardSim.deviceSpec(d).name}`);
    return { ok: true, deviceId: d.id, slot: d.slot };
  }
  return { ok: false, reason: must(why, 'reason') };
}

/** Write the boot image to the drive and record the OS (also used when loading a save, with `count` off). */
export function formatOs(
  this: Game,
  { os, deviceId, count = true }: { os: osSim.OsSpec; deviceId: string; count?: boolean },
): void {
  const dev = this.board.devices.find((d) => d.id === deviceId);
  if (!dev || boardSim.deviceSpec(dev).kind !== 'storage') {
    throw new Error('save: the OS drive is missing');
  }
  const disk = this.diskFor(dev);
  const osBlocks = Math.ceil(os.diskBytes / BLOCK_BYTES);
  const queueSlots = osSim.queueSlotsFor(os, disk.capacityBytes - disk.usedBytes - os.diskBytes, BLOCK_BYTES);
  if (queueSlots < 1) {
    throw new Error('save: the OS does not fit its drive');
  }
  disk.fs.clear();
  disk.mount = 'clean';
  disk.reserve(0, osBlocks);
  disk.fs.create('os', 'os', osBlocks, { at: 0 });
  disk.fs.create('os', 'spool', queueSlots * osSim.SPOOL_BLOCKS_PER_JOB, { at: osBlocks, soft: true });
  if (count) {
    disk.bytesWritten += os.diskBytes;
  }
  this.os = { spec: os, deviceId, queueSlots, homeSlots: queueSlots };
  // A new install adds the spool areas on the other drives now. A save load waits for power-on: the other drives' ledgers are not back yet.
  disk.poke(
    0,
    this.osBootImage(
      os,
      count
        ? this.layoutSpool()
        : Array.from({ length: queueSlots }, (_, i) => osBlocks + i * osSim.SPOOL_BLOCKS_PER_JOB),
    ),
  );
}

/** Why this drive cannot be formatted now, or null. Formatting needs an OS with allocation (filesystem tier 2+), a data drive and a powered-off machine. */
export function formatBlock(this: Game, deviceId: string): string | null {
  const dev = this.board.devices.find((d) => d.id === deviceId);
  if (!dev || boardSim.deviceSpec(dev).kind !== 'storage') {
    return 'no such drive';
  }
  if (dev.burnt === true) {
    return `${boardSim.deviceSpec(dev).name} is burnt out`;
  }
  if (this.powered) {
    return 'power the machine off first';
  }
  if (!this.os) {
    return 'needs an OS that can format drives: Paged OS 2.0 or better';
  }
  if (this.os.spec.fsTier < 2) {
    return `${this.os.spec.name} cannot format drives: Paged OS 2.0 or better`;
  }
  if (this.os.deviceId === deviceId) {
    return 'this drive holds the OS: uninstall the OS to wipe it';
  }
  return null;
}

/** Format a data drive with the OS's filesystem: the ledger is wiped and the drive turns `clean`. Datasets on it are lost, so they need `confirm`. */
export function formatDrive(this: Game, deviceId: string, confirm = false): Result<{ wiped: number }> {
  const why = this.formatBlock(deviceId);
  if (why !== null) {
    return { ok: false, reason: why };
  }
  const dev = must(
    this.board.devices.find((d) => d.id === deviceId),
    'drive',
  );
  const disk = this.disks.get(deviceId) ?? this.diskFor(dev);
  const wiped = disk.fs.list('dataset').length;
  if (wiped > 0 && !confirm) {
    return {
      ok: false,
      reason: `${wiped} dataset${wiped === 1 ? '' : 's'} on this drive would be lost: confirm to format`,
    };
  }
  disk.format();
  disk.mount = 'clean';
  this.note('install', `${boardSim.deviceSpec(dev).name} formatted`);
  return { ok: true, wiped };
}

/** Programs the OS runs at once on this machine: the paged OS uses a second core when the CPU has one, the preemptive OS up to two programs per logical core (docs/MULTICORE.md), every other tier its own number. */
export function osProgramSlots(this: Game, os: osSim.OsSpec): number {
  return osSim.programSlotsOn(os, this.cpuCores(), this.cpuLogicalCores());
}

/** The OS tier boots its multicore kernel on this machine: the paged OS with a second core, the preemptive OS with several logical cores. */
export function osSmp(this: Game, tier: number): boolean {
  return osSim.smpOn(tier, this.cpuCores(), this.cpuLogicalCores());
}

/** The boot area of `os` as this machine needs it (the paged OS has a multicore kernel for a CPU with two cores or more). */
export function osBootImage(this: Game, os: osSim.OsSpec, spoolMap: number[]): Uint8Array {
  return osSim.bootImage({
    queueSlots: spoolMap.length,
    programSlots: this.osProgramSlots(os),
    spoolLba: Math.ceil(os.diskBytes / BLOCK_BYTES),
    spoolBlocks: osSim.SPOOL_BLOCKS_PER_JOB,
    spoolMap,
    tier: os.tier,
    smp: this.osSmp(os.tier),
  });
}

/** Write the boot area again, so the kernel on the drive matches the CPU and the spool areas match the drives (the player may swap either after installing the OS). Only while off. */
export function refreshBootImage(this: Game): void {
  const { os } = this;
  const dev = os && this.board.devices.find((d) => d.id === os.deviceId);
  if (!os || !dev || dev.burnt === true) {
    return;
  }
  this.diskFor(dev).poke(0, this.osBootImage(os.spec, this.layoutSpool()));
}

/** Take the OS off its drive (back to the inventory; the drive is wiped). Only while off. */
export function uninstallOs(this: Game): Result<{ invId: string }> {
  if (this.powered) {
    return { ok: false, reason: 'power the machine off first' };
  }
  const { os } = this;
  if (!os) {
    return { ok: false, reason: 'no OS is installed' };
  }
  this.disks.get(os.deviceId)?.format();
  for (const [id, disk] of this.disks) {
    if (id !== os.deviceId) {
      for (const f of disk.fs.list('spool')) {
        disk.fs.remove(f.id); // (the spool areas on the other drives)
      }
    }
  }
  this.os = null;
  this.returnSpool();
  const invId = `inv${this.nextInvId++}`;
  this.inventory.push({ id: invId, spec: os.spec.id });
  this.note('install', `${os.spec.name} removed`);
  return { ok: true, invId };
}

/** Whether an OS is installed. */
export function hasOs(this: Game): boolean {
  return this.os !== null;
}
