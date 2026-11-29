// The motherboard cards of the UI (docs/VRM.md, docs/UI.md): one per board tier, with its state and its strength against the fitted board.
// Pure, like `vrm.ts`, which re-exports them.

import { BOARD_TIERS } from '../sim/specs';
import type { Snapshot } from '@/worker/game/game';
import { isNextLevelLock, lockOf, lockTooltip, moreOffer } from '../../economy/ui/progress/levelui';
import type * as levelui from '../../economy/ui/progress/levelui';
import { fmtMoney } from '@/core/ui/logic';

/** Slot counts shown on a board card, with the icon that stands for each. */
type BoardSlotIcon = 'cpu' | 'memory' | 'slot' | 'disk' | 'fan' | 'bolt';
interface BoardSlotCount {
  key: string;
  label: string;
  count: number;
  icon: BoardSlotIcon;
}

type BoardCardState = 'installed' | 'dead' | 'crate' | 'ready' | 'poor' | 'blocked' | 'locked' | 'level';

/** One motherboard tier as a card: slots, features, VRM strength with before/after bars, price and the state. */
export interface BoardCard {
  tier: number;
  id: string;
  name: string;
  state: BoardCardState;
  price: number;
  /** Sandbox: nothing is paid. */
  free: boolean;
  /** Why it cannot be taken now (blocked, poor, locked, crate), for the tooltip. */
  reason?: string | undefined;
  /** State `level`: the player level that opens this tier, and whether it is the very next one. */
  lock?: levelui.LevelLock | undefined;
  soon?: boolean;
  /** Copies of this board in the inventory. */
  spares?: number | undefined;
  /** Buying another: set on a fitted or spare card. */
  more?: levelui.MoreOffer | undefined;
  /** The buy (or replace) button is live: the sim offers it, nothing blocks it and it is affordable. */
  canBuy: boolean;
  slots: BoardSlotCount[];
  ethernetMbps: number;
  usbPorts: number;
  displayPorts: number;
  phases: number;
  ampsPerPhase: number;
  /** Total current the phases can deliver, A. */
  totalA: number;
  peakEfficiency: number;
  ripple: number;
  /** The memory regulator of this tier. */
  ramPhases: number;
  ramAmpsPerPhase: number;
  ramTotalA: number;
  /** Bar lengths 0..1 against the strongest tier: the installed board (grey) and this tier (coloured). */
  curBar: number;
  optBar: number;
  trend: 'better' | 'worse' | 'same';
  deltaText: string;
}

const SLOT_LABELS: { key: keyof Tier['slots']; label: string; icon: BoardSlotIcon }[] = [
  { key: 'cpu', label: 'processor sockets', icon: 'cpu' },
  { key: 'dimm', label: 'memory slots', icon: 'memory' },
  { key: 'pcie', label: 'expansion (PCIe) slots', icon: 'slot' },
  { key: 'sata', label: 'drive bays (SATA)', icon: 'disk' },
  { key: 'm2', label: 'M.2 slots (fast drives)', icon: 'disk' },
  { key: 'vrm-sink', label: 'VRM heatsink slots', icon: 'fan' },
  { key: 'ram-sink', label: 'memory VRM heatsink slots', icon: 'fan' },
  { key: 'atx-plus', label: 'big power connector (ATX+)', icon: 'bolt' },
];

type Tier = (typeof BOARD_TIERS)[number];
type Purchase = Snapshot['purchases'][number];

const phaseAmps = (t: { vrm: { phases: number; ampsPerPhase: number } }) => t.vrm.phases * t.vrm.ampsPerPhase;

/** What one tier's state is read from. */
interface Offer {
  s: Snapshot;
  id: string;
  fitted: boolean;
  /** Copies in the inventory. */
  spares: number;
  p: Purchase | undefined;
  lock: levelui.LevelLock | undefined;
  price: number;
  canAfford: boolean;
}

interface Standing {
  state: BoardCardState;
  reason?: string | undefined;
}

const needMore = (o: Offer): string => `Need ${fmtMoney(o.price - o.s.money)} more`;

function fittedStanding(o: Offer): Standing {
  if (!o.s.board?.burnt) {
    return { state: 'installed', reason: 'Fitted in the machine' };
  }
  return { state: 'dead', reason: o.p?.blocked ?? (o.canAfford ? undefined : needMore(o)) };
}

const isBlocked = (p: Purchase): boolean => Boolean(p.blocked);

function shopStanding(o: Offer, p: Purchase): Standing {
  if (p.later === true) {
    return { state: 'locked', reason: p.description ?? 'Not available yet' };
  }
  if (isBlocked(p)) {
    return { state: 'blocked', reason: p.blocked };
  }
  return o.canAfford ? { state: 'ready' } : { state: 'poor', reason: needMore(o) };
}

function standingOf(o: Offer): Standing {
  if (o.fitted) {
    return fittedStanding(o);
  }
  if (o.spares > 0) {
    return { state: 'crate', reason: 'In your inventory: drag it onto the board' };
  }
  const { lock, p, s } = o;
  if (lock) {
    const priceShort = p && !s.sandbox ? o.price - s.money : 0;
    return { state: 'level', reason: lockTooltip(lock, { blocked: p?.blocked, priceShort }) };
  }
  return p ? shopStanding(o, p) : { state: 'locked', reason: 'Not available yet' };
}

function offerOf(s: Snapshot, t: Tier): Offer {
  const id = `board${t.tier}`;
  const p = s.purchases.find((x) => x.id === id);
  const price = p?.price ?? t.price;
  return {
    s,
    id,
    fitted: t.tier === s.boardTier,
    spares: s.inventory.filter((i) => i.spec === id).length,
    p,
    lock: lockOf(s, id, p),
    price,
    canAfford: s.sandbox || (p ? p.affordable : false),
  };
}

/** The shop's side of a card: state, price and what can be done. */
function dealOf(o: Offer) {
  const { s, p, lock, canAfford } = o;
  const { state, reason } = standingOf(o);
  const owned = state === 'installed' || state === 'crate';
  const buyable = state === 'ready' || state === 'dead';
  return {
    state,
    price: o.price,
    free: s.sandbox,
    reason,
    lock,
    spares: o.spares > 0 ? o.spares : undefined,
    more: p && p.later !== true && owned ? moreOffer(s, p, lock) : undefined,
    soon: isNextLevelLock(lock, s.level.level),
    canBuy: buyable && p !== undefined && !isBlocked(p) && canAfford,
  };
}

/** The tier's own data: slots, ports and both regulators. */
function dataOf(t: Tier) {
  return {
    slots: SLOT_LABELS.map((x) => ({
      key: x.key,
      label: x.label,
      icon: x.icon,
      count: t.slots[x.key] ?? 0,
    })).filter((x) => x.count > 0),
    ethernetMbps: t.features.ethernetMbps,
    usbPorts: t.features.usbPorts,
    displayPorts: t.features.displayPorts,
    phases: t.vrm.phases,
    ampsPerPhase: t.vrm.ampsPerPhase,
    totalA: phaseAmps(t),
    peakEfficiency: t.vrm.peakEfficiency,
    ripple: t.vrm.ripple,
    ramPhases: t.ramVrm.phases,
    ramAmpsPerPhase: t.ramVrm.ampsPerPhase,
    ramTotalA: t.ramVrm.phases * t.ramVrm.ampsPerPhase,
  };
}

function trendOf(a: number, curA: number): BoardCard['trend'] {
  if (a === curA) {
    return 'same';
  }
  return a > curA ? 'better' : 'worse';
}

/** The tier's VRM strength (`a`, amps) against the fitted board's and the strongest tier's. */
function strengthOf(a: number, curA: number, maxA: number) {
  const diff = a - curA;
  return {
    curBar: curA / maxA,
    optBar: a / maxA,
    trend: trendOf(a, curA),
    deltaText: diff === 0 ? 'same' : `${diff > 0 ? '+' : '-'}${Math.abs(diff)} A`,
  };
}

/** Cards for every board tier: the installed one, the spares you own and each tier the shop sells (smaller ones too: a downgrade, a second machine). */
export function boardCards(s: Snapshot): BoardCard[] {
  const maxA = Math.max(...BOARD_TIERS.map((t) => phaseAmps(t)));
  // oxlint-disable-next-line typescript/no-non-null-assertion -- the table is never empty: tier 0 is the first board
  const curA = phaseAmps(BOARD_TIERS[s.boardTier] ?? BOARD_TIERS[0]!);
  return BOARD_TIERS.map((t) => cardOf(offerOf(s, t), t, { curA, maxA }));
}

function cardOf(o: Offer, t: Tier, amps: { curA: number; maxA: number }): BoardCard {
  return {
    tier: t.tier,
    id: o.id,
    name: t.name,
    ...dealOf(o),
    ...dataOf(t),
    ...strengthOf(phaseAmps(t), amps.curA, amps.maxA),
  };
}
