// The pointer moves while a drag holds something (drag3d.ts): what is under it, and what the ghost says.
import { overInventory } from '@/app/interaction';
import { filled } from './device';
import type { DragLabels } from './labels';
import { target, within } from './targets';
import type { Cord, DragEnv, Held, Key, Lifted, Part, Point } from './types';

export const onInventory = ({ cx, cy }: Point): boolean => Boolean(document.elementFromPoint(cx, cy)?.closest('.inv'));

interface Moving {
  env: DragEnv;
  labels: DragLabels;
  at: Point;
}

function deviceHint(over: boolean, osDrive: boolean): string {
  if (!over) {
    return 'Drop on the inventory to unmount it';
  }
  return osDrive ? 'Let go to remove the OS and the drive' : 'Let go to put it in the inventory';
}

function moveDevice({ labels, at }: Moving, c: Lifted): void {
  const over = onInventory(at);
  overInventory.value = over;
  labels.mark(over);
  labels.set(deviceHint(over, c.osDrive), over);
}

function moveCable({ env, labels, at: { cx, cy } }: Moving, c: Cord & Held): void {
  const raw = env.inside(cx, cy) ? env.idAt(cx, cy, true) : null;
  if (c.live) {
    env.hand?.move(cx, cy, raw);
    const l = env.hand?.label();
    labels.set(l?.text ?? c.name, Boolean(l?.ok));
    return;
  }
  c.over = filled(raw) && env.inMachine(raw) ? raw : null;
  labels.set(c.name, filled(c.over));
}

/** (The port is behind the case's side panel: a drop near it on the screen counts.) */
function moveKey({ env, labels, at: { cx, cy } }: Moving, c: Key & Held, id: string | null): void {
  c.over = id === 'usb' || id === `key:${c.key}` || (env.inside(cx, cy) && env.onPort(cx, cy)) ? 'usb' : null;
  const over = filled(c.over);
  labels.set(filled(c.why) && over ? c.why : c.name, over && !filled(c.why));
}

function movePart({ env, labels, at }: Moving, c: Part & Held, id: string | null): void {
  c.over = target(c, id) ?? within(env, c, at);
  labels.set(filled(c.why) && filled(id) ? c.why : c.name, filled(c.over));
}

export function moveHeld(m: Moving, c: Held): void {
  const {
    env,
    at: { cx, cy },
  } = m;
  m.labels.follow(cx, cy);
  if (c.dev) {
    moveDevice(m, c);
    return;
  }
  const id = env.inside(cx, cy) ? env.idAt(cx, cy) : null;
  if (c.cable !== undefined) {
    moveCable(m, c);
  } else if (c.key === undefined) {
    movePart(m, c, id);
  } else {
    moveKey(m, c, id);
  }
}
