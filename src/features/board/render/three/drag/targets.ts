// Where a drag can drop (drag3d.ts): the sockets the scene outlines, and the one under the pointer.
import { snapshot } from '@/app/store';
import type { Snapshot } from '@/worker/protocol';
import type { PlugHand } from '../plughand3d';
import { filled } from './device';
import type { DragEnv, Held, Part, Point } from './types';

/** The ids the scene should outline now: every socket the dragged part fits (an occupied one by its device), and the one under the pointer. */
export function outlined(c: Held | null, s: Snapshot | null, hand: PlugHand | null): string[] {
  if (!c || !s) {
    return [];
  }
  if (c.cable !== undefined) {
    return c.live ? (hand?.targets() ?? []) : [];
  }
  if (c.dev) {
    return [];
  }
  if (c.key !== undefined) {
    return filled(c.why) ? [] : ['usb'];
  }
  if (filled(c.why)) {
    return [];
  }
  return [...c.free, ...c.swap].map((slot) => s.devices.find((d) => d.slot === slot)?.id ?? slot);
}

/** The slot (or `case` / `board`) a scene id means for the dragged part: a socket, or the device standing in one. */
export function slotOf(id: string | null): string | null {
  const s = snapshot.peek();
  if (!filled(id) || !s) {
    return null;
  }
  return s.devices.find((d) => d.id === id)?.slot ?? id;
}

/** A valid socket whose box on the screen holds the pointer (a thin or hollow object, such as the router's antennas, gives the ray nothing to hit): the smallest such. */
export function within({ boxOf }: DragEnv, c: Part, { cx, cy }: Point): string | null {
  if (filled(c.why)) {
    return null;
  }
  let best: string | null = null,
    area = Infinity;
  for (const id of [...c.free, ...c.swap]) {
    const b = boxOf(id);
    if (b && cx >= b.x && cx <= b.x + b.w && cy >= b.y && cy <= b.y + b.h && b.w * b.h < area) {
      best = id;
      area = b.w * b.h;
    }
  }
  return best;
}

const firstOf = (c: Part, prefix: string): string | null =>
  [...c.free, ...c.swap].find((q) => q.startsWith(prefix)) ?? null;

/**
 * The cooler's seat is the processor's: a cooler dropped on the CPU (or its package) takes the cooler socket
 * (and the other way: a processor dropped on the cooler that stands over its socket takes the processor's).
 */
function pairedSeat(c: Part, slot: string | null): string | null {
  if (filled(slot) && /^cpu\d+$/u.test(slot)) {
    return firstOf(c, 'cooler');
  }
  if (filled(slot) && /^cooler\d+$/u.test(slot)) {
    return firstOf(c, 'cpu');
  }
  return null;
}

/** The monitor and the power supply stand for their sockets (they are not on the board). */
const OFF_BOARD = new Map([
  ['monitor', 'display'],
  ['psu', 'atx'],
]);

function offBoardSeat(c: Part, id: string): string | null {
  const kind = OFF_BOARD.get(id);
  return kind === undefined ? null : firstOf(c, kind);
}

function wholeSeat(c: Part, id: string): string | null {
  if (id === 'case' || id === 'io' || id === 'board') {
    return ['case', 'board'].find((w) => c.free.has(w)) ?? null;
  }
  return null;
}

/** The id to install onto (a socket, or `case` for a whole-case or whole-board item), when it is valid. */
export function target(c: Part, id: string | null): string | null {
  if (filled(c.why) || !filled(id)) {
    return null;
  }
  const slot = slotOf(id);
  if (filled(slot) && (c.free.has(slot) || c.swap.has(slot))) {
    return slot;
  }
  return pairedSeat(c, slot) ?? offBoardSeat(c, id) ?? wholeSeat(c, id);
}
