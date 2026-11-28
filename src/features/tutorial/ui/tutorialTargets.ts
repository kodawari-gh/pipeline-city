// What a tutorial step lights up in the world (see tutorial.ts). Pure.

import { invOf } from './tutorialQueries';
import type { Dragging } from '@/app/interaction';
import type { Snapshot } from '@/worker/game/game';
import { levelBar } from '../../economy/ui/progress/levelui';

/** The inventory button (bottom bar). A UI-only id: the renderer ignores it, the bar pulses the button. */
export const INVENTORY_ID = 'inventory';

type Targets = (s: Snapshot) => string[];

/** A part swap is queued behind a running job: the player has done their bit, so point at the work instead of the shelf. */
export const whileSwapQueued =
  (targets: Targets): Targets =>
  (s) =>
    s.pendingSwaps.length > 0 ? ['monitor'] : targets(s);

/** Nothing is lit while the player cannot pay for the thing the step asks them to buy: the grey line says how much is missing. */
export const whenAffordable =
  (id: string | ((s: Snapshot) => string | null), targets: Targets): Targets =>
  (s) => {
    const sid = typeof id === 'string' ? id : id(s);
    const p = sid === null ? undefined : s.purchases.find((x) => x.id === sid);
    return p && !p.affordable ? [] : targets(s);
  };

export const BROKE = ' Short on cash? Keep delivering jobs: the tile glows once you can afford it.';

/**
 * Plugging a key: light the key until the player takes hold of it (a click plugs it by itself), then only the port it goes
 * into. Never both at once: that reads as two things to do.
 */
export const plugTarget = (
  s: Snapshot,
  drag: Dragging | null | undefined,
  key: Snapshot['tray'][number] | undefined,
): string[] => {
  if (drag?.kind === 'key') {
    return ['usb'];
  }
  if (key) {
    return [`key:${key.id}`];
  }
  return s.plugged ? [] : ['tray'];
};

/** Inventory items of a kind plus the free slots they fit. */
export const installTargets =
  (kind: string): Targets =>
  (s) => {
    const items = invOf(s, kind);
    return [...items.map((i) => `inv:${i.id}`), ...items.flatMap((i) => i.freeSlots)];
  };

/** Items to drag out of the inventory, the free slots they fit and the fitted parts they replace. */
export const swapTargets = (items: Snapshot['inventory']): string[] =>
  items.flatMap((i) => [`inv:${i.id}`, ...i.freeSlots, ...i.swapSlots]);

export const levelMeter = (s: Snapshot): { pct: number; label: string } => {
  const m = levelBar(s);
  return { pct: m.pct, label: m.label };
};
