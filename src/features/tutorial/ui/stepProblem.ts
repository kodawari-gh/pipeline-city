// A live "why is this not working" line for a tutorial step (see tutorial.ts). It uses the sim's own reasons, so the card
// explains refusals instead of leaving the player guessing.

import type { StepDef, StepId } from './tutorialTypes';
import { CABLES, coolerFanSpots, cpuUpgrades, invOf } from './tutorialQueries';
import { fmtMoney } from '@/core/ui/logic';
import type { Snapshot } from '@/worker/game/game';

const SWAP_WAIT = 'Waiting for the running job to finish: your part swaps in by itself.';
const SWITCH_OFF = 'The machine is on. Press the power button to switch it off, then install parts.';
const NO_KEY = 'No key yet. A client key will arrive in the tray soon.';

type Problem = (s: Snapshot) => string | null;

/** The first reason an inventory item of this kind cannot be fitted, or null. */
const itemReason = (s: Snapshot, kind: string): string | null => {
  const items = invOf(s, kind);
  const [first] = items;
  if (first === undefined || items.some((i) => i.freeSlots.length > 0)) {
    return null;
  }
  return first.reason ?? null;
};

const installProblem =
  (kind: string): Problem =>
  (s) => {
    if (s.powered) {
      return SWITCH_OFF;
    }
    if (invOf(s, kind).length === 0) {
      return `No ${kind} in the inventory. Buy one from a part on the board.`;
    }
    return itemReason(s, kind);
  };

const coolerProblem: Problem = (s) => {
  if (s.powered) {
    return SWITCH_OFF;
  }
  if (s.phase === 'error' && s.postBlocker !== null && s.postBlocker !== '') {
    return s.postBlocker;
  }
  if (invOf(s, 'cooler').length === 0) {
    return 'No cooler in the inventory. Buy one from the cooler slot on the processor.';
  }
  return itemReason(s, 'cooler');
};

const fanProblem: Problem = (s) => {
  if (s.powered) {
    return SWITCH_OFF;
  }
  const items = invOf(s, 'fan');
  const [first] = items;
  if (first === undefined) {
    return 'No fan in the inventory. Buy one from the fan spot on the heatsink.';
  }
  const spots = coolerFanSpots(s);
  return items.some((i) => i.freeSlots.some((x) => spots.includes(x)))
    ? null
    : (first.reason ?? 'This fan does not fit the heatsink.');
};

const cablesProblem: Problem = (s) => {
  const open = s.cables.filter((c) => CABLES.some((x) => x.id === c.id) && !c.connected);
  const blocked = open.find((c) => (c.blocked ?? '') !== '')?.blocked;
  if (blocked !== undefined) {
    return blocked;
  }
  return s.powered ? 'The machine is on. Power it off before plugging cables.' : null;
};

const plugKeyProblem: Problem = (s) => {
  if (s.tray.length === 0 && !s.plugged) {
    return NO_KEY;
  }
  const blocker =
    s.postBlocker === null || s.postBlocker === '' ? s.postBlocker : `The machine would not start: ${s.postBlocker}`;
  const busy = s.powered
    ? 'The machine is already on, so it will not look at a new key. Power it off first, then plug the key in.'
    : null;
  return s.noPowerReason ?? blocker ?? busy;
};

const watchProblem: Problem = (s) => {
  if (s.phase === 'error' && s.phaseReason !== null && s.phaseReason !== '') {
    return `POST error: ${s.phaseReason}. Power off, fix it, power on again.`;
  }
  if (s.keyIgnored || s.haltReason === 'no-boot-media') {
    return 'The machine did not see the key: it only looks at boot. Power off, plug the key in, and power on again.';
  }
  return s.phase === 'error' ? s.phaseReason : null;
};

const cycleProblem: Problem = (s) => {
  if (!s.plugged) {
    return s.tray.length > 0 ? 'Plug the next key into the USB port first.' : NO_KEY;
  }
  return s.powered
    ? 'Press the power button to switch off, then again to switch on: the machine reads the key at boot.'
    : null;
};

const spendProblem: Problem = (s) => {
  const cpus = cpuUpgrades(s);
  if (cpus.length === 0 || cpus.some((p) => p.affordable)) {
    return null;
  }
  const cheapest = Math.min(...cpus.map((p) => p.price));
  return `Need ${fmtMoney(cheapest - s.money)} more. Finish another job to earn it.`;
};

/** A part swap queued behind a running job comes first; otherwise `then` says what is wrong. */
const swapProblem =
  (then: Problem): Problem =>
  (s) =>
    s.pendingSwaps.length > 0 ? SWAP_WAIT : then(s);

const linkUpProblem: Problem = (s) => {
  if (!s.powered) {
    return 'The machine is off: press the power button, the OS brings the link up once it is running.';
  }
  return s.net.state === 'link-up' || s.net.state === 'saturated' ? null : `Waiting for the link: ${s.net.reason}`;
};

const firstNetJobProblem: Problem = (s) =>
  s.net.offers.length > 0 || s.net.spooled.length > 0
    ? null
    : 'Waiting for a client to send a job. It can take a minute or two.';

const buyProblem =
  (id: string): Problem =>
  (s) => {
    const p = s.purchases.find((x) => x.id === id);
    if (!p) {
      return null;
    }
    if (p.locked) {
      return `Needs Level ${p.locked.level} (${p.locked.name}). Keep serving clients.`;
    }
    if (p.blocked !== undefined && p.blocked !== '') {
      return p.blocked;
    }
    return p.affordable ? null : `Need ${fmtMoney(p.price - s.money)} more.`;
  };

/** Parts that can only be bought while the machine is switched off. */
const buyWhileOff =
  (id: string, part: string): Problem =>
  (s) =>
    s.powered && !s.purchases.find((x) => x.id === id)?.locked
      ? `The machine is on: press the power button to switch it off, then buy the ${part}.`
      : buyProblem(id)(s);

/** A drive or an OS waiting to be written: it must be in the inventory. */
const placeProblem = (kind: string, missing: string): Problem =>
  swapProblem((s) => (invOf(s, kind).length > 0 ? itemReason(s, kind) : missing));

const bootOsProblem: Problem = (s) => {
  if (!s.powered) {
    return 'The machine is off. Press the power button to boot from the drive.';
  }
  return s.phase === 'error' ? s.phaseReason : (s.noPowerReason ?? s.postBlocker);
};

const osIngestProblem: Problem = (s) => {
  if (!s.powered) {
    return 'The machine is off. Press the power button first.';
  }
  if (s.phase === 'booting-os' || s.phase === 'posting' || s.phase === 'mounting') {
    return 'The OS is still starting. A key plugged in meanwhile is picked up when it is idle.';
  }
  return s.tray.length > 0 || s.plugged ? null : NO_KEY;
};

const PROBLEMS: Partial<Record<StepId, Problem>> = {
  cpu: installProblem('cpu'),
  ram: installProblem('ram'),
  psu: installProblem('psu'),
  monitor: installProblem('display'),
  cooler: coolerProblem,
  fan: fanProblem,
  cables: cablesProblem,
  plugKey: plugKeyProblem,
  watch: watchProblem,
  cycle: cycleProblem,
  spend: spendProblem,
  fit: swapProblem(() => null),
  fitRam: swapProblem((s) => itemReason(s, 'ram')),
  fitBoard: swapProblem((s) => itemReason(s, 'board')),
  fitCase: swapProblem((s) => itemReason(s, 'case')),
  placeRouter: (s) => itemReason(s, 'router'),
  plugLan: (s) => s.cables.find((c) => c.id === 'lan')?.blocked ?? null,
  linkUp: linkUpProblem,
  firstNetJob: firstNetJobProblem,
  buyDrive: buyProblem('hdd0'),
  buyRam: buyProblem('ram1'),
  buyOs: buyProblem('os1'),
  buyIsp: buyProblem('isp1'),
  buyRouter: buyProblem('router1'),
  buyCase: buyWhileOff('case1', 'case'),
  buyBoard: buyWhileOff('board1', 'board'),
  drive: placeProblem('storage', 'No drive in the inventory. Buy one first.'),
  os: placeProblem('os', 'No operating system in the inventory. Buy one first.'),
  bootOs: bootOsProblem,
  osIngest: osIngestProblem,
  osPaid: (s) => (s.phase === 'error' ? s.phaseReason : null),
};

/** The line for the current step, or null when nothing is wrong. */
export const stepProblem = (s: Snapshot, step: StepDef): string | null => PROBLEMS[step.id]?.(s) ?? null;
