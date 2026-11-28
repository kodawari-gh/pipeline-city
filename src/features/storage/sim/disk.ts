// The physical media of a drive: bytes, wear and bad blocks, plus the access statistics. The bus device that moves
// blocks is StoragePort in storage.ts. Pure TS, see docs/BOARD.md.

import { BLOCK_BYTES } from '@/core/sim/memmap';
import * as diskFs from './fs';
import { Prng } from '@/core/sim/prng';

/** Blocks per wear group: the wear counters and the bad-block marks are kept per group. */
const GROUP_BLOCKS = 8;

/** What a save keeps of the physical media: wear per group (sparse `[group, writes]`), bad groups and the mechanical-fault stream's state. */
export interface DiskMediaState {
  wear: [number, number][];
  bad: number[];
  rng: number;
}

export interface DiskOpts {
  /** Writes one 8-block group takes before it turns bad (each group varies by up to 20% around it). Default: never wears out. */
  enduranceBlocks?: number;
  /** Requests the drive queue holds before it stops serving reads in time. */
  queueDepth?: number;
  /** A seek costs time by LBA distance (a spinning disk) instead of a flat latency. */
  seekByDistance?: boolean | undefined;
  /** Chance per write that the group fails mechanically (a spinning disk). */
  mechBadRate?: number | undefined;
  /** Seeds the per-group endurance spread and the mechanical failures. */
  seed?: number;
  /** A mirrored module: a second set of media that every write goes to (docs/OS.md, RAID mirror). */
  mirror?: boolean | undefined;
}

/** What is physically in the drive: bytes plus the access statistics. */
export class Disk {
  readonly data: Uint8Array;
  readonly blocks: number;
  /** Blocks that hold data: written by a command, or reserved by the OS install. */
  private readonly used: Uint8Array;
  usedBlocks = 0;
  bytesRead = 0;
  bytesWritten = 0;
  /** Device ticks the port spent on commands. */
  busyTicks = 0;
  commands = 0;

  /** Which files own which blocks (docs/OS.md). The media always has it; only an OS allocates on it. */
  readonly fs: diskFs.DiskFs;
  /** The superblock's verdict. Stays with the drive; `formatOs` sets `clean`, a power cut during a write sets `dirty`. */
  mount: diskFs.MountState = 'unformatted';

  /** Requests waiting at the drive (reads the game queued, see `Game.canServe`). */
  queued = 0;
  readonly queueDepth: number;
  readonly enduranceBlocks: number;
  readonly seekByDistance: boolean;
  readonly seed: number;
  /** Writes each group took, and whether the group is bad. Physical: a format keeps them. */
  readonly wear: Uint32Array;
  private readonly bad: Uint8Array;
  private readonly limit: Uint32Array;
  badGroups = 0;
  /** The second member of a mirrored module (null on a plain drive); it has no ledger of its own. */
  readonly twin: Disk | null;
  private partner: Disk | null = null;
  private readonly mechBadRate: number;
  private readonly rng: Prng;

  // oxlint-disable-next-line eslint/max-params -- the game and the tests build a drive positionally
  constructor(
    readonly capacityBytes: number,
    readonly latencyTicks: number,
    readonly blockTicks: number,
    opts: DiskOpts = {},
  ) {
    this.blocks = Math.floor(capacityBytes / BLOCK_BYTES);
    this.data = new Uint8Array(this.blocks * BLOCK_BYTES);
    this.used = new Uint8Array(this.blocks);
    this.fs = new diskFs.DiskFs(this);
    this.enduranceBlocks = opts.enduranceBlocks ?? 1e9;
    this.queueDepth = opts.queueDepth ?? 4;
    this.seekByDistance = Boolean(opts.seekByDistance);
    this.mechBadRate = opts.mechBadRate ?? 0;
    this.seed = opts.seed ?? 1;
    const groups = Math.ceil(this.blocks / GROUP_BLOCKS);
    this.wear = new Uint32Array(groups);
    this.bad = new Uint8Array(groups);
    this.limit = new Uint32Array(groups);
    this.rng = new Prng(this.seed);
    this.twin =
      opts.mirror === true
        ? new Disk(capacityBytes, latencyTicks, blockTicks, {
            ...opts,
            mirror: false,
            seed: (this.seed ^ 0x9e_37_79_b9) >>> 0,
          })
        : null;
    this.twin?.pairWith(this);
  }

  private pairWith(partner: Disk): void {
    this.partner = partner;
  }

  get groups(): number {
    return this.wear.length;
  }

  /** The group `b` is in has failed (on this member alone). */
  isBad(b: number): boolean {
    return this.bad[Math.floor(b / GROUP_BLOCKS)] === 1;
  }

  /** The block's data is gone: bad here and, on a mirrored module, bad on the other member too. */
  blockLost(b: number): boolean {
    return this.isBad(b) && (!this.twin || this.twin.isBad(b));
  }

  /** Whether any block of the range has lost its data. */
  hasLostBlocks(first: number, len: number): boolean {
    for (let b = first; b < Math.min(this.blocks, first + len); b++) {
      if (this.blockLost(b)) {
        return true;
      }
    }
    return false;
  }

  /** Writes group `g` takes before it fails: the endurance spread +-20% by group, from the seed. */
  limitOf(g: number): number {
    let l = this.limit[g] ?? 0;
    if (l === 0) {
      l = Math.max(
        1,
        Math.round(this.enduranceBlocks * (0.8 + 0.4 * new Prng((this.seed + g * 2_654_435_761) >>> 0).next())),
      );
      this.limit[g] = l;
    }
    return l;
  }

  private wearOf(g: number): number {
    return this.wear[g] ?? 0;
  }

  /** This member's wear of group `g` against its endurance, 0..1. */
  private wornShare(g: number): number {
    return Math.min(1, this.wearOf(g) / this.limitOf(g));
  }

  /** How worn the media is, 0..100: the most worn group's writes against its endurance (no wear levelling; the worse member of a mirror). */
  get wearPct(): number {
    let worst = 0;
    for (let g = 0; g < this.groups; g++) {
      worst = Math.max(worst, this.wornShare(g));
    }
    return Math.max(100 * worst, this.twin?.wearPct ?? 0);
  }

  /** A write landed on `lba`: the group wears, and a worn-out group (or, on a spinning disk, a rare mechanical fault) turns bad. */
  noteWrite(lba: number): void {
    this.twin?.noteWrite(lba);
    const g = Math.floor(lba / GROUP_BLOCKS);
    if (this.bad[g] === 1) {
      return;
    }
    this.wear[g] = this.wearOf(g) + 1;
    if (this.wearOf(g) >= this.limitOf(g) || (this.mechBadRate > 0 && this.rng.next() < this.mechBadRate)) {
      this.failGroup(g);
    }
  }

  /** Wear of each group as a percent of its endurance, whole numbers (the worse member of a mirror). For the art. */
  wearGroups(): number[] {
    const out: number[] = [];
    for (let g = 0; g < this.groups; g++) {
      const own = Math.round(this.wornShare(g) * 100);
      const other = this.twin ? Math.round(this.twin.wornShare(g) * 100) : 0;
      out.push(this.bad[g] === 1 || this.twin?.bad[g] === 1 ? 100 : Math.max(own, other));
    }
    return out;
  }

  /** The media's logical state for a save: wear counters (only the groups that took writes), the bad groups, and the mechanical-fault stream. No bytes. */
  mediaState(): DiskMediaState {
    const wear: [number, number][] = [];
    const bad: number[] = [];
    for (let g = 0; g < this.groups; g++) {
      const writes = this.wearOf(g);
      if (writes !== 0) {
        wear.push([g, writes]);
      }
      if (this.bad[g] === 1) {
        bad.push(g);
      }
    }
    return { wear, bad, rng: this.rng.getState() };
  }

  /** Put a saved media state back (on a fresh disk). Groups out of range are ignored. It does not touch the ledger: lost files are saved as records. */
  restoreMedia(s: DiskMediaState): void {
    this.wear.fill(0);
    this.bad.fill(0);
    this.badGroups = 0;
    for (const [g, n] of s.wear) {
      if (g >= 0 && g < this.groups) {
        this.wear[g] = n;
      }
    }
    for (const g of s.bad) {
      if (g >= 0 && g < this.groups && this.bad[g] !== 1) {
        this.bad[g] = 1;
        this.badGroups++;
      }
    }
    this.rng.setState(s.rng);
  }

  /** Turn a group bad. The files with data on lost blocks are marked lost; a bad block under the OS or metadata damages the filesystem. */
  failGroup(g: number): void {
    if (this.bad[g] === 1) {
      return;
    }
    this.bad[g] = 1;
    this.badGroups++;
    (this.partner ?? this).fs.loseBlocks(g * GROUP_BLOCKS, GROUP_BLOCKS);
  }

  /** Delay in device ticks for a command at `lba` when the head is at `from`: flat, or scaled by the distance on a spinning disk. */
  seekTicks(from: number, lba: number): number {
    if (!this.seekByDistance) {
      return this.latencyTicks;
    }
    const frac = Math.abs(lba - from) / Math.max(1, this.blocks - 1);
    return Math.max(1, Math.round(this.latencyTicks * (0.3 + 1.4 * frac)));
  }

  isUsed(b: number): boolean {
    return this.used[b] === 1;
  }

  /** Mark a block as holding no data any more. */
  release(b: number): void {
    if (this.used[b] === 1) {
      this.used[b] = 0;
      this.usedBlocks--;
    }
  }

  /** Mark blocks as occupied (capacity the OS or its files take) without counting traffic. */
  reserve(first: number, count: number): void {
    for (let b = first; b < Math.min(this.blocks, first + count); b++) {
      this.markUsed(b);
    }
  }

  markUsed(b: number): void {
    if (this.used[b] !== 1) {
      this.used[b] = 1;
      this.usedBlocks++;
    }
  }

  /** Wipe the media (the OS was uninstalled). Traffic counters stay. */
  format(): void {
    this.data.fill(0);
    this.used.fill(0);
    this.usedBlocks = 0;
    this.fs.clear();
    this.mount = 'unformatted';
    this.queued = 0;
    this.twin?.format();
  }

  get usedBytes(): number {
    return this.usedBlocks * BLOCK_BYTES;
  }

  /** Put bytes straight into the media (the OS installer; not a bus access, so not counted as traffic). */
  poke(block: number, bytes: Uint8Array): void {
    this.data.set(bytes.subarray(0, Math.max(0, this.data.length - block * BLOCK_BYTES)), block * BLOCK_BYTES);
    this.reserve(block, Math.ceil(bytes.length / BLOCK_BYTES));
  }
}
