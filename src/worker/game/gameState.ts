// The part of `Game`'s state that starts the same in every game: the power bill, the counters, the clients, the job
// records and the network. `game.ts` holds the rest and the constructor; the feature files share all of it, so none is private.

import type { RttEstimate } from '../../features/network/sim/transport';
import type { DexRecord } from '../../features/jobs/sim/jobdex';
import type { JobLogEntry } from '../../features/jobs/sim/joblog';
import * as contractRules from '../../features/economy/sim/contracts';
import type * as levelTable from '../../features/economy/sim/levels';
import * as gameInternal from './internal';

export class GameState {
  /** The power bill (bill.ts): energy already on a bill (Wh), the tick the next one is issued, dollars issued and unpaid (and since when), the wall cut for them, dollars paid so far, the last bill. */
  billedWh = 0;
  nextBillTick: number | null = null;
  unpaid = 0;
  unpaidSince: number | null = null;
  powerCut = false;
  billPaid = 0;
  lastBill: { tick: number; wh: number; amount: number } | null = null;

  money = 0;
  baseTick = 0;
  completed = 0;
  errors = 0;
  /** Memory faults the OS has handled, and how many the MPU had counted at the last check. */
  faults = 0;
  mpuSeen = 0;
  eccCorrected = 0;
  bitFlips = 0;
  dropped = 0;
  powered = false;

  /** Client base score (campaign only; the sandbox leaves it at 0) and the level derived from it (never decreases). */
  clientBase = 0;
  lvl = 1;
  /** Base tick each level was first reached (drives the job-class ramp); a level not listed counts as long reached. */
  levelTicks: Record<number, number> = {};
  declined = 0;
  expired = 0;
  leveledUpAt: number | null = null;
  recentUnlocks: levelTable.ItemInfo[] = [];
  /** Sandbox: the rules level (patience, payout, demand, mix) is pinned here instead of following the score. */
  sandboxLevel = gameInternal.SANDBOX_LEVEL;
  /** Sandbox: job classes switched off for the natural arrivals (spawnKey still adds any). Saved (docs/SAVE.md "sandbox"). */
  sandboxOff = new Set<levelTable.JobClassId>();
  /** Sandbox: kinds of job (job dex ids) switched off for the natural arrivals, on top of `sandboxOff`. Saved. */
  sandboxKindsOff = new Set<string>();

  /** The job log: the last jobs that ended, oldest first (docs/JOBS.md "The log"). */
  jobLog: JobLogEntry[] = [];
  /** Cloud-storage contracts (cloud.ts): the open offers, the accepted ones, the next id (offers and contracts share it) and the stream that rolls offers. Saved. */
  contractOffers: contractRules.ContractOffer[] = [];
  contracts: contractRules.Contract[] = [];
  nextContractId = 1;
  contractRng = contractRules.newContractRng(0);
  /** The job almanac's record per kind of job (docs/JOBS.md). */
  dex: Record<string, DexRecord> = {};

  /** The pages the running program has written to outside the OS and its own image, and the key it belongs to (memory.ts). */
  claimed = new Set<number>();
  claimKey = -1;
  /** Consecutive snapshots a health check has failed on (memory.ts). */
  leakSeen = 0;
  timerSeen = 0;

  // ---- network state (docs/NETWORK.md) ----
  /** Tier of the router standing in its spot (0 none) and of the ISP plan bought (0 none). */
  routerTier = 0;
  ispTier = 0;
  /** Where the ethernet cable is plugged: "board", a NIC device id, or null. */
  lan: string | null = null;
  /** Where the video cable's PC end is plugged: "board" (the rear HDMI port) or the slot of a GPU card ("pcie1"), which needs a graphics display. */
  video = 'board';
  /** The link has been up once: USB keys retired (sticky, saved). */
  networkLinked = false;
  deadTicks = 0;
  /** The link was usable at the end of the last tick (a transition into it retires the USB keys). Not saved. */
  linkWasUsable = false;
  downloads: gameInternal.Transfer[] = [];
  /** Finished downloads in the NIC rx window (RAM) waiting to be written to the spool. */
  rx: gameInternal.Key[] = [];
  /** Jobs written to the spool on the drive, in ingest order (survive power loss). */
  spool: gameInternal.Key[] = [];
  /** The OS menu's spool settings (docs/OS.md "OS menu"): most queue slots wanted (null: as many as the OS allows) and the drives that hold none. Saved. */
  osCfg: {
    spoolSlots: number | null;
    spoolOff: string[];
    spoolAlloc: Record<string, number>;
    dataReserve: Record<string, number>;
  } = { spoolSlots: null, spoolOff: [], spoolAlloc: {}, dataReserve: {} };
  /** Where the queue slots are now: per drive, how many (set by `layoutSpool` at power-on). Not saved. */
  spoolPlan: { deviceId: string; slots: number }[] = [];
  uploads: gameInternal.Transfer[] = [];
  /** Spooled jobs the kernel does not know (a boot wiped its table): the NIC replays their program from the spool, nothing crosses the wire. RAM: lost on power loss. */
  restores: gameInternal.Transfer[] = [];
  /** The wire between the senders and the NIC (RAM-like: lost with the link): segments on their way to the NIC's input, acknowledgements on their way back. */
  wireQ: gameInternal.WireSegment[] = [];
  wireAcks: gameInternal.WireAck[] = [];
  /** What the senders have done since the game started (the transport's counters, not saved): segments put on the wire, the resends among them, segments the wire lost, timeouts. */
  netWire = { sent: 0, resent: 0, lost: 0, timeouts: 0 };
  /** The round trip the senders have measured to this machine (the smoothed time and its deviation), shared by the downloads of the link; null until the first download. RAM-like: lost with the link. */
  netRtt: RttEstimate | null = null;
  link: gameInternal.Link = {
    state: 'no-device',
    reason: 'no ISP plan',
    port: { kind: null, deviceId: null, mbps: 0 },
    router: null,
    isp: null,
    bw: { downMbps: 0, upMbps: 0, clients: 0, binding: null },
  };
  netCount = { delivered: 0, downloaded: 0, uploaded: 0, lost: 0 };
  /** The frames the uplink port has received and sent since the game started (fractions kept; counted from the bytes the transfers move, `network.ts` `countFrames`). Not saved. */
  netFrames = { rx: 0, tx: 0 };
}
