// Dragging parts in the 3D world (the 2D rules are in docs/render/interact.md, "Interaction"): a part from the inventory onto a socket, an installed
// part back to the inventory shelf, a key to the USB port, a cable's plug in or out of its socket. A cable with a rig is held in the scene by the
// plug hand (plughand3d.ts: the plug follows the pointer, slides in, pulls out); this keeps the gesture, the label and the messages (DOM). The
// targets are outlined by board3d.ts. The pieces: `drag/`.
import { dragging, overInventory } from '@/app/interaction';
import { playCue } from '@/app/audio/engine';
import { disconnectCable, snapshot } from '@/app/store';
import { finishHeld } from './drag/finish';
import { follow } from './drag/gesture';
import type * as gestureTypes from './drag/gesture';
import { DragLabels } from './drag/labels';
import { moveHeld } from './drag/move';
import { outlined } from './drag/targets';
import type { Dev, DragEnv, Held, Release } from './drag/types';

export { deviceOf } from './drag/device';

const hot = (k: string): boolean =>
  k === 'video' ||
  k === 'lan' ||
  k === 'pcmains' ||
  k === 'monmains' ||
  /^(?:cpufan|vrmfan|ramfan|sysfan|fan:)/u.test(k);
const NO_EJECT = new Set(['loading', 'running', 'writing']);

/** Why the plugged key must stay in the port now, or null. */
function ejectRefusal(s: NonNullable<ReturnType<typeof snapshot.peek>>): string | null {
  if (s.os && s.plugged && !s.plugged.done && s.plugged.stage !== 'tray') {
    return 'The OS is working on it. The key pops out by itself.';
  }
  return NO_EJECT.has(s.phase) ? 'The job is still running. The key pops out by itself when it is done.' : null;
}

/** What a drag asks of the scene (`DragEnv`), the canvas it works over and the plug hand that holds a cable's plug (null: none). */
interface DragScene extends Pick<DragEnv, 'idAt' | 'inMachine' | 'hand' | 'onPort' | 'boxOf'> {
  canvas: HTMLCanvasElement;
}

export class Drag3D {
  private cur: Held | null = null;
  private readonly labels = new DragLabels();
  private readonly env: DragEnv;

  constructor({ idAt, canvas, inMachine, hand, onPort, boxOf }: DragScene) {
    const inside = (cx: number, cy: number): boolean => {
      const r = canvas.getBoundingClientRect();
      return cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom;
    };
    const toast = (text: string, cx: number, cy: number): void => {
      this.toast(text, cx, cy);
    };
    this.env = { idAt, inside, inMachine, hand, onPort, boxOf, toast };
  }

  get busy(): boolean {
    return this.cur !== null;
  }

  /** Does the drag go into the case (a part, or a cable other than the ones out on the desk): the side panel opens for it. */
  get intoCase(): boolean {
    const c = this.cur;
    if (!c) {
      return false;
    }
    return c.key === undefined && !(c.cable !== undefined && /^(?:video|lan|pcmains|monmains)$/u.test(c.cable));
  }

  /** The ids the scene should outline now. */
  targets(): string[] {
    return outlined(this.cur, snapshot.peek(), this.env.hand);
  }

  beginPart(invId: string, e: PointerEvent): void {
    if (this.cur) {
      return;
    }
    const s = snapshot.peek(),
      it = s?.inventory.find((x) => x.id === invId);
    if (!s || !it) {
      return;
    }
    this.cur = {
      invId,
      name: it.name,
      free: new Set(it.freeSlots),
      swap: new Set(it.swapSlots),
      why: it.installable ? null : (it.reason ?? 'Nowhere to put this right now'),
      over: null,
    };
    dragging.value = { kind: 'part', id: invId };
    playCue('ui_pickup');
    this.run({ id: e.pointerId, cx: e.clientX, cy: e.clientY, target: e.target });
  }

  /** Lift an installed part. Refused (and false) while the machine runs. */
  beginDevice(dev: Dev, e: PointerEvent): boolean {
    const s = snapshot.peek();
    if (this.cur || !s) {
      return false;
    }
    if (s.powered) {
      this.toast('Power the machine off first: parts only come out while it is off.', e.clientX, e.clientY);
      return false;
    }
    this.cur = { dev, name: dev.name ?? dev.spec, osDrive: s.os?.deviceId === dev.id, over: null };
    dragging.value = { kind: 'part', id: dev.id, fromBoard: true };
    playCue('ui_pickup');
    overInventory.value = false;
    this.run({ id: e.pointerId, cx: e.clientX, cy: e.clientY, target: null });
    return true;
  }

  /** Pick up a cable: the plug hand takes its plug (a plugged one is pulled out); a cable with no rig comes out at once, as in 2D. */
  beginCable(kind: string, e: PointerEvent): boolean {
    const s = snapshot.peek();
    if (this.cur || !s) {
      return false;
    }
    if (s.powered && !hot(kind)) {
      this.toast('Power the machine off first: the PSU cables carry live power.', e.clientX, e.clientY);
      return false;
    }
    const live = Boolean(this.env.hand?.grab(kind, e.clientX, e.clientY));
    if (!live && s.cables.find((c) => c.id === kind)?.connected === true) {
      disconnectCable(kind);
    }
    this.cur = { cable: kind, name: `cable ${kind}`, live, over: null };
    dragging.value = { kind: 'cable', id: `cable.${kind}` };
    this.run({ id: e.pointerId, cx: e.clientX, cy: e.clientY, target: null });
    return true;
  }

  /** Pick up a key: from the tray to the USB port, or the plugged one away from it. */
  beginKey(keyId: number, e: PointerEvent): boolean {
    const s = snapshot.peek();
    if (this.cur || !s) {
      return false;
    }
    const plugged = s.plugged?.id === keyId;
    const refusal = plugged ? ejectRefusal(s) : null;
    if (refusal !== null) {
      this.toast(refusal, e.clientX, e.clientY);
      return false;
    }
    this.cur = {
      key: keyId,
      plugged,
      why: !plugged && s.plugged ? 'A key is already in the USB port' : null,
      name: 'USB key',
      over: null,
    };
    dragging.value = { kind: 'key', id: `key:${keyId}` };
    this.run({ id: e.pointerId, cx: e.clientX, cy: e.clientY, target: null });
    return true;
  }

  toast(text: string, cx: number, cy: number): void {
    this.labels.toast(text, cx, cy);
  }

  // ---- the gesture ----
  private run(press: gestureTypes.Press): void {
    follow(press, {
      start: () => {
        this.labels.make(press.cx, press.cy, this.cur?.name ?? '');
      },
      move: (at) => {
        if (this.cur) {
          moveHeld({ env: this.env, labels: this.labels, at }, this.cur);
        }
      },
      finish: (at) => {
        this.finish(at);
      },
    });
  }

  private finish(at: Release): void {
    const c = this.cur;
    this.cur = null;
    overInventory.value = false;
    dragging.value = null;
    this.labels.drop();
    if (c) {
      finishHeld(this.env, c, at);
    }
  }
}
