// Parts of the fresh-game snapshot fixture (`snap` in testdata.ts): each builder returns a new object.

import type { Snapshot } from '../../worker/game/game';

type CounterKey =
  | 'money'
  | 'cycle'
  | 'baseTick'
  | 'queueLength'
  | 'queueCap'
  | 'request'
  | 'boardTier'
  | 'caseTier'
  | 'pipe'
  | 'display'
  | 'counters'
  | 'completed'
  | 'errors'
  | 'dropped'
  | 'lastCompleted'
  | 'avgTurnaround'
  | 'reputation'
  | 'demandRate'
  | 'expired'
  | 'declined'
  | 'postTicks';
type PowerKey =
  | 'power'
  | 'cpuClock'
  | 'phase'
  | 'phaseReason'
  | 'powered'
  | 'bootProgress'
  | 'monitorLive'
  | 'monitorPowered'
  | 'energy'
  | 'bill'
  | 'noPowerReason'
  | 'postBlocker'
  | 'postFailed';
type DeskKey =
  | 'tray'
  | 'plugged'
  | 'log'
  | 'storage'
  | 'os'
  | 'keyActivity'
  | 'haltReason'
  | 'keyIgnored'
  | 'pendingSwaps'
  | 'sandbox'
  | 'patience';

/** The cables of a bare board: nothing connected, the power and video cables wait for their parts. */
export const freshCables = (): Snapshot['cables'] =>
  [
    { id: 'atx', name: '24-pin ATX power', connected: false, blocked: 'the power supply is not installed' },
    { id: 'cpu', name: '8-pin CPU power', connected: false, blocked: 'the power supply is not installed' },
    { id: 'video', name: 'Video cable', connected: false, blocked: 'the monitor is not installed' },
    { id: 'pcmains', name: 'PC power cord', connected: false },
    { id: 'monmains', name: 'Monitor power cord', connected: false },
  ] as Snapshot['cables'];

/** The network stack with no NIC enabled and no traffic. */
const freshStack = (): Snapshot['net']['stack'] => ({
  sent: 0,
  resent: 0,
  lost: 0,
  timeouts: 0,
  loss: 0,
  rtt: null,
  nic: {
    enabled: false,
    fifo: 0,
    fifoSegs: 2,
    rxUsed: 0,
    rxSlots: 4,
    txUsed: 0,
    txSlots: 4,
    rx: 0,
    drops: 0,
    tx: 0,
    dmaWords: 0,
    irqs: 0,
  },
});

/** The network of a fresh game: no ISP plan, no device, no transfers. */
export const freshNet = (): Snapshot['net'] => ({
  state: 'no-device',
  reason: 'no ISP plan: buy one',
  port: { kind: null, deviceId: null, mbps: 0 },
  router: null,
  isp: null,
  bandwidth: { downMbps: 0, upMbps: 0, clients: 0, binding: null },
  transfers: [],
  uploadsWaiting: 0,
  offers: [],
  spooled: [],
  usbRetired: false,
  usbFallback: { state: 'off', deadTicks: 0, startsIn: null, keyRateMul: 1 },
  retiredKeys: 0,
  counters: { delivered: 0, downloaded: 0, uploaded: 0, lost: 0 },
  frames: { rx: 0, tx: 0 },
  stack: freshStack(),
});

/** The counters, queue and job totals of a fresh game. */
export const freshCounters = (): Pick<Snapshot, CounterKey> => ({
  money: 0,
  cycle: 0,
  baseTick: 0,
  queueLength: 0,
  queueCap: 8,
  request: null,
  boardTier: 0,
  caseTier: 0,
  pipe: null,
  display: '',
  counters: {},
  completed: 0,
  errors: 0,
  dropped: 0,
  lastCompleted: null,
  avgTurnaround: 0,
  reputation: 1,
  demandRate: 0.1,
  expired: 0,
  declined: 0,
  postTicks: 30,
});

/** The power, boot and phase state of a fresh game: off, nothing to power. */
export const freshPower = (): Pick<Snapshot, PowerKey> => ({
  power: { vrmLossW: 0, totalW: 0, budgetW: 40, psuFactor: 1, off: true, tripped: false },
  cpuClock: null,
  phase: 'off',
  phaseReason: null,
  powered: false,
  bootProgress: 0,
  monitorLive: false,
  monitorPowered: true,
  energy: { wallW: 0, wh: 0 },
  bill: null,
  noPowerReason: 'Install a power supply and connect the ATX cable first.',
  postBlocker: null,
  postFailed: false,
});

/** The keys, tray, log and OS state of a fresh game. */
export const freshDesk = (): Pick<Snapshot, DeskKey> => ({
  tray: [],
  plugged: null,
  log: [],
  storage: [],
  os: null,
  keyActivity: 'none',
  haltReason: null,
  keyIgnored: false,
  pendingSwaps: [],
  sandbox: false,
  patience: { mul: 3, targetTurnaround: 180, deadlineTicks: 540, sinceFirstBoot: 0 },
});
