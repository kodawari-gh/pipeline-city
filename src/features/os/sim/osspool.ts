// Game feature: the operating system's spool. Where the queue slots' program areas are on the drives, and the OS menu's
// settings for them. Every export is a `Game` method (see game.ts; `os.ts` hands them on).

import * as boardSim from '../../board/sim';
import { BLOCK_BYTES, SPOOL_PORT_SHIFT, STORAGE_PORTS } from '@/core/sim/memmap';
import { must } from '../../cpu/sim/must';
import type { Disk } from '../../storage/sim/storage';
import * as osSim from '.';
import type { Game } from '@/worker/game/game';
import type { Result } from '@/worker/game/types';

/** Why drive `d` holds no spool slot beyond the OS drive's own, or null when it may. `menuOff`: also refuse a drive the OS menu turned off (the layout does; the menu shows the other reasons only). */
export function spoolDriveWhy(this: Game, d: boardSim.InstalledDevice, menuOff = true): string | null {
  const os = must(this.os, 'installed OS'),
    s = boardSim.deviceSpec(d);
  if (menuOff && this.osCfg.spoolOff.includes(d.id)) {
    return 'turned off in the OS menu';
  }
  if (d.burnt === true) {
    return `${s.name} is burnt out`;
  }
  if (d.id === os.deviceId) {
    return null;
  }
  if (os.spec.fsTier < 2) {
    return `${os.spec.name} spools on its own drive only`;
  }
  if (s.kind === 'storage' && s.mirror === true) {
    return 'a RAID module holds data volumes only';
  }
  const disk = this.diskFor(d);
  if (disk.mount !== 'clean' || !STORAGE_PORTS.includes(d.slot)) {
    return 'not formatted clean';
  }
  return null;
}

/** The most queue slots now: the tier's default, or what the OS menu asks for (up to the job table). */
export function spoolTarget(this: Game): number {
  const os = must(this.os, 'installed OS').spec;
  return Math.max(1, Math.min(osSim.tableSlots(os), this.osCfg.spoolSlots ?? os.queueSlots));
}

/**
 * The biggest spool area of at most `n` slots that `disk` (on storage port `port`) holds in one run of blocks: made on the
 * drive, and returned as its spool-map entries (none when not even one slot fits).
 */
function spoolRun(disk: Disk, n: number, port: number): number[] {
  for (let k = n; k > 0; k--) {
    // one run of blocks, so the slots follow one another
    const f = disk.fs.create('os', 'spool', k * osSim.SPOOL_BLOCKS_PER_JOB, { soft: true });
    if (f && f.extents.length === 1) {
      const at = (port + 1) * 2 ** SPOOL_PORT_SHIFT + must(f.extents[0], 'spool extent').first;
      return Array.from({ length: k }, (_, i) => at + i * osSim.SPOOL_BLOCKS_PER_JOB);
    }
    if (f) {
      disk.fs.remove(f.id);
    }
  }
  return [];
}

/**
 * Where the queue slots' spool areas are: first the OS drive's own (`homeSlots`), then, from the paged OS on (filesystem tier 2), the free room of the other
 * data drives, fastest first, up to the wanted slots (`spoolTarget`). A small OS drive no longer caps the queue. A drive the OS menu turned off holds none.
 * The old spool areas on the other drives are dropped and made again, so a drive that was added, wiped, burnt or left dirty is taken into account.
 * Returns the spool map of the boot header and sets `queueSlots` and `spoolPlan`.
 */
export function layoutSpool(this: Game): number[] {
  const os = must(this.os, 'installed OS');
  const home = must(
    this.board.devices.find((d) => d.id === os.deviceId),
    'OS drive',
  );
  const first = Math.ceil(os.spec.diskBytes / BLOCK_BYTES);
  const target = this.spoolTarget();
  const map: number[] = [];
  const cap = osSim.tableSlots(os.spec);
  const alloc = this.osCfg.spoolAlloc;
  // A drive with an explicit allocation (disk allocation page) gets exactly that many slots, up to what fits and the kernel's table; the others share what the target leaves.
  const homeN = this.spoolDriveWhy(home) === null ? Math.min(os.homeSlots, alloc[home.id] ?? target, cap) : 0;
  for (let i = 0; i < homeN; i++) {
    map.push(first + i * osSim.SPOOL_BLOCKS_PER_JOB);
  }
  this.spoolPlan = [{ deviceId: home.id, slots: homeN }];
  const others = this.board.devices.filter((d) => d.id !== home.id && boardSim.deviceSpec(d).kind === 'storage');
  for (const d of others) {
    const fs = this.disks.get(d.id)?.fs;
    if (fs) {
      for (const f of fs.list('spool')) {
        fs.remove(f.id);
      }
    }
  }
  for (const d of others
    .filter((x) => this.spoolDriveWhy(x) === null)
    .toSorted((a, b) => boardSim.deviceSpec(b).tier - boardSim.deviceSpec(a).tier)) {
    const disk = this.diskFor(d);
    const port = STORAGE_PORTS.indexOf(d.slot);
    const own = alloc[d.id];
    const wanted = own === undefined ? target - map.length : Math.min(own, cap - map.length);
    const free = Math.max(0, disk.capacityBytes - disk.usedBytes - this.reserveLeft(d.id) * BLOCK_BYTES);
    const n = Math.min(wanted, Math.floor(free / (osSim.SPOOL_BLOCKS_PER_JOB * BLOCK_BYTES)));
    const run = spoolRun(disk, n, port);
    if (run.length > 0) {
      map.push(...run);
      this.spoolPlan.push({ deviceId: d.id, slots: run.length });
    }
  }
  if (map.length === 0) {
    // never none: the OS drive keeps one slot
    map.push(first);
    must(this.spoolPlan[0], 'spool plan').slots = 1;
  }
  os.queueSlots = map.length;
  return map;
}

/** OS menu: the most queue slots wanted (null: as many as the OS allows). Takes effect at the next power-on (at once while off). */
export function setSpoolSlots(this: Game, slots: number | null): Result<{ slots: number | null }> {
  if (!this.os) {
    return { ok: false, reason: 'no OS is installed' };
  }
  if (slots !== null && (!Number.isInteger(slots) || slots < 1)) {
    return { ok: false, reason: 'at least one queue slot' };
  }
  this.osCfg.spoolSlots =
    slots === null || slots === this.os.spec.queueSlots ? null : Math.min(slots, osSim.tableSlots(this.os.spec));
  if (!this.powered) {
    this.refreshBootImage();
  }
  return { ok: true, slots: this.osCfg.spoolSlots };
}

/** Disk allocation page: how many spool slots drive `deviceId` holds (null: automatic, the share the target leaves). Takes effect at the next power-on (at once while off). */
export function setSpoolAlloc(this: Game, deviceId: string, slots: number | null): Result<{ slots: number | null }> {
  if (!this.os) {
    return { ok: false, reason: 'no OS is installed' };
  }
  const d = this.board.devices.find((x) => x.id === deviceId);
  if (!d || boardSim.deviceSpec(d).kind !== 'storage') {
    return { ok: false, reason: 'no such drive' };
  }
  if (slots !== null && (!Number.isInteger(slots) || slots < 0)) {
    return { ok: false, reason: 'slots must be a whole number, 0 or more' };
  }
  if (slots === null) {
    Reflect.deleteProperty(this.osCfg.spoolAlloc, deviceId);
  } else {
    this.osCfg.spoolAlloc[deviceId] = slots;
  }
  if (!this.powered) {
    this.refreshBootImage();
  }
  return { ok: true, slots };
}

/** Blocks of datasets (cloud contracts) on drive `id`. */
export function datasetBlocks(this: Game, id: string): number {
  return (this.disks.get(id)?.fs.list('dataset') ?? []).reduce(
    (a, f) => a + f.extents.reduce((n, e) => n + e.len, 0),
    0,
  );
}

/** Blocks reserved for datasets on drive `id` and not filled yet: the spool may not take them. */
export function reserveLeft(this: Game, id: string): number {
  const r = this.osCfg.dataReserve[id];
  return r === undefined ? 0 : Math.max(0, r - this.datasetBlocks(id));
}

/** Disk allocation page: room reserved on drive `deviceId` for contract datasets (null: no reserve, datasets and spool share the free room). Cloud contracts use only this much on a drive that has a reserve. */
export function setDataReserve(this: Game, deviceId: string, blocks: number | null): Result<{ blocks: number | null }> {
  if (!this.os) {
    return { ok: false, reason: 'no OS is installed' };
  }
  const d = this.board.devices.find((x) => x.id === deviceId);
  if (!d || boardSim.deviceSpec(d).kind !== 'storage') {
    return { ok: false, reason: 'no such drive' };
  }
  if (blocks === null) {
    Reflect.deleteProperty(this.osCfg.dataReserve, deviceId);
  } else {
    if (!Number.isInteger(blocks) || blocks < 0) {
      return { ok: false, reason: 'the reserve must be a whole number of blocks, 0 or more' };
    }
    const disk = this.diskFor(d);
    const room = Math.floor((disk.capacityBytes - disk.usedBytes) / BLOCK_BYTES) + this.datasetBlocks(deviceId);
    if (blocks > room) {
      return { ok: false, reason: 'the drive has no room for that reserve' };
    }
    this.osCfg.dataReserve[deviceId] = blocks;
  }
  if (!this.powered) {
    this.refreshBootImage();
  }
  return { ok: true, blocks };
}

/** The most spool slots drive `d` can hold: its own room (the OS drive) or its free space (others), 0 when it may not. */
export function spoolDriveMax(this: Game, d: boardSim.InstalledDevice): number {
  const os = must(this.os, 'installed OS');
  if (this.spoolDriveWhy(d, false) !== null) {
    return 0;
  }
  if (d.id === os.deviceId) {
    return os.homeSlots;
  }
  const disk = this.diskFor(d);
  return Math.floor(
    Math.max(0, disk.capacityBytes - disk.usedBytes - this.reserveLeft(d.id) * BLOCK_BYTES) /
      (osSim.SPOOL_BLOCKS_PER_JOB * BLOCK_BYTES),
  );
}

/** OS menu: let a drive hold spool slots or not. Takes effect at the next power-on (at once while off). */
export function setSpoolDrive(this: Game, deviceId: string, on: boolean): Result<{ on: boolean }> {
  if (!this.os) {
    return { ok: false, reason: 'no OS is installed' };
  }
  const d = this.board.devices.find((x) => x.id === deviceId);
  if (!d || boardSim.deviceSpec(d).kind !== 'storage') {
    return { ok: false, reason: 'no such drive' };
  }
  const off = new Set(this.osCfg.spoolOff);
  if (on) {
    off.delete(deviceId);
  } else {
    off.add(deviceId);
  }
  this.osCfg.spoolOff = [...off];
  if (!this.powered) {
    this.refreshBootImage();
  }
  return { ok: true, on };
}
