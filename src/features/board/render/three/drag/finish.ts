// The end of a drag (drag3d.ts): what the drop does, by what was held.
import { connectCable, ejectKey, install, plugKey, snapshot, uninstall, uninstallOs } from '@/app/store';
import { filled } from './device';
import { onInventory } from './move';
import { slotOf, target, within } from './targets';
import type { Cord, DragEnv, Held, Key, Lifted, Part, Release } from './types';

function finishDevice(c: Lifted, at: Release): void {
  if (!at.cancelled && onInventory(at)) {
    if (c.osDrive) {
      uninstallOs();
    }
    uninstall(c.dev.id);
  }
}

function finishCable(env: DragEnv, c: Cord, { cx, cy, cancelled }: Release): void {
  if (c.live) {
    env.hand?.release(cx, cy, cancelled);
    return;
  }
  const id = !cancelled && env.inside(cx, cy) ? env.idAt(cx, cy, true) : null;
  if (filled(id) && env.inMachine(id)) {
    connectCable(c.cable);
  } else if (!cancelled && filled(id) && snapshot.peek()?.cables.find((x) => x.id === c.cable)?.connected === false) {
    env.toast('Drop the plug on the machine.', cx, cy);
  }
}

function finishKey(env: DragEnv, c: Key, { cx, cy, cancelled }: Release): void {
  const onPort = !cancelled && env.inside(cx, cy) && (env.idAt(cx, cy) === 'usb' || env.onPort(cx, cy));
  if (!c.plugged && onPort) {
    if (filled(c.why)) {
      env.toast(c.why, cx, cy);
    } else {
      plugKey(c.key);
    }
  } else if (c.plugged && !cancelled && env.inside(cx, cy) && !onPort && env.idAt(cx, cy) !== `key:${c.key}`) {
    ejectKey();
  }
}

/** Why a part dropped on this id goes nowhere, when there is something to say. */
function misfit(c: Part, id: string | null): string | null {
  if (filled(c.why)) {
    return filled(id) ? c.why : null;
  }
  const slot = slotOf(id),
    fanSize = snapshot.peek()?.slots.find((x) => x.id === slot)?.size;
  if (filled(fanSize)) {
    return `${c.name} does not fit: this spot takes a ${fanSize} mm fan.`;
  }
  if (filled(slot) && /^[a-z]+\d+$/u.test(slot)) {
    return `${c.name} does not fit the ${slot.replace(/\d+$/u, '')} socket.`;
  }
  return null;
}

function finishPart(env: DragEnv, c: Part, at: Release): void {
  const { cx, cy, cancelled } = at;
  if (cancelled || !env.inside(cx, cy)) {
    return;
  }
  const id = env.idAt(cx, cy),
    over = target(c, id) ?? within(env, c, at);
  if (filled(over)) {
    install(c.invId, over === 'case' || over === 'board' ? undefined : over);
    return;
  }
  const message = misfit(c, id);
  if (message !== null) {
    env.toast(message, cx, cy);
  }
}

export function finishHeld(env: DragEnv, c: Held, at: Release): void {
  if (c.dev) {
    finishDevice(c, at);
  } else if (c.cable !== undefined) {
    finishCable(env, c, at);
  } else if (c.key === undefined) {
    finishPart(env, c, at);
  } else {
    finishKey(env, c, at);
  }
}
