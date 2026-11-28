// The watts behind the power lens (docs/render/power.md): where the machine's draw goes, cable by cable and part by part, from one snapshot. Directions are
// source to sink: wall to machine, supply to board, board to part. Pure: no Three, no DOM, so it is tested alone (`ledger.test.ts`).
import type { Snapshot } from '@/worker/protocol';
import { must } from '@/core/render/must';
import { assignLeads } from '@/features/board/sim/cables';
import { fanHost } from '@/features/board/sim/board';
import { getSpec } from '@/features/board/sim/specs';

/** A run of power: carrying watts, standing still (the machine is off, nothing draws) or cut (its plug is out). */
export type FlowState = 'on' | 'idle' | 'missing';

/** A group of parts drawing together (all the RAM sticks, all the case fans). */
interface KindDraw {
  w: number;
  ids: string[];
}

export interface Ledger {
  /** The machine draws now: it is powered and its supply holds. */
  on: boolean;
  hasPsu: boolean;
  hasMonitor: boolean;
  /** What the wall gives the monitor, what it gives the PC (the total less the monitor), and what the meter reads at the wall (the supply's losses are in it). */
  monW: number;
  pcW: number;
  wallW: number;
  /** The supply's load and rating (W), and whether it tripped. */
  loadW: number;
  budgetW: number;
  tripped: boolean;
  /** The draw at which a line or a part reads full on the lens's scale (`levelOf`): the machine's own draw, so the busiest runs read hottest. */
  refW: number;
  /** Each part's draw by device id (the supply: what it hands the machine). */
  part: ReadonlyMap<string, number>;
  /** Each cable's draw by cable id (a drive's SATA lead is `<device id>:power`). The two cords from the wall, the supply's cables, the fans' cords. */
  cable: ReadonlyMap<string, number>;
  /** What each part takes through the board's own copper, by device id: a card, its share from the slot (its leads bring the rest); a SATA drive, nothing (its lead brings it all). */
  board: ReadonlyMap<string, number>;
  /** The draw of each kind of part (`cpu`, `ram`, `storage`, `gpu`, `fan`...), the supply and the monitor left out. */
  kinds: ReadonlyMap<string, KindDraw>;
  /** What each regulator hands on (`out`, W: the processor's, the memory's) and what it wastes as heat (`loss`, W): it takes in the two. */
  vrm: { cpu: { out: number; loss: number }; ram: { out: number; loss: number } };
  /** Is this cable out of its socket? Only a cable the sim lists (it needs it, or it is plugged) can be. */
  missing: (id: string) => boolean;
  /** The state of a cable's run. */
  state: (id: string) => FlowState;
}

/** The watts as words: a decimal under 10 W, whole above. */
export const wattsText = (w: number): string =>
  w >= 10 ? `${Math.round(w)} W` : `${(Math.round(w * 10) / 10).toFixed(1)} W`;

/** The cable a fan header's fan or a pump follows, by the kind of the part that hosts it. */
const HEADER: Readonly<Record<string, string>> = { cooler: 'cpufan', 'vrm-sink': 'vrmfan', 'ram-sink': 'ramfan' };

const sum = (a: Iterable<number>): number => {
  let t = 0;
  for (const x of a) {
    t += x;
  }
  return t;
};

type Device = Snapshot['devices'][number];
/** A part's draw now: nothing while the machine is off. */
type Watts = (d: { powerW: number }) => number;
/** A card that may take PCIe leads. */
interface Card {
  slot: string;
  loadW: number;
  w: number;
}

/** What the split reads: the cards, the SATA drives' slots, and what the whole machine and its processor draw. */
interface Draws {
  w: Watts;
  cards: Card[];
  sata: ReadonlyMap<string, string>;
  pcW: number;
  cpuW: number;
  monW: number;
}

/** What each of a card's feeds brings (each lead, and the slot): its draw in equal shares. */
const shareOf = (c: Card): number => c.w / (assignLeads([c]).length + 1);

/** The board header cable that feeds a part: a fan follows the part that hosts it, a loop's pump has its own. */
function headerOf(s: Snapshot, d: Device): string | undefined {
  if (d.kind !== 'fan') {
    return HEADER[d.kind];
  }
  const host = fanHost(d.slot),
    h = s.devices.find((x) => x.slot === host);
  return h ? HEADER[h.kind] : undefined;
}

/** The fans: a heatsink's, a sink's and the pump on their board header; a case fan on its mount's cord to the hub, and the hub's cord carries them all. */
function fanWatts(cable: Map<string, number>, s: Snapshot, w: Watts): void {
  let hub = 0;
  for (const d of s.devices) {
    if (d.kind === 'fan' && fanHost(d.slot) === null) {
      cable.set(`fan:${d.slot}`, w(d));
      hub += w(d);
      continue;
    }
    const id = headerOf(s, d);
    if (id !== undefined) {
      cable.set(id, (cable.get(id) ?? 0) + w(d));
    }
  }
  cable.set('sysfan', hub);
}

/** Each cable's draw. A cord that is out carries nothing. */
function cableWatts(s: Snapshot, draws: Draws, missing: (id: string) => boolean): Map<string, number> {
  const { w, cards, pcW, cpuW } = draws;
  const sataDrives = s.devices.filter((d) => draws.sata.has(d.slot));
  const cable = new Map<string, number>();
  // the PCIe leads
  for (const l of assignLeads(cards)) {
    const card = cards.find((q) => q.slot === l.slot);
    cable.set(l.lead, shareOf(must(card, 'card of the lead')));
  }
  for (const d of sataDrives) {
    cable.set(`${d.id}:power`, w(d));
  }
  fanWatts(cable, s, w);
  cable.set('cpu', cpuW);
  const drivesW = sum(sataDrives.map((d) => w(d))),
    leads = [...cable].filter(([id]) => /^pcie\d*$/u.test(id)),
    leadsW = sum(leads.map(([, x]) => x));
  cable.set('atx', Math.max(0, pcW - cpuW - drivesW - leadsW));
  cable.set('pcmains', pcW);
  cable.set('monmains', draws.monW);
  for (const [id] of cable) {
    if (missing(id)) {
      cable.set(id, 0);
    }
  }
  return cable;
}

/** What a part takes through the board's copper. */
function boardShare(d: Device, draws: Draws): number {
  if (draws.sata.has(d.slot)) {
    return 0;
  }
  const card = draws.cards.find((c) => c.slot === d.slot);
  return card ? shareOf(card) : draws.w(d);
}

/** Each part's draw, its share through the board, and the draw of each kind of part. */
function partWatts(s: Snapshot, draws: Draws): Pick<Ledger, 'part' | 'board' | 'kinds'> {
  const part = new Map<string, number>();
  const board = new Map<string, number>();
  const kinds = new Map<string, KindDraw>();
  for (const d of s.devices) {
    if (d.kind === 'psu') {
      part.set(d.id, draws.pcW);
      continue;
    }
    part.set(d.id, draws.w(d));
    board.set(d.id, boardShare(d, draws));
    if (d.kind === 'display') {
      continue;
    }
    const k = kinds.get(d.kind) ?? { w: 0, ids: [] };
    k.w += draws.w(d);
    k.ids.push(d.id);
    kinds.set(d.kind, k);
  }
  return { part, board, kinds };
}

/** The regulators: the processor's hands on the processor's draw, the memory's the sticks' (what each wastes is the heat it makes: `VrmSnap.heatW`). */
function vrmWatts(s: Snapshot, on: boolean, out: { cpu: number; ram: number }): Ledger['vrm'] {
  const loss = (heatW: number | undefined): number => (on ? Math.max(0, heatW ?? 0) : 0);
  return {
    cpu: { out: out.cpu, loss: loss(s.board?.vrm?.heatW) },
    ram: { out: out.ram, loss: loss(s.board?.ramVrm?.heatW) },
  };
}

/** What the split reads, from a snapshot. */
function drawsOf(s: Snapshot, on: boolean): Draws {
  const w: Watts = (d) => (on ? d.powerW : 0);
  const kindW = (kind: string): number => sum(s.devices.filter((d) => d.kind === kind).map((d) => w(d)));
  const monW = kindW('display'),
    drives = s.storage.filter((d) => d.slot.startsWith('sata'));
  return {
    w,
    monW,
    cpuW: kindW('cpu'),
    pcW: on ? Math.max(0, s.power.totalW - monW) : 0,
    sata: new Map(drives.map((d) => [d.slot, d.deviceId] as const)),
    cards: s.devices
      .filter((d) => (d.kind === 'gpu' || d.kind === 'npu') && !d.burnt)
      .map((d) => ({ slot: d.slot, loadW: getSpec(d.spec)?.loadW ?? 0, w: w(d) })),
  };
}

/** The state of a run that is not cut: it carries watts or stands still. */
const flowOf = (w: number): FlowState => (w > 0.05 ? 'on' : 'idle');

/**
 * Split the machine's draw over its cables: the PC cord carries what the machine takes less the monitor, the monitor's cord the monitor, the 8-pin the CPU, each
 * PCIe lead its share of its card (the card takes its draw in equal shares from the slot and each of its leads), each drive's lead the drive, each fan's cord
 * the fan, and the 24-pin the rest (the board: memory, cards' slot shares, drives on the board, the fan headers, the regulators' losses). So the cables add up
 * to the cord.
 */
export function powerLedger(s: Snapshot): Ledger {
  const on = s.powered && !s.power.off;
  const draws = drawsOf(s, on);
  const listed = new Map<string, boolean>(s.cables.map((c) => [c.id, c.connected]));
  const missing = (id: string): boolean => listed.get(id) === false;
  const cable = cableWatts(s, draws, missing);
  const parts = partWatts(s, draws);
  const loadW = on ? s.power.totalW : 0;
  return {
    on,
    hasPsu: s.devices.some((d) => d.kind === 'psu'),
    hasMonitor: s.devices.some((d) => d.kind === 'display'),
    monW: draws.monW,
    pcW: draws.pcW,
    wallW: s.energy.wallW,
    loadW,
    budgetW: s.power.budgetW,
    tripped: s.power.tripped,
    refW: Math.max(60, loadW),
    ...parts,
    cable,
    vrm: vrmWatts(s, on, { cpu: draws.cpuW, ram: parts.kinds.get('ram')?.w ?? 0 }),
    missing,
    state: (id) => (missing(id) ? 'missing' : flowOf(cable.get(id) ?? 0)),
  };
}
