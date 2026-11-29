// Game feature: the operating system's drives. The boot probe that mounts them, and whether a drive can serve now. Every
// export is a `Game` method (see game.ts; `os.ts` hands them on).

import { must } from '../../cpu/sim/must';
import * as storageFs from '../../storage/sim/fs';
import type { Game } from '@/worker/game/game';
import type { DriveMount } from '@/worker/game/internal';

/**
 * The OS probes every drive on the bus at boot (after POST). Each drive gets a scan, and a `dirty` one a repair pass
 * (a full pass on filesystem tier 1 and 2, a short journal replay from tier 3). The probes run in parallel, so the CPU
 * waits for the slowest. An unformatted drive stays unmounted. Returns the base ticks to wait. No OS: nothing mounts.
 */
export function startMountScan(this: Game): number {
  this.mounts.clear();
  const os = this.osPort() ? this.os : null;
  if (!os) {
    return 0;
  }
  const perTick = this.cfg.cpuCyclesPerClock;
  let longest = 0;
  for (const port of this.ports) {
    const disk = port.media;
    const dev = this.board.devices.find((d) => d.slot === port.name && d.id !== '' && this.disks.get(d.id) === disk);
    if (!disk || !dev) {
      continue;
    }
    if (disk.mount === 'unformatted') {
      this.mounts.set(dev.id, { phase: 'unmounted', scanTicks: 0, repairTicks: 0, left: 0 });
      continue;
    }
    if (disk.twin && os.spec.fsTier < 4) {
      this.mounts.set(dev.id, { phase: 'unmounted', scanTicks: 0, repairTicks: 0, left: 0 });
      continue;
    }
    const cost = storageFs.mountCost(disk, os.spec.fsTier >= 3);
    const scanTicks = Math.ceil(cost.scan / perTick);
    const repairTicks = disk.mount === 'dirty' ? Math.ceil(cost.repair / perTick) : 0;
    const left = scanTicks + repairTicks;
    this.mounts.set(dev.id, { phase: left > 0 ? 'scanning' : 'mounted', scanTicks, repairTicks, left });
    longest = Math.max(longest, left);
  }
  return longest;
}

/** One base tick of the boot probe: the scans count down, a repaired drive turns `clean`. */
export function mountTick(this: Game): void {
  for (const [id, m] of this.mounts) {
    if (m.left <= 0) {
      continue;
    }
    m.left--;
    const late = m.left > 0 ? 'repairing' : 'mounted';
    m.phase = m.left > m.repairTicks ? 'scanning' : late;
    if (m.left === 0 && m.repairTicks > 0) {
      const disk = this.disks.get(id);
      if (disk?.mount === 'dirty') {
        disk.mount = 'clean';
      }
    }
  }
}

/** Base ticks of boot probe still to run (the CPU waits for them). */
export function mountTicksLeft(this: Game): number {
  let n = 0;
  for (const m of this.mounts.values()) {
    n = Math.max(n, m.left);
  }
  return n;
}

/** Progress (0..1) of the slowest drive still being probed. */
export function mountProgress(this: Game): number {
  let slowest: DriveMount | null = null;
  for (const m of this.mounts.values()) {
    if (m.left > (slowest?.left ?? 0)) {
      slowest = m;
    }
  }
  return slowest ? 1 - slowest.left / (slowest.scanTicks + slowest.repairTicks) : 1;
}

/** The OS has the drive mounted. */
export function isMounted(this: Game, deviceId: string): boolean {
  return this.powered && this.mounts.get(deviceId)?.phase === 'mounted';
}

/** Whether a file of `kind` may go on this drive now: the OS is up with the drive mounted, the superblock is `clean` for a dataset, and the OS's filesystem tier allows datasets (tier 2+). */
export function driveCanHold(this: Game, deviceId: string, kind: storageFs.FileKind): boolean {
  const disk = this.disks.get(deviceId);
  const { os } = this;
  if (!disk || !os || !this.isMounted(deviceId)) {
    return false;
  }
  if (kind === 'dataset' && os.spec.fsTier < 2) {
    return false;
  }
  if (disk.twin && os.spec.fsTier < 4) {
    return false;
  }
  return storageFs.canHold(disk, kind);
}

/** The OS is up: the machine is on, booted into the kernel and past POST. */
export function osUp(this: Game): boolean {
  return this.os !== null && this.powered && this.pch.osMode && !this.postError;
}

/**
 * Whether a read of file `fileId` on drive `deviceId` can be served now. No when the drive is burnt or off the bus, the
 * OS is down, the drive is not mounted, the data is lost, or the drive queue is deeper than its `queueDepth`.
 */
export function canServe(this: Game, deviceId: string, fileId: number): boolean {
  if (!this.driveUp(deviceId)) {
    return false;
  }
  const disk = must(this.disks.get(deviceId), 'disk');
  const f = disk.fs.file(fileId);
  if (!f || f.lost) {
    return false;
  }
  const port = must(
    this.ports.find((p) => p.media === disk),
    'storage port',
  );
  return port.queueLoad() <= disk.queueDepth;
}

/** The drive can serve at all: not burnt, on the bus, the OS up and the drive mounted. */
export function driveUp(this: Game, deviceId: string): boolean {
  const dev = this.board.devices.find((d) => d.id === deviceId);
  const disk = this.disks.get(deviceId);
  if (!dev || !disk || dev.burnt === true) {
    return false;
  }
  const port = this.ports.find((p) => p.name === dev.slot);
  if (!port || port.media !== disk) {
    return false;
  }
  return this.osUp() && this.isMounted(deviceId);
}
