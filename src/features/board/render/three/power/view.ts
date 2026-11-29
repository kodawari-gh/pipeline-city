// The power lens in 3D (docs/render/power.md): the machine's power as light in its own space. The cables are the real ones (`Machine3D.cableRuns`: the strands the
// sleeves are made from), the board's copper is its own traces, and the runs behind the tray are drawn dim through the parts; pulses run along them toward the part, closer
// and faster the more watts (flows.ts). The parts glow by what they draw on the power scale (`Machine3D.powerGlow`), the room goes dark under a veil, a ring and words
// mark every cable that is out. The words (`powerDraw`) are pinned to 3D points as light DOM pills, with a bar that tells the scale.
// What is built once (the shape) changes only when a cable, a part or the board does; a snapshot only rewrites a few numbers.
/* oxlint-disable import/max-dependencies -- the lens's view wires every part of the power picture */
import * as THREE from 'three';
import type { Snapshot } from '@/worker/protocol';
import { viewInset } from '@/app/hover';
import { must } from '@/core/render/must';
import { POWER_VEIL } from '@/core/render/three/powerscale';
import { BOARD_Z, CASE_Z } from '@/features/room/render/three/roomplan';
import { LAYOUT_CASE, LAYOUT_TIER } from '../../layout/layout';
import * as routes from '../../wiring/routes';
import { AirTags3D } from '../air/airtags';
import { psuBay } from '../air/plan';
import { makeVeil } from '../air/ribbons';
import type { Machine3D } from '../machine3d';
import { slotRects } from '../slots3d';
import { PowerFlows } from './flows';
import { powerLedger } from './ledger';
import * as net from './net';

/**
 * What everything multiplies by under the lens: a near black with a little blue, so that only the power parts (their glow is lifted by the same veil,
 * `POWER_LIFT`) and the lines of the net stand out of it.
 */
const VEIL = POWER_VEIL;

/**
 * The words of detail (each part's draw) show while the case takes more than `BIG` of the view's height, and go while it takes less than `SMALL`: in the room's view the
 * machine is small and a dozen pills would cover it. The two differ so that a view that rests between them does not flicker.
 */
const BIG = 0.52,
  SMALL = 0.45;

/** The eight corners of the case's box (the machine without its cords): the lens measures how big the machine is on the screen by them. */
function caseCorners(machine: Machine3D): THREE.Vector3[] {
  const box = new THREE.Box3();
  for (const o of machine.caseRoots) {
    box.expandByObject(o);
  }
  if (box.isEmpty()) {
    return [];
  }
  const a = box.min,
    b = box.max;
  return [0, 1, 2, 3, 4, 5, 6, 7].map(
    (i) => new THREE.Vector3(i & 1 ? b.x : a.x, i & 2 ? b.y : a.y, i & 4 ? b.z : a.z),
  );
}

export class PowerView3D {
  private readonly group = new THREE.Group();
  private readonly veil = makeVeil(VEIL);
  private readonly tags = new AirTags3D();
  private flows: PowerFlows | null = null;
  private shape: net.PowerShape | null = null;
  private drawn: net.PowerDraw | null = null;
  private machine: Machine3D | null = null;
  private seen: Snapshot | null = null;
  private key = '';
  private rev = -1;
  private held = '';
  private buses: { key: string; list: routes.Bus[] } | null = null;
  private glowing = false;
  private clock = 0;
  private corners: THREE.Vector3[] = [];
  private detail = true;
  private readonly p = new THREE.Vector3();
  /** Milliseconds a frame of the lens takes on the main thread, smoothed (a new machine's shape included). */
  cost = 0;

  constructor(
    scene: THREE.Scene,
    private readonly dom: HTMLElement | null = null,
  ) {
    this.group.add(this.veil);
    this.group.visible = false;
    scene.add(this.group);
    if (import.meta.env.DEV && typeof window !== 'undefined') {
      Object.assign(globalThis, { __power: this });
    }
  }

  // (for the developer: `window.__power`)
  get shapeNow(): net.PowerShape | null {
    return this.shape;
  }
  get drawNow(): net.PowerDraw | null {
    return this.drawn;
  }
  get flowsNow(): PowerFlows | null {
    return this.flows;
  }
  /** The words pinned now: those of detail only while the machine is big on the screen. */
  get wordsNow(): net.PowerDraw['tags'] {
    return this.words();
  }

  /** Is the lens drawing? */
  get shown(): boolean {
    return this.group.visible;
  }

  hide(): void {
    this.group.visible = false;
    this.tags.show(false);
    // (the parts take their own look back)
    if (this.glowing) {
      this.machine?.powerGlow(null);
      this.glowing = false;
    }
  }

  /** The board's traces for this tier and case. */
  private busesFor(): routes.Bus[] {
    const key = `${LAYOUT_TIER}|${LAYOUT_CASE}`;
    if (!this.buses || this.buses.key !== key) {
      this.buses = { key, list: routes.buildBuses() };
    }
    return this.buses.list;
  }

  /** Make the lines of a new machine. */
  private rebuild(s: Snapshot, machine: Machine3D): void {
    this.flows?.dispose();
    // (the source is the real wall plate, the studio's or the room's: the lens's plate takes its outline, lying just over its face)
    const shape = net.powerShape({
      s,
      runs: machine.cableRuns(),
      buses: this.busesFor(),
      slots: slotRects(s),
      psu: psuBay(s),
      boardZ: BOARD_Z,
      hubZ: CASE_Z + 290,
      outlet: { box: machine.outlet, lift: 14 },
    });
    this.shape = shape;
    this.flows = new PowerFlows(shape);
    this.group.add(this.flows.mesh);
    this.seen = null;
    this.held = '';
    this.corners = caseCorners(machine);
  }

  /** The share (0 to 1) of the view's height the case takes: its box's corners, projected, as much of it as is across the view. 1 when the eye is in or behind it. */
  private share(cam: THREE.PerspectiveCamera): number {
    cam.updateMatrixWorld();
    cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    let lo = Infinity,
      hi = -Infinity,
      left = Infinity,
      right = -Infinity;
    for (const c of this.corners) {
      this.p.copy(c).applyMatrix4(cam.matrixWorldInverse);
      if (this.p.z > -cam.near) {
        return 1;
      }
      const p = this.p.applyMatrix4(cam.projectionMatrix);
      lo = Math.min(lo, p.y);
      hi = Math.max(hi, p.y);
      left = Math.min(left, p.x);
      right = Math.max(right, p.x);
    }
    // (a case mostly out of the view, as in the wall's close view, takes what is in it: its words would pile up over the panels)
    const seen = right > left ? Math.max(0, Math.min(right, 1) - Math.max(left, -1)) / (right - left) : 1;
    return Math.max(0, ((hi - lo) / 2) * seen);
  }

  /** The words now: all of them while the machine is big on the screen, the main ones while it is small. */
  private words(): net.PowerDraw['tags'] {
    return this.drawn ? this.drawn.tags.filter((t) => this.detail || t.minor !== true) : [];
  }

  /** Make the shape anew when the machine, its cables or its parts changed. */
  private follow(snap: Snapshot, machine: Machine3D): void {
    const key = `${LAYOUT_TIER}|${LAYOUT_CASE}|${snap.devices.map((d) => `${d.spec}@${d.slot}`).join(',')}|${snap.cables.map((c) => c.id).join(',')}`;
    if (this.shape && machine === this.machine && machine.cablesRev === this.rev && key === this.key) {
      return;
    }
    if (machine !== this.machine && this.glowing) {
      this.machine?.powerGlow(null);
      this.glowing = false;
    }
    this.machine = machine;
    this.rev = machine.cablesRev;
    this.key = key;
    this.rebuild(snap, machine);
  }

  /** Put a new snapshot or a change of the held cables on the lines, the parts and the words. */
  private apply(snap: Snapshot, machine: Machine3D): void {
    const shape = must(this.shape, 'power shape'),
      flows = must(this.flows, 'power flows'),
      held = machine.heldCables(),
      heldKey = [...held].toSorted((a, b) => a.localeCompare(b)).join(',');
    if (snap === this.seen && heldKey === this.held) {
      return;
    }
    if (snap !== this.seen) {
      this.seen = snap;
      const draw = net.powerDraw(shape, snap, { l: powerLedger(snap), box: (id) => machine.partBox(id) });
      this.drawn = draw;
      this.tags.set(this.words(), this.clock);
      machine.powerGlow(draw.parts, draw.warn, draw.roles);
      this.glowing = true;
    }
    this.held = heldKey;
    flows.set(must(this.drawn, 'power draw'), held);
  }

  /** The words of detail come and go with the machine's size on the screen. */
  private sizeWords(cam: THREE.PerspectiveCamera): void {
    if (this.corners.length === 0) {
      return;
    }
    const detail = this.share(cam) > (this.detail ? SMALL : BIG);
    if (detail !== this.detail) {
      this.detail = detail;
      this.tags.set(this.words(), this.clock);
    }
  }

  /** Show the lens and pin its words over the view. */
  private reveal(cam: THREE.PerspectiveCamera): void {
    this.group.visible = true;
    this.tags.show(true);
    const r = this.dom?.getBoundingClientRect();
    if (r) {
      this.tags.frame(cam, {
        left: r.left,
        top: r.top,
        width: r.width,
        height: r.height,
        minTop: viewInset.peek().top,
      });
    }
  }

  /** Per frame, after the camera. `dt`: game seconds (0 holds the pulses); `pxH`: the view's height in pixels. */
  frame(
    cam: THREE.PerspectiveCamera,
    pxH: number,
    now: { snap: Snapshot | null; machine: Machine3D | null; dt: number },
  ): void {
    const { snap, machine, dt } = now;
    if (!snap || !machine) {
      this.hide();
      return;
    }
    const t0 = performance.now();
    this.clock = t0 / 1000;
    this.follow(snap, machine);
    this.apply(snap, machine);
    this.flows?.frame(cam, pxH, { dt, clock: this.clock });
    this.sizeWords(cam);
    this.reveal(cam);
    this.cost += (performance.now() - t0 - this.cost) * 0.05;
  }

  dispose(): void {
    this.hide();
    this.flows?.dispose();
    this.flows = null;
    this.group.removeFromParent();
    for (const material of [this.veil.material].flat()) {
      material.dispose();
    }
    this.veil.geometry.dispose();
    this.tags.dispose();
  }
}
