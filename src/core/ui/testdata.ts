import { must } from '@/core/sim/must';
// Snapshot fixtures for the UI tests. A fresh game by default: bare board, starter crate, nothing progressed.

import type {
  BoardSnap,
  DeviceSnap,
  InventorySnap,
  KeySnap,
  PurchaseSnap,
  Snapshot,
  SlotSnap,
  VrmSnap,
} from '../../worker/game/game';
import { newProgress } from '../../worker/game/save';
import { BOARD_TIERS, CASE_TIERS } from '../../features/board/sim/specs';
import { levelRows } from '../../features/economy/sim/levels';
import { freshCables, freshCounters, freshDesk, freshNet, freshPower } from './testdata.parts';

export const dev = (o: Partial<DeviceSnap> = {}): DeviceSnap => ({
  id: 'dev1',
  spec: 'cpu0',
  kind: 'cpu',
  name: 'Tiny-1 (unpipelined)',
  burnt: false,
  requestedClock: 1,
  effectiveClock: 1,
  tempC: 30,
  powerW: 5,
  throttle: 1,
  unstable: false,
  fan: 0,
  slot: 'cpu0',
  ...o,
});

export const key = (o: Partial<KeySnap> = {}): KeySnap => ({
  id: 1,
  template: 'cli.log',
  type: 'log',
  jobNo: 72,
  label: '#72 log',
  arrivalTick: 0,
  deadlineTick: 120,
  age: 10,
  late: false,
  payoutEstimate: 50,
  attempts: 1,
  done: false,
  result: '',
  stage: 'tray',
  cls: 'cli',
  needs: [],
  runnable: true,
  missing: [],
  expiresTick: 120,
  declinable: true,
  ...o,
});

/** The bare board: every socket empty (the cooler mounts on the CPU, so it starts in the crate). */
export const EMPTY_SLOTS: SlotSnap[] = [
  { id: 'cpu0', type: 'cpu', deviceId: null },
  { id: 'dimm0', type: 'dimm', deviceId: null },
  { id: 'dimm1', type: 'dimm', deviceId: null },
  { id: 'atx0', type: 'atx', deviceId: null },
  { id: 'cooler0', type: 'cooler', deviceId: null },
  { id: 'display0', type: 'display', deviceId: null },
];

/** The starter crate: CPU, PSU, RAM, monitor and the stock cooler. */
export const STARTER_CRATE: InventorySnap[] = [
  {
    id: 'inv1',
    spec: 'cpu0',
    kind: 'cpu',
    name: 'Tiny-1 (unpipelined)',
    freeSlots: ['cpu0'],
    swapSlots: [],
    installable: true,
  },
  { id: 'inv2', spec: 'psu0', kind: 'psu', name: 'PSU 40 W', freeSlots: ['atx0'], swapSlots: [], installable: true },
  {
    id: 'inv3',
    spec: 'ram0',
    kind: 'ram',
    name: 'DRAM 16K',
    freeSlots: ['dimm0', 'dimm1'],
    swapSlots: [],
    installable: true,
  },
  {
    id: 'inv4',
    spec: 'display0',
    kind: 'display',
    name: 'CLI monitor',
    freeSlots: ['display0'],
    swapSlots: [],
    installable: true,
  },
  {
    id: 'inv5',
    spec: 'cooler0',
    kind: 'cooler',
    name: 'Stock heatsink',
    freeSlots: [],
    swapSlots: [],
    installable: false,
    reason: 'install the CPU first: the cooler mounts on it',
  },
];

export const PURCHASES: PurchaseSnap[] = [
  { id: 'cpu1', name: 'Tiny-5 (5-stage, no forwarding)', kind: 'cpu', price: 200, affordable: false },
  {
    id: 'cpu2',
    name: 'Tiny-5F (5-stage, forwarding)',
    kind: 'cpu',
    price: 800,
    affordable: false,
    blocked: 'needs a 100 W power supply',
  },
  { id: 'ram1', name: 'DRAM 32K fast', kind: 'ram', price: 100, affordable: true },
  { id: 'psu1', name: 'PSU 100 W', kind: 'psu', price: 60, affordable: true },
];

type TierVrm = (typeof BOARD_TIERS)[number]['vrm'];

/** A cool, idle VRM of a spec: nothing burnt, no heatsink. */
const coolVrm = (v: TierVrm): VrmSnap => ({
  phases: v.phases,
  ampsPerPhase: v.ampsPerPhase,
  ripple: v.ripple,
  tempC: 30,
  loadRatio: 0,
  efficiency: v.peakEfficiency,
  throttle: 1,
  unstable: false,
  burnt: false,
  errProb: 0,
  heatW: 0,
  throttleC: v.throttleC,
  unstableC: v.unstableC,
  damageC: v.damageC,
  sinkDeviceId: null,
});

/** The motherboard snapshot for a tier (Starter by default), a cool VRM, nothing burnt, no heatsink. */
export function boardSnap(o: Omit<Partial<BoardSnap>, 'vrm'> & { vrm?: Partial<VrmSnap> } = {}): BoardSnap {
  const tier = o.tier ?? 0;
  const t = must(BOARD_TIERS[tier], `board tier ${tier}`);
  const box = must(CASE_TIERS[tier], `case tier ${tier}`);
  const { vrm, ...rest } = o;
  return {
    tier,
    name: t.name,
    burnt: false,
    caseTier: tier,
    caseName: box.name,
    caseForm: box.form,
    features: { ...t.features },
    slots: EMPTY_SLOTS,
    vrm: { ...coolVrm(t.vrm), ...vrm },
    vrmSink: null,
    ramVrm: coolVrm(t.ramVrm),
    ramSink: null,
    loop: null,
    air: (['north', 'cards', 'bay'] as const).map((id) => ({ id, flow: 1, fans: 0, riseC: 0 })),
    ...rest,
  };
}

const NO_PROGRESS = newProgress(false);

export const STOCK_COOLER: DeviceSnap = {
  id: 'dev-cooler',
  spec: 'cooler0',
  kind: 'cooler',
  name: 'Stock heatsink',
  burnt: false,
  requestedClock: null,
  effectiveClock: 1,
  tempC: 25,
  powerW: 0,
  throttle: 1,
  unstable: false,
  fan: 0,
  slot: 'cooler0',
};

/** The level state of a fresh game: level 1, nothing unlocked yet. */
const freshLevel = () => ({
  level: 1,
  name: 'Garage Bench',
  clientBase: 0,
  floor: 0,
  next: 4,
  progress: 0,
  patienceMul: 4,
  payMul: 1,
  demandMul: 1,
  leveledUpAt: null,
  recentlyUnlocked: [],
  classesOff: [],
  kindsOff: [],
  upcoming: levelRows(),
  sandbox: false,
});

/** A fresh game: nothing installed, nothing connected, no keys yet. */
export function snap(o: Partial<Snapshot> = {}): Snapshot {
  return {
    ...freshCounters(),
    devices: [],
    purchases: PURCHASES,
    pendingPurchases: [],
    ...freshPower(),
    inventory: STARTER_CRATE,
    slots: EMPTY_SLOTS,
    cables: freshCables(),
    videoPort: 'board',
    autoEject: false,
    ...freshDesk(),
    progress: NO_PROGRESS,
    level: freshLevel(),
    net: freshNet(),
    board: boardSnap(),
    ...o,
  };
}
