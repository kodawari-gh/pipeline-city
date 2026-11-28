// The records of the filesystem ledger (fs.ts).

export type FileKind = 'os' | 'spool' | 'program' | 'dataset' | 'meta';

/** What the drive's superblock says. `dirty`: a write was cut by a power loss. `damaged`: bad blocks hit metadata. `unformatted`: no filesystem. */
export type MountState = 'clean' | 'dirty' | 'damaged' | 'unformatted';

/** A run of blocks a file owns. */
export interface Extent {
  first: number;
  len: number;
}

export interface FsFile {
  id: number;
  /** Who the data belongs to: "os" for system files, otherwise a client or contract id. */
  owner: string;
  kind: FileKind;
  extents: Extent[];
  /** Owns its blocks, but the `used` bitmap fills as they are written. */
  soft: boolean;
  /** The data is gone: bad blocks under it, or the drive burnt. The record stays in the ledger until it is removed. */
  lost: boolean;
  /** Seeds the content of a dataset, so a save keeps the seed and not the bytes. */
  seed?: number;
}

/** A file as a save keeps it: logical records only, extents as `[first, len]`. */
export interface FsFileRecord {
  id: number;
  owner: string;
  kind: FileKind;
  extents: [number, number][];
  soft?: true;
  lost?: true;
  seed?: number;
}

/** One run of blocks for the art: a file kind (or free), whether the blocks hold data, and the file it belongs to. */
export interface FsRun {
  start: number;
  len: number;
  kind: FileKind | 'free' | 'bad' | 'lost';
  /** 0 when free or bad. */
  file: number;
  /** The blocks hold data (always true except for the empty part of a soft file and for free runs). */
  filled: boolean;
}

export interface FsUsage {
  totalBlocks: number;
  usedBlocks: number;
  freeBlocks: number;
  byKind: Record<FileKind, number>;
  /** Blocks of files whose data is gone. */
  lostBlocks: number;
}
