// Snapshot shapes of storage, cloud-storage contracts, the OS and its health panel. types.ts re-exports them.

import type { FileKind, FsRun, MountState } from '../../features/storage/sim/fs';
import type { StorageCmd } from '../../features/storage/sim/storage';

/** A storage device and its live statistics. */
export interface StorageSnap {
  deviceId: string;
  /** Board slot id (sata0, sata1, m20). */
  slot: string;
  spec: string;
  name: string;
  burnt: boolean;
  capacityBytes: number;
  usedBytes: number;
  bytesRead: number;
  bytesWritten: number;
  /** The drive is working on a command right now. */
  busy: boolean;
  /** Device ticks for a non-sequential access, and per 256-byte block. */
  latencyTicks: number;
  blockTicks: number;
  /** Streaming throughput in bytes per second at the current effective clock. */
  bytesPerSecond: number;
  /** The OS lives on this device. */
  hasOs: boolean;
  /** What the blocks hold, as runs in LBA order (docs/OS.md, filesystem). */
  fs: {
    runs: FsRun[];
    fragmentation: number;
    byKind: Record<FileKind, number>;
    files: { id: number; owner: string; kind: FileKind; lost: boolean }[];
  };
  /** Wear of each 8-block group, percent of its endurance (the worse member of a mirror). */
  wear: number[];
  /** The block the head (or the last command) rests on: the HDD art seeks to it. */
  headLba: number;
  /** The last commands the drive ran, oldest first: the art replays them (what, where, the seek and transfer ticks). */
  cmds: StorageCmd[];
  /** Wear 0..100 (writes against endurance), bad 8-block groups (both members of a mirror), and blocks of files whose data is lost. */
  wearPct: number;
  badGroups: number;
  lostBlocks: number;
  /** Requests the drive queue holds before reads miss, how many are ahead now, and whether this is a mirrored (RAID 1) module. */
  queueDepth: number;
  queued: number;
  mirror: boolean;
  /** The drive's superblock verdict (stays with the drive), the OS's mount phase for it this boot, and the scan or repair progress (0..1). */
  mount: { state: MountState; phase: MountPhase; progress: number };
  /** Formatting this drive: why it cannot be done now (null = it can), and how many datasets a format would lose. */
  format: { why: string | null; datasets: number };
}

/** An open contract offer, with where it would go (or why it cannot go anywhere). */
export interface ContractOfferSnap {
  id: number;
  kind: string;
  name: string;
  client: string;
  hot: boolean;
  bytes: number;
  duration: number;
  readEvery: number;
  /** Lowest storage tier of the drive that may hold it. */
  minDriveTier: number;
  /** Dollars per tick held on a plain drive and on mirrored storage; the fee per missed read; the penalty if the data is lost. */
  rate: number;
  mirrorRate: number;
  fee: number;
  penalty: number;
  /** Ticks until it goes away. */
  expiresIn: number;
  canAccept: boolean;
  why: string | null;
  /** The drive it would go on if accepted now. */
  deviceId: string | null;
  /** Every drive and whether it could hold it (null = yes). */
  drives: { deviceId: string; name: string; why: string | null }[];
}

/** A contract running: the dataset on its drive, its health, the next read and the income. */
export interface ContractSnap {
  id: number;
  kind: string;
  name: string;
  client: string;
  hot: boolean;
  deviceId: string;
  drive: string;
  bytes: number;
  mirrored: boolean;
  duration: number;
  /** Ticks left to hold. */
  left: number;
  /** `ok`: reads can be served now. `unservable`: the OS is down, the drive is not mounted or its queue is full. `lost`: the data is gone. */
  health: 'ok' | 'unservable' | 'lost';
  /** Ticks until the next read request, and the reads waiting for the drive. */
  nextRead: number;
  pending: number;
  served: number;
  missed: number;
  maxMisses: number;
  rate: number;
  earned: number;
  fees: number;
}

export interface ContractsSnap {
  open: boolean;
  offers: ContractOfferSnap[];
  active: ContractSnap[];
}

/** The OS's view of a drive this boot: `unmounted` (no OS up, or the drive is unformatted), then `scanning`, `repairing` and `mounted`. */
export type MountPhase = 'unmounted' | 'scanning' | 'repairing' | 'mounted';

/** One line of the health panel. */
export interface HealthItem {
  level: 'ok' | 'warn' | 'bad';
  text: string;
}

/** One ingested job in the OS queue. */
export interface OsJobSnap {
  /** Kernel table slot (0..7). */
  slot: number;
  keyId: number;
  label: string;
  state: 'queued' | 'running' | 'result';
  /** The job sits in the spool on the drive (always true: every kernel queue row is spooled). */
  persisted: boolean;
  /** 0 = running now or next to run; counts queued jobs ahead of it. Results awaiting delivery use -1. */
  ahead: number;
}

export interface OsSnap {
  spec: string;
  tier: number;
  name: string;
  /** Storage device and slot it is installed on. */
  deviceId: string;
  slot: string;
  /** Programs the kernel may run at once (1 for v1). */
  programSlots: number;
  /** Jobs the queue can hold (OS tier field, bounded by disk space). */
  queueSlots: number;
  /** The kernel is up (booted and powered). */
  up: boolean;
  queue: OsJobSnap[];
  runningKeyId: number | null;
  /** The job spool on the drive (docs/NETWORK.md "Spool"). `used` counts spooled jobs and the slots reserved for downloads. */
  spool: { slotBytes: number; slots: number; used: number; freeBytes: number; full: boolean };
  /** The spool is full (same as `spool.full`, as a chip field). Optional and additive: absent means false. */
  spoolFull?: boolean;
  /** The OS menu: the spool settings and, per drive, whether it may hold spool slots, why not, and how many it holds now (docs/OS.md "OS menu"). Optional and additive. */
  config?: {
    /** Most queue slots wanted (null: as many as the OS allows) and the most this OS allows. */
    spoolWanted: number | null;
    spoolMax: number;
    /** The slots the automatic setting uses (the OS tier's default); `spoolMax` is the most the job table holds. */
    spoolAuto?: number;
    drives: {
      deviceId: string;
      slot: string;
      name: string;
      tier: number;
      home: boolean;
      on: boolean;
      why: string | null;
      slots: number;
      freeBytes: number;
      alloc: number | null;
      maxSlots: number;
      needsFormat: boolean;
      formatWhy: string | null;
      reserveBytes: number | null;
      dataBytes: number;
      capacityBytes: number;
      usedBytes: number;
      osBytes: number;
    }[];
  };
}
