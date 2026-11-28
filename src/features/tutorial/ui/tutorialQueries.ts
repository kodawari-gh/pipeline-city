// What the tutorial asks of a snapshot: which parts the player owns, which are fitted, what is still missing (see
// tutorial.ts). Pure.

import { BOARD_TIERS, getSpec } from '../../board/sim/specs';
import { getOsSpec } from '../../os/sim';
import type { Snapshot } from '@/worker/game/game';
import type { Progress } from '@/worker/game/save';

const PART_KINDS = new Set(['cpu', 'ram', 'psu', 'cooler', 'display', 'board']);
/**
 * A bought upgrade that is still waiting to be fitted: a part in the inventory that is a higher tier than the best one
 * installed of its kind (on a one-DIMM board it swaps with the old stick, which then returns to the inventory as a lower tier).
 */
export const pendingUpgrade = (s: Snapshot, i: Snapshot['inventory'][number]): boolean => {
  if (!PART_KINDS.has(i.kind)) {
    return false;
  }
  const spec = getSpec(i.spec);
  if (!spec) {
    return false;
  }
  const have = s.devices.filter((d) => d.kind === spec.kind && !d.burnt);
  return have.length === 0 || Math.max(...have.map((d) => getSpec(d.spec)?.tier ?? -1)) < spec.tier;
};
/** The shop tile to buy, pulsed inside the picker (`buy:<spec id>`): the cheapest processor on offer for the spend step. */
export const cpuUpgrades = (s: Snapshot): Snapshot['purchases'] => {
  const have = Math.max(
    -1,
    ...s.devices.filter((d) => d.kind === 'cpu' && !d.burnt).map((d) => getSpec(d.spec)?.tier ?? -1),
  );
  return s.purchases.filter(
    (p) =>
      p.kind === 'cpu' &&
      !p.locked &&
      p.later !== true &&
      (p.blocked ?? '') === '' &&
      (getSpec(p.id)?.tier ?? -1) > have,
  );
};
export const cheapestCpu = (s: Snapshot): string | null => {
  const [c] = cpuUpgrades(s).toSorted((a, b) => a.price - b.price);
  return c ? c.id : null;
};
export const invOf = (s: Snapshot, kind: string): Snapshot['inventory'] => s.inventory.filter((i) => i.kind === kind);
/** Memory fitted now, in bytes (the OS lives in RAM while it runs, so the machine needs a minimum before it can have one). */
const ramBytes = (s: Snapshot): number => {
  let total = 0;
  for (const d of s.devices) {
    if (d.kind !== 'ram' || d.burnt) {
      continue;
    }
    const sp = getSpec(d.spec);
    total += sp && 'sizeBytes' in sp ? sp.sizeBytes : 0;
  }
  return total;
};
export const OS_RAM_BYTES: number = getOsSpec('os1')?.minRamBytes ?? 32 * 1024;
export const OS_RAM_KB: number = OS_RAM_BYTES / 1024;
export const ramShort = (s: Snapshot): boolean => !s.os && ramBytes(s) < OS_RAM_BYTES;
export const ownsStorage = (s: Snapshot): boolean => s.storage.length > 0 || invOf(s, 'storage').length > 0;
export const ownsOs = (s: Snapshot): boolean => Boolean(s.os) || invOf(s, 'os').length > 0;
export const ownsRouter = (s: Snapshot): boolean => Boolean(s.net.router) || invOf(s, 'router').length > 0;
/** Memory is its own lesson while the OS is waiting for it, so the general "fit your new part" step leaves it alone. */
export const fitsGeneralStep = (s: Snapshot, i: Snapshot['inventory'][number]): boolean =>
  pendingUpgrade(s, i) && !(i.kind === 'ram' && ramShort(s) && !ownsOs(s));
/** A spare memory stick big enough on its own (it replaces the small one, or fills a free slot). */
export const hasBigRam = (s: Snapshot): boolean =>
  invOf(s, 'ram').some((i) => {
    const sp = getSpec(i.spec);
    return sp !== undefined && 'sizeBytes' in sp && sp.sizeBytes >= OS_RAM_BYTES;
  });
/** The machine has a network port: the board's own jack, or a network card. */
export const hasJack = (s: Snapshot): boolean =>
  s.board.features.ethernetMbps > 0 || s.devices.some((d) => d.kind === 'nic' && !d.burnt);
export const ownsJackBoard = (s: Snapshot): boolean =>
  hasJack(s) ||
  invOf(s, 'board').some(
    (i) => (BOARD_TIERS[Number(/^board(?<tier>\d+)$/u.exec(i.spec)?.[1])]?.features.ethernetMbps ?? 0) > 0,
  );
/** A case big enough for the Basic board (the first one with a network port) is fitted or waiting in the inventory. */
export const ownsBiggerCase = (s: Snapshot): boolean => s.caseTier >= 1 || invOf(s, 'case').length > 0;
export const OS_PHASES: ReadonlySet<string> = new Set(['idle-os', 'ingesting', 'running-os', 'flashing']);
const pluggedAt = (s: Snapshot, stages: string[]) => s.plugged !== null && stages.includes(s.plugged.stage);
/** The OS has copied a key into its queue (plugged). */
export const ingested = (s: Snapshot): boolean => pluggedAt(s, ['queued', 'running', 'result', 'flashing', 'done']);

/** The fan spots of the fitted CPU heatsink (`cooler0.fan0`...). */
export const coolerFanSpots = (s: Snapshot): string[] => {
  const c = s.devices.find((d) => d.kind === 'cooler');
  return c ? s.slots.filter((x) => x.type === 'fan' && x.id.startsWith(`${c.slot}.fan`)).map((x) => x.id) : [];
};
/** A fan sits on the CPU heatsink, or the cooler takes none (a liquid loop). */
export const cpuFanFitted = (s: Snapshot): boolean => {
  const c = s.devices.find((d) => d.kind === 'cooler');
  if (!c) {
    return true;
  } // no heatsink to clip a fan on: the cooler step asks for it
  const spots = coolerFanSpots(s);
  return spots.length === 0 || s.devices.some((d) => d.kind === 'fan' && spots.includes(d.slot));
};

/** The four cables of the first build, by cable id and the progress flag that says each is in (the fan cable has none: the cable list says). */
export const CABLES: { id: 'atx' | 'cpu' | 'cpufan' | 'video'; flag: keyof Progress | null; end: string }[] = [
  { id: 'atx', flag: 'atxConnected', end: 'psu' },
  { id: 'cpu', flag: 'cpuPowerConnected', end: 'psu' },
  { id: 'cpufan', flag: null, end: 'cooler' },
  { id: 'video', flag: 'videoConnected', end: 'monitor' },
];
