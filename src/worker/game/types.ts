// The game's public shapes: the options, the snapshot the worker posts every tick and the pieces it is made of. Types only.
// game.ts re-exports all of it, so `import { Snapshot } from "./game"` keeps working. The pieces sit in the sibling
// files by area (typesBoard, typesJobs, typesOs, typesNet) and are re-exported here.

/* oxlint-disable import/max-dependencies -- the snapshot's shapes gather one type from each feature */

import type { GpuView } from '../../features/gpu/sim/port';
import type { NpuView } from '../../features/npu/sim/port';
import type { TpmView } from '../../features/tpm/sim/tpm';
import type { DexSnap } from '../../features/jobs/sim/jobdex';
import type { JobLogEntry } from '../../features/jobs/sim/joblog';
import type { CoresSnap, PipeSnap, RamMap } from '../../features/cpu/sim/pipesnap';
import type { EconomyConfig } from '../../features/economy/sim/economy';
import type { Progress } from './save';
import type { BoardSnap, CableSnap, DeviceSnap, InventorySnap, PurchaseSnap, SlotSnap } from './typesBoard';
import type { CompletedInfo, KeySnap, LevelSnap } from './typesJobs';
import type { ContractsSnap, HealthItem, OsSnap, StorageSnap } from './typesOs';
import type { NetSnap } from './typesNet';

export type {
  BoardSnap,
  CableSnap,
  DeviceSnap,
  InventorySnap,
  PurchaseSnap,
  SlotSnap,
  StageSnap,
  VrmSnap,
} from './typesBoard';
export type { CompletedInfo, KeySnap, KeyStage, LevelSnap } from './typesJobs';
export type {
  ContractOfferSnap,
  ContractSnap,
  ContractsSnap,
  HealthItem,
  MountPhase,
  OsJobSnap,
  OsSnap,
  StorageSnap,
} from './typesOs';
export type { FlowSnap, LinkState, NetSnap, NetStackSnap, TransferSnap } from './typesNet';

export interface GameOptions {
  seed: number;
  /** Overrides for the placeholder economy (tests use this). */
  economy?: Partial<EconomyConfig> | undefined;
  /**
   * Start with the machine fully assembled, cables connected, all tutorial milestones reached and the power on
   * (dev and tests). The real app starts bare: an empty board and the starter crate in the inventory.
   */
  preassembled?: boolean | undefined;
  /**
   * Sandbox mode (docs/SANDBOX.md): infinite money, everything purchasable, no tutorial, plus the sandbox tools. The
   * physics still applies. With `preassembled` the machine is assembled but left powered off, ready for the power button.
   */
  sandbox?: boolean;
  /**
   * With `sandbox` and `preassembled`: build the most powerful machine the game supports instead of the starter parts (see `buildMaxRig`). The New game dialog's
   * "Assembled machine" asks for it; tests that rely on the starter machine do not.
   */
  maxed?: boolean;
  /**
   * Build my PC's own game (with `sandbox`): a part goes in whenever its shape fits. A PSU too small for the parts, a card with no PCIe lead and the drive that
   * holds the OS are not refused: the machine runs as it would (the supply browns out or trips, the card does not start, the OS moves to another drive), and
   * `checkCompat` says so. Not saved: the stage makes its own games.
   */
  looseFit?: boolean;
  /** Start at this player level with the client base at its threshold (tests and bots; campaign only, 1 to 18). */
  startLevel?: number | undefined;
}

/**
 * Machine phase (see docs/ASSEMBLY.md and docs/OS.md). The first group is the no-OS flow (POST, one look at the USB
 * port, load, run, write, then "halted" until the player power-cycles; `haltReason` says why); the second is what a
 * machine with an OS goes through: it boots the kernel once, then idles, ingests keys, runs jobs and flashes results.
 * "waiting-for-key" and "done-remove-key" are the old per-job-reboot phases: kept in the type, never produced any more.
 */
export type Phase =
  | 'waiting-for-key'
  | 'done-remove-key'
  | 'off'
  | 'posting'
  | 'mounting'
  | 'loading'
  | 'running'
  | 'writing'
  | 'halted'
  | 'error'
  | 'booting-os'
  | 'idle-os'
  | 'ingesting'
  | 'running-os'
  | 'flashing';

/** The power bill: a flat rate on the energy the wall gave the machine, issued every period and paid by itself from the money. */
export interface BillSnap {
  /** Dollars per Wh and ticks between bills. */
  ratePerWh: number;
  periodTicks: number;
  /** Base tick the next bill is issued, or null before the first power-on (the clock starts then). */
  nextTick: number | null;
  /** Energy since the last bill (Wh) and what it would cost now (whole dollars, rounded up). */
  accruedWh: number;
  accruedCost: number;
  /** Issued and not yet paid (dollars), the tick the wall will be cut for it (null: nothing unpaid), and whether it is cut now. */
  unpaid: number;
  cutTick: number | null;
  cut: boolean;
  /** The last bill issued, and what all bills have cost so far. */
  last: { tick: number; wh: number; amount: number } | null;
  paidTotal: number;
}

/** What the USB port's LED would be doing. */
export type KeyActivity = 'none' | 'enumerating' | 'ingesting' | 'flashing' | 'done';

export interface GameEvent {
  tick: number;
  /** e.g. "install", "power", "key", "job", "payout", "drop", "fault". */
  kind: string;
  text: string;
}

/** One graphics card as the view draws it: its PCIe slot (`pcie0`..) and what `GpuPort.view()` reports. */
export type GpuSnap = GpuView & { slot: string };
/** An AI card's insides and the PCIe slot it stands in. */
export type NpuSnap = NpuView & { slot: string };

export interface Snapshot {
  money: number;
  /** Sandbox game: money is a constant stand-in for infinity (show a symbol), purchases are free (price 0), the sandbox tools work. */
  sandbox: boolean;
  /** Total CPU cycles clocked since the start. */
  cycle: number;
  baseTick: number;
  /** Keys in the tray. */
  queueLength: number;
  queueCap: number;
  /** The plugged key's job, or null (kept for the old UI; `plugged` has more). */
  request: null | {
    id: number;
    template: string;
    arrivalTick: number;
    deadlineTick: number;
    payoutEstimate: number;
    /** Engine cycle since power-on or the last reset. */
    engineCycle: number;
    attempts: number;
  };
  /** Board tier (slot counts), for drawing empty sockets. */
  boardTier: number;
  /** The PC case the board sits in (`CASE_TIERS`). */
  caseTier: number;
  /** The motherboard in detail (features, VRM, heatsink). Absent slots are not listed. */
  board: BoardSnap;
  /** Pipeline stage occupants while the machine is powered with a working CPU, else null. */
  pipe: null | PipeSnap;
  /** The logical cores of a multicore CPU while the machine is on (absent with one core): `pipe` follows the selected one. */
  cores?: CoresSnap;
  /** How full the RAM is (the memory sticks show it), while the machine is on. */
  ram?: RamMap | null;
  /** The installed graphics cards' insides (lanes, mask, banks, the last instructions), while the machine is on; absent without a card. */
  gpus?: GpuSnap[];
  /** The installed AI cards' insides (registers, descriptor list, tiles, accumulator, the last steps), while the machine is on; absent without a card. */
  npus?: NpuSnap[];
  /** The secure module's insides (registers, protected mode, sealed values, the last commands), while the machine is on; absent without a module. */
  tpm?: TpmView;
  /** What the monitor shows (POST text, the job's output, REMOVE KEY, ...). Empty when off or no monitor is connected. */
  display: string;
  /** Engine counters since power-on, by name (all zero when no engine). */
  counters: Record<string, number>;
  completed: number;
  /** Thermal errors that crashed the machine and restarted the job from boot. */
  errors: number;
  /** Jobs the OS killed for writing to protected memory (a statistic of this session; not saved). */
  faults?: number;
  /** Bit flips in the running job's memory: fixed by ECC RAM, or kept by plain RAM (this session only). */
  eccCorrected?: number;
  bitFlips?: number;
  /** The CPU's MMU while the paged OS runs a program: TLB size, translations the TLB had and missed, page faults taken (the kernel fixes most of them). Absent without an MMU. */
  mmu?: { tlb: number; hits: number; misses: number; faults: number; on: boolean };
  /** What the OS and the memory look like from outside: bookkeeping that should always add up, and what has gone wrong this session (the Trace panel shows it). */
  health?: HealthItem[];
  /** The job almanac: how far the player has got with each kind of job (docs/JOBS.md). */
  dex?: DexSnap[];
  /** The job log: the last jobs that ended, oldest first, with where their time went (docs/JOBS.md "The log"). */
  jobLog?: JobLogEntry[];
  /** Cloud-storage contracts: the open offers and the running contracts (docs/JOBS.md "Contracts"). */
  contracts?: ContractsSnap;
  dropped: number;
  lastCompleted: CompletedInfo | null;
  avgTurnaround: number;
  reputation: number;
  /** Key arrivals per base tick right now. */
  demandRate: number;
  /** Installed parts. */
  devices: DeviceSnap[];
  power: { totalW: number; vrmLossW?: number; budgetW: number; psuFactor: number; off: boolean; tripped: boolean };
  cpuClock: { value: number; min: number; max: number } | null;
  /** What could be bought (an upgrade over what you own or installed). */
  purchases: PurchaseSnap[];
  /** Deprecated: purchases now go to the inventory. Always empty. */
  pendingPurchases: string[];

  // ---- assembly, boot and keys (docs/ASSEMBLY.md) ----
  phase: Phase;
  /** For phase "error": what is wrong. Otherwise null. */
  phaseReason: string | null;
  powered: boolean;
  /** 0..1 progress through POST and loading; 1 once the program runs. */
  bootProgress: number;
  /** The monitor is installed, its cable is connected and it is not burnt. */
  monitorLive: boolean;
  /** The monitor's own cord is in the wall (the screen is lit): false shows a dark screen, not NO SIGNAL. */
  monitorPowered: boolean;
  /** What the machine takes from the wall right now (W, the parts' draw; a monitor with its cord out takes nothing) and the energy it has taken in total (Wh, one game tick counted as one second: the power bill reads this). */
  energy: { wallW: number; wh: number };
  /** The power bill (docs/GAME.md "The power bill"), or null when there is none (the sandbox, or a game with the rate at 0). */
  bill: BillSnap | null;
  /** Why the power button would do nothing, or null. */
  noPowerReason: string | null;
  /** Why POST would fail now (missing CPU / CPU power / RAM), or null. */
  postBlocker: string | null;
  inventory: InventorySnap[];
  /** Every slot of the board and what sits in it. */
  slots: SlotSnap[];
  cables: CableSnap[];
  /** Where the video cable's PC end is plugged: "board" or a GPU card's slot ("pcie1"); the picture comes from there. */
  videoPort: string;
  /** Keys lying in the tray, oldest first. */
  tray: KeySnap[];
  /** The key in the USB port. */
  plugged: KeySnap | null;
  progress: Progress;
  /** Most recent notable events, oldest first. */
  log: GameEvent[];

  // ---- storage and the OS (docs/OS.md) ----
  /** Installed storage devices with capacity, use and traffic. */
  storage: StorageSnap[];
  /** The installed OS, its queue and slot counts, or null (boot-per-key flow). */
  os: OsSnap | null;
  /** USB port LED: enumerating, ingesting, flashing, done (collect the key). Stays "none" for a key the ROM ignores. */
  keyActivity: KeyActivity;

  // ---- no-OS boot flow and client patience (added with the manual boot loop; all additive) ----
  /** For phase "halted": "job-done" (result written, remove the key) or "no-boot-media" (no key at boot). Otherwise null. */
  haltReason: 'job-done' | 'no-boot-media' | null;
  /** A key sits in the port of a running no-OS machine that already did its one look at the port: it is ignored until a power cycle. */
  keyIgnored: boolean;
  /** True when a finished key ejects and pays by itself (always, unless a test turns it off): the UI says so instead of "remove the key". */
  autoEject: boolean;
  /** Installs queued behind the running job, in order: they all happen in one power cycle (power off, install each, power on) as soon as the job is done. */
  pendingSwaps: {
    invId: string;
    /** The slot the part will take. */ target: string;
    /** The installed part it replaces (null: an empty slot, a board or a case). */ replacesId: string | null;
  }[];
  /** The last power-on ended in a POST error (phase "error", `phaseReason` says which part). */
  postFailed: boolean;
  /** Client patience right now: the level's multiplier (docs/PROGRESSION.md). `sinceFirstBoot` is informational. */
  patience: { mul: number; targetTurnaround: number; deadlineTicks: number; sinceFirstBoot: number };

  // ---- levels, job needs and POST time (docs/PROGRESSION.md; all additive) ----
  level: LevelSnap;
  /** Unrunnable jobs the client took back at their deadline (lifetime). */
  expired: number;
  /** Jobs the player declined (lifetime). */
  declined: number;
  /** POST (cold boot) time of the machine as built, in ticks. */
  postTicks: number;

  // ---- network (docs/NETWORK.md; additive) ----
  net: NetSnap;
}

export type Result<T = object> = ({ ok: true } & T) | { ok: false; reason: string };
