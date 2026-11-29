// The shapes of a save, current and old. save.ts re-exports the ones other files use.

import type * as boardSim from '../../features/board/sim';
import type * as contractBook from '../../features/economy/sim/contracts';
import type { JobLogEntry } from '../../features/jobs/sim/joblog';
import type * as fileSystem from '../../features/storage/sim/fs';
import type { DiskMediaState } from '../../features/storage/sim/storage';
import type { Progress } from './saveProgress';

/** A key (job) as seeds/params only; the program is regenerated on load. */
export interface SavedKey {
  id: number;
  template: string;
  seed: number;
  scale: number;
  arrival: number;
  deadline: number;
  /** Job class id (`cli`, `scan`, `db`, `web`, ...). Optional and additive: absent means derived from the template. */
  cls?: string;
  /**
   * A retired USB key (docs/NETWORK.md "Retired keys"). Optional and additive, no version bump: absent in an old save means
   * not retired, except that the USB keys of a save whose link had been up are retired on load (see `fromSave`).
   */
  retired?: boolean;
  /** The tick the machine took the job (a spooled job keeps it across a save). Optional and additive: absent means unknown. */
  pluggedAt?: number;
}

export interface SavedPlugged extends SavedKey {
  attempts: number;
  /** Tick it was plugged in. */
  pluggedAt: number;
  /** The key already holds its result (waiting to be removed). */
  done: boolean;
  /** Tick the result was written (0 if not done). */
  doneAt: number;
  /** Tick the job first ran, kept only once the key holds its result (a job mid-run at a save starts over on load). Optional and additive: absent reads as the plug. */
  ranAt?: number;
  result: string;
}

interface SavedCompleted {
  id: number;
  template: string;
  payout: number;
  turnaround: number;
  execTicks: number;
  late: boolean;
  attempts: number;
  completedAt: number;
}

interface SavedInventoryItem {
  id: string;
  spec: string;
}

/** The OS installed on a storage device (identified by the installed device's id). */
interface SavedOs {
  /** Item id, `os1`... */
  spec: string;
  deviceId: string;
}

/** One drive as a save keeps it: records only, never bytes (a dataset's bytes are regenerated from its seed). */
export interface SavedDisk {
  /** The installed storage device. */
  deviceId: string;
  /** The superblock's verdict: `dirty` (power cut during a write) and `damaged` survive a save. */
  mount: fileSystem.MountState;
  files: fileSystem.FsFileRecord[];
  /** Blocks that hold data outside the files that reserve their blocks (written spool blocks, stray writes), as `[first, len]`. */
  written?: [number, number][];
  media: DiskMediaState;
  /** The second member of a mirrored module. */
  twin?: DiskMediaState;
}

interface SavedContracts {
  nextId: number;
  /** The offers' PRNG state. */
  rng: number;
  offers: contractBook.ContractOffer[];
  active: contractBook.Contract[];
}

/** The meter (Wh, all time) and the bill's state; `nextTick` and `unpaidSince` are base ticks. */
interface SavedBill {
  wh: number;
  billedWh: number;
  nextTick: number | null;
  unpaid: number;
  unpaidSince: number | null;
  powerCut: boolean;
  paid: number;
  last: { tick: number; wh: number; amount: number } | null;
}

/** Network state. Transfers are not saved: downloads and finished-but-unspooled jobs come back as offers. */
export interface SavedNet {
  /** Tier of the ISP plan bought (0 none) and of the router installed (0 none). */
  ispTier: number;
  routerTier: number;
  /** Where the ethernet cable is plugged: "board", an installed NIC's device id, or null. */
  lan: string | null;
  networkLinked: boolean;
  deadTicks: number;
  /** Jobs waiting at the ISP side (offers and interrupted downloads). */
  offers: SavedKey[];
  /** Spooled jobs (on the OS drive): they survive power loss and are re-ingested at the next boot. */
  spool: SavedKey[];
}

export interface SaveV5 {
  version: 5;
  /** Seed the machine was created with (kept for reference; the live stream is `prngState`). */
  seed: number;
  /** Machine PRNG state (one uint32). */
  prngState: number;
  money: number;
  baseTick: number;
  nextKeyId: number;
  completed: number;
  errors: number;
  dropped: number;
  avgTurnaround: number;
  lastCompleted: SavedCompleted | null;
  /** Installed parts. */
  board: boardSim.BoardJson;
  /** Owned, not installed: device spec ids or a board tier id like `board1`. */
  inventory: SavedInventoryItem[];
  nextInvId: number;
  cables: boardSim.Cables;
  /** Keys lying in the tray, oldest first. */
  tray: SavedKey[];
  /** The key in the USB port. A job in progress restarts from boot on load (the machine loads powered off). */
  plugged: SavedPlugged | null;
  /** PSU hard trip flag. Temperatures and wear restart at ambient/zero. */
  tripped: boolean;
  progress: Progress;
  /** The installed OS, or null (the machine then boots one job per key). Disk contents are rebuilt on load. */
  os: SavedOs | null;
  /** Base tick of the first boot (the client patience schedule runs from it). Optional: older v4 saves lack it. */
  firstBootTick?: number | null;
  /** Sandbox game (docs/SANDBOX.md). Optional and additive: absent means a campaign game; written only when true. */
  sandbox?: boolean;
  /**
   * The sandbox's own edits (docs/SANDBOX.md), so a test setup survives a reload: the pinned rules level, the job classes and the kinds of job switched
   * off for the natural arrivals. Optional and additive, written only by a sandbox game (the two lists only when not empty); ignored in a campaign.
   * Ids that no longer exist are dropped on load.
   */
  sandboxLevel?: number;
  sandboxOff?: string[];
  sandboxKindsOff?: string[];
  /** The guided tutorial's per-viewer state (skipped, acks...), attached by the UI so a loaded save resumes it. Opaque to the sim; sanitised by the UI. */
  tutorial?: unknown;
  /**
   * Client base score and the derived level (docs/PROGRESSION.md). Optional and additive, no version bump: a save without
   * `clientBase` gets `completed * 1.1` on load (the level is derived from the score, `level` is informational).
   */
  clientBase?: number;
  level?: number;
  /** Base tick at which each level was first reached (drives the job-class ramp). Keys are level numbers. */
  levelTicks?: Record<string, number>;
  /** Jobs the player declined (lifetime) and clients that took an unrunnable job back at its deadline. */
  declined?: number;
  expired?: number;
  /** Network state (docs/NETWORK.md "Save"). Optional and additive, no version bump: absent means no plan, no router, no cable. */
  net?: SavedNet;
  /** Where the video cable is plugged: absent means the board's HDMI port, else the slot of a GPU card ("pcie1"). Optional and additive, no version bump (docs/SAVE.md). */
  video?: string;
  /** The job almanac: per job type, when it first arrived, how many were finished and the fastest run (docs/JOBS.md). Optional and additive, no version bump. */
  jobDex?: Record<string, { seen: number; runs: number; best: number }>;
  /** The job log: the last jobs that ended and where their time went (docs/JOBS.md "The log"). Optional and additive, no version bump. */
  jobLog?: JobLogEntry[];
  /** Each drive's logical state: the ledger of files, wear, bad groups and the mount flag (docs/SAVE.md "Disks"). Optional and additive, no version bump: absent means blank drives (the OS drive's boot and spool regions are recreated). */
  disks?: SavedDisk[];
  /** Cloud-storage contracts: the open offers, the running contracts and the stream that rolls offers (docs/JOBS.md "Contracts"). Optional and additive, no version bump. */
  contracts?: SavedContracts;
  /** The OS menu settings: most queue slots wanted and the drives that hold no spool (docs/OS.md "OS menu"). Optional and additive, no version bump: absent means automatic. */
  osConfig?: {
    spoolSlots?: number;
    spoolOff?: string[];
    spoolAlloc?: Record<string, number>;
    dataReserve?: Record<string, number>;
  };
  /** The energy meter and the power bill (docs/GAME.md "The power bill"). Optional and additive, no version bump: absent means a fresh meter and no bill yet. */
  bill?: SavedBill;
}

export type Save = SaveV5;

/** The shape before fans were parts of their own (v4): the same fields. Only the migration reads it. */
export interface SaveV4 extends Omit<SaveV5, 'version'> {
  version: 4;
}

/** The shape before the board tier ladder and the VRM (v3). Only the migration reads it. */
export interface SaveV3 extends Omit<SaveV4, 'version'> {
  version: 3;
}

/** The shape before storage and the OS (v2). Only the migration reads it. */
export interface SaveV2 extends Omit<SaveV3, 'version' | 'os'> {
  version: 2;
}

/** The shape before the USB keys (v1). Only the migration reads it. */
export interface SaveV1 {
  version: 1;
  seed: number;
  prngState: number;
  money: number;
  baseTick: number;
  nextReqId: number;
  completed: number;
  errors: number;
  dropped: number;
  avgTurnaround: number;
  lastCompleted: SavedCompleted | null;
  board: boardSim.BoardJson;
  pending: string[];
  queue: SavedKey[];
  current: (SavedKey & { startTick: number; attempts: number }) | null;
  tripped: boolean;
}
