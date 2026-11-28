// Holding a cable's plug in 3D (docs/render/three.md): the plug rides over what is under the pointer on a spring and its strands
// swing from their grommet as live ropes (rope.ts `Rope`) of the length they have seated. Near its socket it squares up; inside the snap zone it
// lines up in front of the mouth, and let go there it slides in and clicks. A seated plug pulls out against its latch and pops free; one let go
// away from its socket falls on its cable and stays where it lands. Machine3D builds the cable from its rig (cablerig3d.ts); the hand holds it
// while the player does, then hands it back.
// The motion is in plugmotion.ts and plughover.ts; the hand's grab, frame, hold and reel in pluggrab.ts, plugframe.ts, plughold.ts and plugreel.ts.
import { Group, Plane, Raycaster } from 'three';
import type * as threeTypes from 'three';
import { handFrame } from './plugframe';
import { takeHold } from './pluggrab';
import { V, enter, fall, finish, isPlugged, preSeat, startInsert } from './plughandcore';
import type * as handTypes from './plughandtypes';
import { beginReel, endReel } from './plugreel';

export type { HandHost, HandSnap } from './plughandtypes';
export { hover, keepClear } from './plughover';
export {
  FAR_PX,
  insertOffset,
  insertTime,
  POP_PX,
  pullOffset,
  reelShare,
  reelTime,
  SNAP_PX,
  snapWeight,
  springStep,
} from './plugmotion';

export class PlugHand {
  readonly root = new Group();
  private readonly state: handTypes.HandState;

  constructor(
    private readonly host: handTypes.HandHost,
    canvas: HTMLCanvasElement,
  ) {
    this.state = {
      root: this.root,
      host,
      canvas,
      ray: new Raycaster(),
      plane: new Plane(),
      live: null,
      auto: null,
      reel: null,
      px: 0,
      py: 0,
      sx: 0,
      sy: 0,
      over: null,
      snapped: false,
      hidden: null,
    };
  }

  /** Pull a seated plug out by itself, lift it clear and let it fall on its cable. Resolves true when it lies loose, false when it cannot (no rig, not seated) or is cancelled. */
  pullOut(kind: string, speed = 1): Promise<boolean> {
    if (!isPlugged(this.host, kind)) {
      return Promise.resolve(false);
    }
    return this.script(kind, 'out', speed);
  }

  /** Carry a loose plug to its socket and push it in. Resolves true when it is seated, false when it cannot (no rig, nothing takes it) or is cancelled. */
  plugIn(kind: string, speed = 1): Promise<boolean> {
    if (this.host.machine()?.rig(kind)?.canSeat !== true) {
      return Promise.resolve(false);
    }
    return this.script(kind, 'in', speed);
  }

  private script(kind: string, dir: 'out' | 'in', speed: number): Promise<boolean> {
    this.cancel();
    return new Promise((resolve) => {
      if (!this.grab(kind, 0, 0)) {
        resolve(false);
        return;
      }
      this.state.auto = { dir, t: 0, speed, done: resolve };
    });
  }

  /**
   * Run a cable out of its hole (a part just went in, and its cable with it): the plug comes out small, travels along the path its cable will have, and
   * (`plug`) is pushed home at its socket, or (not `plug`) comes to rest where it lies. Resolves true when it is plugged (when it lies), false when it
   * cannot (no rig, nothing takes the plug, the game refuses) or is cancelled: the built cable stands as it is then.
   */
  feed(kind: string, plug: boolean, speed = 1): Promise<boolean> {
    const rig = this.host.machine()?.rig(kind);
    if (!rig || (plug && !rig.canSeat)) {
      return Promise.resolve(false);
    }
    return this.startReel(kind, plug ? 'in' : 'loose', speed);
  }

  /** Take a loose cable back into its hole along the way it lies (its part is leaving): it is gone, the built cable stays hidden. Resolves true when done, false when it cannot (no rig, still plugged). */
  stow(kind: string, speed = 1): Promise<boolean> {
    if (!this.host.machine()?.rig(kind) || isPlugged(this.host, kind)) {
      return Promise.resolve(false);
    }
    return this.startReel(kind, 'out', speed);
  }

  private startReel(kind: string, mode: handTypes.Reel['mode'], speed: number): Promise<boolean> {
    this.cancel();
    return new Promise((resolve) => {
      if (!beginReel(this.state, { kind, mode, speed, done: resolve })) {
        resolve(false);
      }
    });
  }

  /** Stop a scripted step at once (the stage closed): the cable goes back to the built one. */
  cancel(): void {
    const a = this.state.auto;
    this.state.auto = null;
    finish(this.state);
    endReel(this.state, false);
    a?.done(false);
  }

  /** The cable held now (also while it slides in, falls or hands back, or is run out or taken back), or null. */
  get kind(): string | null {
    return this.state.live?.rig.id ?? this.state.reel?.rig.id ?? null;
  }

  /** Take hold of a cable's plug (false: it has no rig, as the LAN lead). A seated plug is pulled; a loose one is held at once. */
  grab(kind: string, cx: number, cy: number): boolean {
    return takeHold(this.state, kind, { cx, cy });
  }

  move(cx: number, cy: number, over: string | null): void {
    this.state.px = cx;
    this.state.py = cy;
    this.state.over = over;
  }

  /** Let go: a plug pulled but not out slides back in; one in the snap zone slides in; any other falls on its cable. */
  release(cx: number, cy: number, cancelled: boolean): void {
    const h = this.state,
      l = h.live;
    if (!l) {
      return;
    }
    h.px = cx;
    h.py = cy;
    if (l.phase === 'pull') {
      enter(l, 'reseat');
      l.from = V(l.pose.at).sub(V(l.seat.at)).dot(V(l.seat.axis)) / l.rig.engage;
      return;
    }
    if (l.phase !== 'held') {
      return;
    }
    if (!cancelled && h.snapped) {
      startInsert(l, preSeat(l));
      return;
    }
    if (!cancelled && !l.rig.canSeat) {
      this.host.toast('No card takes this lead: install a graphics card first.', cx, cy);
    }
    fall(l);
  }

  /** The text by the pointer, and whether a drop now plugs in. */
  label(): { text: string; ok: boolean } | null {
    const l = this.state.live;
    if (!l) {
      return null;
    }
    if (l.phase === 'pull') {
      return { text: `Pull it out of ${l.rig.name}`, ok: false };
    }
    if (!l.rig.canSeat) {
      return { text: 'No card takes this lead', ok: false };
    }
    return this.state.snapped
      ? { text: `Let go to plug into ${l.rig.name}`, ok: true }
      : { text: `Plug into ${l.rig.name}`, ok: false };
  }

  /** The ids to outline: what takes the held plug. */
  targets(): string[] {
    const l = this.state.live,
      target = l?.phase === 'held' && l.rig.canSeat ? l.rig.target : null;
    return target === null || target === '' ? [] : [target];
  }

  frame(dt: number, cam: threeTypes.PerspectiveCamera): void {
    handFrame(this.state, { dt, cam });
  }
}
