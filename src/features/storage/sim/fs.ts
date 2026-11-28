// The filesystem ledger of a Disk: which files own which blocks. The media layer (the Disk) always has it, with or
// without an OS. Only an OS may mount a drive and allocate on it (src/sim/game/os.ts); the kernel asm keeps raw LBAs.
// A file is a list of extents. Fixed regions (the boot image, the spool area) are created `at` an LBA; a `soft` file
// owns its blocks but marks the Disk's `used` bitmap only as they are written (the spool). Pure TS, see docs/OS.md.

import { BLOCK_BYTES } from '@/core/sim/memmap';
import type { Disk } from './disk';
import { FsQueries } from './fsQueries';
import type { Extent, FileKind, FsFile, FsFileRecord } from './fsTypes';

export type { FileKind, FsFile, FsFileRecord, FsRun, MountState } from './fsTypes';

export const FILE_KINDS: readonly FileKind[] = ['os', 'spool', 'program', 'dataset', 'meta'];

/** Whether the media accepts a file of this kind. Datasets need a `clean` drive; the OS tier check is the game's (`Game.driveCanHold`). */
export function canHold(disk: Disk, kind: FileKind): boolean {
  return kind === 'dataset' ? disk.mount === 'clean' : disk.mount !== 'unformatted';
}

/** Journal blocks an `os3`+ filesystem replays after a power cut. */
export const JOURNAL_BLOCKS = 4;
/** One bitmap block describes this many data blocks, so a scan reads `used / SCAN_SPAN` blocks. */
const SCAN_SPAN = 64;

/**
 * Device ticks of a boot probe: `scan` reads the allocation metadata (plus a seek for every extra run of data), `repair`
 * is the extra work a `dirty` drive needs: a full pass over the used blocks, or a short journal replay.
 */
export function mountCost(disk: Disk, journaled: boolean): { scan: number; repair: number } {
  const used = disk.usedBlocks;
  const dataRuns = disk.fs
    .runs()
    .filter((r) => r.kind !== 'free' && r.kind !== 'bad' && r.kind !== 'lost' && r.filled).length;
  const seeks = Math.max(0, dataRuns - 1) * disk.latencyTicks;
  const scan = used === 0 ? 0 : Math.ceil(used / SCAN_SPAN) * disk.blockTicks + seeks;
  const repair = journaled ? JOURNAL_BLOCKS * disk.blockTicks + disk.latencyTicks : used * disk.blockTicks + seeks;
  return { scan, repair };
}

export class DiskFs extends FsQueries {
  private nextId = 1;

  /** Forget every file (the drive was formatted). */
  clear(): void {
    this.files.clear();
    this.owner.fill(0);
    this.nextId = 1;
  }

  /** `blocks` free blocks taken first-fit, split over as many extents as it needs (null if the drive is too full). */
  private firstFit(blocks: number): Extent[] | null {
    const extents: Extent[] = [];
    let need = blocks;
    let b = 0;
    while (need > 0 && b < this.disk.blocks) {
      if (!this.isFree(b)) {
        b++;
        continue;
      }
      const first = b;
      while (b < this.disk.blocks && b - first < need && this.isFree(b)) {
        b++;
      }
      extents.push({ first, len: b - first });
      need -= b - first;
    }
    return need > 0 ? null : extents;
  }

  /** Add file `f` to the ledger: its blocks are owned by it and, unless it is soft, reserved on the disk. */
  private claim(f: FsFile): void {
    this.files.set(f.id, f);
    for (const e of f.extents) {
      for (let b = e.first; b < e.first + e.len; b++) {
        this.owner[b] = f.id;
      }
      if (!f.soft) {
        this.disk.reserve(e.first, e.len);
      }
    }
  }

  /**
   * Make a file of `blocks` blocks. With `at` it takes exactly that range (null if any block is taken). Without it, it
   * takes the free blocks first-fit and may split over several extents (null if the drive is too full).
   */
  // oxlint-disable-next-line eslint/max-params -- the OS, the contracts and the tests create files positionally
  create(
    owner: string,
    kind: FileKind,
    blocks: number,
    opts: { at?: number; soft?: boolean; seed?: number } = {},
  ): FsFile | null {
    if (blocks < 1 || (kind === 'dataset' && !canHold(this.disk, kind))) {
      return null;
    }
    const extents: Extent[] = [];
    if (opts.at === undefined) {
      const fit = this.firstFit(blocks);
      if (fit === null) {
        return null;
      }
      extents.push(...fit);
    } else {
      const first = opts.at;
      if (first < 0 || first + blocks > this.disk.blocks || this.disk.hasLostBlocks(first, blocks)) {
        return null;
      }
      for (let b = first; b < first + blocks; b++) {
        if (this.owner[b] !== 0 || (opts.soft !== true && this.disk.isUsed(b) && kind !== 'os')) {
          return null;
        }
      }
      extents.push({ first, len: blocks });
    }
    const f: FsFile = {
      id: this.nextId++,
      owner,
      kind,
      extents,
      soft: Boolean(opts.soft),
      lost: false,
      ...(opts.seed === undefined ? {} : { seed: opts.seed }),
    };
    this.claim(f);
    return f;
  }

  /** Write `bytes` into the file's blocks in order, as many as fit (no bus traffic: the media layer). Returns the bytes written. */
  write(id: number, bytes: Uint8Array): number {
    const f = this.files.get(id);
    if (!f || f.lost) {
      return 0;
    }
    let at = 0;
    for (const e of f.extents) {
      const n = Math.min(bytes.length - at, e.len * BLOCK_BYTES);
      if (n <= 0) {
        break;
      }
      this.disk.data.set(bytes.subarray(at, at + n), e.first * BLOCK_BYTES);
      at += n;
    }
    return at;
  }

  /** The bytes of a file, in extent order (null when it is gone or lost). */
  read(id: number): Uint8Array | null {
    const f = this.files.get(id);
    if (!f || f.lost) {
      return null;
    }
    const out = new Uint8Array(f.extents.reduce((n, e) => n + e.len, 0) * BLOCK_BYTES);
    let at = 0;
    for (const e of f.extents) {
      out.set(this.disk.data.subarray(e.first * BLOCK_BYTES, (e.first + e.len) * BLOCK_BYTES), at);
      at += e.len * BLOCK_BYTES;
    }
    return out;
  }

  /**
   * Put saved records back into this ledger and mark the `used` bitmap from them (a file that reserves its blocks marks them all; `written`
   * marks the blocks of soft files and stray writes). A record whose blocks are taken, out of range or on a different kind of the same id is
   * skipped. Returns how many files were restored.
   */
  restore(records: readonly FsFileRecord[], written: readonly [number, number][] = []): number {
    let n = 0;
    for (const r of records) {
      const extents = r.extents.map(([first, len]): Extent => ({ first, len }));
      const ok =
        r.id >= 1 &&
        !this.files.has(r.id) &&
        extents.length > 0 &&
        extents.every(
          (e) =>
            Number.isInteger(e.first) &&
            Number.isInteger(e.len) &&
            e.len >= 1 &&
            e.first >= 0 &&
            e.first + e.len <= this.disk.blocks,
        ) &&
        extents.every((e) => this.isUnowned(e));
      if (!ok) {
        continue;
      }
      const f: FsFile = {
        id: r.id,
        owner: r.owner,
        kind: r.kind,
        extents,
        soft: Boolean(r.soft),
        lost: Boolean(r.lost),
        ...(r.seed === undefined ? {} : { seed: r.seed }),
      };
      this.claim(f);
      this.nextId = Math.max(this.nextId, f.id + 1);
      n++;
    }
    for (const [first, len] of written) {
      this.disk.reserve(first, len);
    }
    return n;
  }

  /** No file owns a block of the extent. */
  private isUnowned(e: Extent): boolean {
    for (let b = e.first; b < e.first + e.len; b++) {
      if (this.owner[b] !== 0) {
        return false;
      }
    }
    return true;
  }

  /** Delete a file and free its blocks. */
  remove(id: number): boolean {
    const f = this.files.get(id);
    if (!f) {
      return false;
    }
    for (const e of f.extents) {
      for (let b = e.first; b < e.first + e.len; b++) {
        this.owner[b] = 0;
        this.disk.release(b);
      }
    }
    this.files.delete(id);
    return true;
  }

  /** The blocks `first..first+len` may have lost their data: mark the files on them lost. A lost OS or metadata block damages the filesystem. */
  loseBlocks(first: number, len: number): void {
    for (let b = first; b < Math.min(this.disk.blocks, first + len); b++) {
      if (!this.disk.blockLost(b)) {
        continue;
      }
      const f = this.ownerOf(b);
      if (f) {
        f.lost = true;
        if ((f.kind === 'os' || f.kind === 'meta') && this.disk.mount !== 'unformatted') {
          this.disk.mount = 'damaged';
        }
      } else if (this.disk.isUsed(b) && this.disk.mount !== 'unformatted') {
        this.disk.mount = 'damaged';
      }
    }
  }

  /** Mark one file lost. */
  lose(id: number): boolean {
    const f = this.files.get(id);
    if (!f || f.lost) {
      return false;
    }
    f.lost = true;
    return true;
  }

  /** Mark every file of `kind` lost (the drive burnt). Returns how many were newly lost. */
  loseKind(kind: FileKind): number {
    let n = 0;
    for (const f of this.files.values()) {
      if (f.kind === kind && !f.lost) {
        f.lost = true;
        n++;
      }
    }
    return n;
  }
}
