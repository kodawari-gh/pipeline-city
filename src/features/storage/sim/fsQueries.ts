// What the filesystem ledger can be asked: its files, usage, runs for the art and records for a save. DiskFs (fs.ts)
// adds everything that changes the ledger.

import type { Disk } from './disk';
import type { FileKind, FsFile, FsFileRecord, FsRun, FsUsage } from './fsTypes';

function toRecord(f: FsFile): FsFileRecord {
  const record: FsFileRecord = {
    id: f.id,
    owner: f.owner,
    kind: f.kind,
    extents: f.extents.map((e): [number, number] => [e.first, e.len]),
  };
  if (f.soft) {
    record.soft = true;
  }
  if (f.lost) {
    record.lost = true;
  }
  if (f.seed !== undefined) {
    record.seed = f.seed;
  }
  return record;
}

export class FsQueries {
  protected readonly files = new Map<number, FsFile>();
  /** Block -> id of the file that owns it (0 = none). */
  protected readonly owner: Int32Array;

  constructor(protected readonly disk: Disk) {
    this.owner = new Int32Array(disk.blocks);
  }

  /** A block no file owns and nothing was written to. */
  protected isFree(b: number): boolean {
    return this.owner[b] === 0 && !this.disk.isUsed(b) && !this.disk.blockLost(b);
  }

  /** The file that owns block `b` (file ids start at 1). */
  protected ownerOf(b: number): FsFile | undefined {
    return this.files.get(this.owner[b] ?? 0);
  }

  file(id: number): FsFile | undefined {
    return this.files.get(id);
  }

  list(kind?: FileKind): FsFile[] {
    const all = [...this.files.values()];
    return kind ? all.filter((f) => f.kind === kind) : all;
  }

  /** Blocks of a file that hold data. */
  filledBlocks(f: FsFile): number {
    if (!f.soft) {
      return f.extents.reduce((n, e) => n + e.len, 0);
    }
    let n = 0;
    for (const e of f.extents) {
      for (let b = e.first; b < e.first + e.len; b++) {
        if (this.disk.isUsed(b)) {
          n++;
        }
      }
    }
    return n;
  }

  usage(): FsUsage {
    const byKind = { os: 0, spool: 0, program: 0, dataset: 0, meta: 0 } satisfies Record<FileKind, number>;
    for (const f of this.files.values()) {
      byKind[f.kind] += this.filledBlocks(f);
    }
    const total = this.disk.blocks;
    return {
      totalBlocks: total,
      usedBlocks: this.disk.usedBlocks,
      freeBlocks: total - this.disk.usedBlocks,
      byKind,
      lostBlocks: this.lostBlocks(),
    };
  }

  /** Blocks a new file could take now: owned by no file, never written, not lost. */
  freeBlocks(): number {
    let n = 0;
    for (let b = 0; b < this.disk.blocks; b++) {
      if (this.isFree(b)) {
        n++;
      }
    }
    return n;
  }

  /** Blocks of files whose data is gone. */
  lostBlocks(): number {
    let n = 0;
    for (const f of this.files.values()) {
      if (f.lost) {
        for (const e of f.extents) {
          n += e.len;
        }
      }
    }
    return n;
  }

  /** The ledger as logical records for a save (no bytes), in file id order. */
  records(): FsFileRecord[] {
    return [...this.files.values()].toSorted((a, b) => a.id - b.id).map((f) => toRecord(f));
  }

  /** Runs `[first, len]` of blocks that hold data but are not covered by a file that reserves its blocks: the written part of soft files and stray writes. */
  writtenOutsideFiles(): [number, number][] {
    const out: [number, number][] = [];
    for (let b = 0; b < this.disk.blocks; b++) {
      if (!this.disk.isUsed(b)) {
        continue;
      }
      const f = this.ownerOf(b);
      if (f && !f.soft) {
        continue;
      }
      const last = out.at(-1);
      if (last && last[0] + last[1] === b) {
        last[1]++;
      } else {
        out.push([b, 1]);
      }
    }
    return out;
  }

  /** Every block of the drive as runs, in LBA order, for the art. Blocks written outside any file read as "meta". */
  runs(): FsRun[] {
    const out: FsRun[] = [];
    for (let b = 0; b < this.disk.blocks; b++) {
      const next = this.blockRun(b);
      const last = out.at(-1);
      if (
        last &&
        last.kind === next.kind &&
        last.file === next.file &&
        last.filled === next.filled &&
        last.start + last.len === b
      ) {
        last.len++;
      } else {
        out.push(next);
      }
    }
    return out;
  }

  /** Block `b` as a run of length 1. */
  private blockRun(b: number): FsRun {
    const run = (kind: FsRun['kind'], file: number, filled: boolean): FsRun => ({
      start: b,
      len: 1,
      kind,
      file,
      filled,
    });
    const f = this.ownerOf(b);
    const used = this.disk.isUsed(b);
    if (f?.lost === true) {
      return run('lost', f.id, true);
    }
    if (this.disk.blockLost(b)) {
      return run('bad', 0, false);
    }
    if (f) {
      return run(f.kind, f.id, f.soft ? used : true);
    }
    return used ? run('meta', 0, true) : run('free', 0, false);
  }

  /** 0 (all free space in one run) to 1 (free space in many small runs). */
  fragmentation(): number {
    let free = 0;
    let largest = 0;
    let run = 0;
    for (let b = 0; b < this.disk.blocks; b++) {
      if (this.isFree(b)) {
        free++;
        largest = Math.max(largest, ++run);
      } else {
        run = 0;
      }
    }
    return free === 0 ? 0 : 1 - largest / free;
  }
}
