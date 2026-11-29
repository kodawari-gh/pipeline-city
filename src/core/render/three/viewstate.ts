// The showcase viewer's part and the view of it: `viewer.ts` draws it, `viewgestures.ts` moves it.
import { Box3, Vector3 } from 'three';
import type * as threeTypes from 'three';
import { clamp } from '../live/consts';
import { stepView } from './camera';
import type * as cameraTypes from './camera';
import { START, frameView, holdHeight } from './viewframe';
import { disposeTree, readyPart } from './viewstudio';
import type * as studioTypes from './viewstudio';

/** The strips of the stage that panels float over (CSS pixels): the part is framed and centred in what is left. */
export interface StageInsets {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

const AUTO_SPEED = 0.35;

export class ViewState {
  obj: threeTypes.Object3D | null = null;
  // a part that wears baked art (`ArtSet`) carries its per-frame work and its disposal in a node's userData
  hooks: studioTypes.PartHooks[] = [];
  size = new Vector3(1, 1, 1);
  centre = new Vector3();
  yaw = START.yaw;
  pitch = START.pitch;
  zoom = 1;
  auto = true;
  idle = 0;
  /** The view's target moved off the part's centre (a drag, a zoom toward a point), kept inside the part's box. */
  readonly pan = new Vector3();
  private readonly at = new Vector3();
  private readonly from = new Vector3();
  ins: StageInsets = { left: 0, right: 0, top: 0, bottom: 0 };
  // the stage's size and what the panels leave free of it (CSS pixels): the part is framed in it; (midX, midY): where the target shows
  stage = { w: 1, h: 1, fw: 1, fh: 1, midX: 0.5, midY: 0.5 };
  /** The height the view shows at zoom 1 (`refit`). */
  base = 1;
  view: cameraTypes.OrbitView = frameView(this, { zoom: 1, ...START });

  /** Put another part on the stage (null: none). The old one is disposed. */
  swap(scene: threeTypes.Scene, o: threeTypes.Object3D | null): void {
    if (this.obj) {
      scene.remove(this.obj);
      this.release();
    }
    this.obj = o;
    this.pan.set(0, 0, 0);
    if (o) {
      this.hooks = readyPart(o);
      scene.add(o);
      const b = new Box3().setFromObject(o);
      b.getSize(this.size);
      b.getCenter(this.centre);
    } else {
      this.size = new Vector3(1, 1, 1);
      this.centre = new Vector3();
    }
  }

  /** Dispose the part, if one is on the stage. */
  release(): void {
    for (const h of this.hooks) {
      h.dispose?.();
    }
    if (this.obj) {
      disposeTree(this.obj);
    }
    this.obj = null;
    this.hooks = [];
  }

  /** Frame the part in what the panels leave free of the host: the projection slides over by half of what they cover on each side. */
  layout(camera: threeTypes.PerspectiveCamera, host: { clientWidth: number; clientHeight: number }): void {
    const w = Math.max(1, host.clientWidth),
      h = Math.max(1, host.clientHeight),
      l = clamp(this.ins.left, 0, w * 0.6),
      r = clamp(this.ins.right, 0, w * 0.6),
      t = clamp(this.ins.top, 0, h * 0.6),
      b = clamp(this.ins.bottom, 0, h * 0.6),
      fw = w - l - r,
      fh = h - t - b;
    this.stage = { w, h, fw, fh, midX: l + fw / 2, midY: t + fh / 2 };
    if (l || r || t || b) {
      camera.setViewOffset(w, h, (r - l) / 2, (b - t) / 2, w, h);
    } else {
      camera.clearViewOffset();
    }
    this.refit();
  }

  /** The part fits the free stage at every turn of the table (set again with a new part or a new layout). */
  refit(): void {
    this.base = holdHeight(this, this.stage);
  }

  /** The view the camera eases to. */
  goal(): cameraTypes.OrbitView {
    return frameView({ size: this.size, centre: this.at.copy(this.centre).add(this.pan) }, this);
  }

  /** One tick: the table turns by itself after 2 s without a touch, and the view eases to the goal. */
  tick(dt: number): void {
    this.idle += dt;
    if (this.auto && this.idle > 2) {
      this.yaw += AUTO_SPEED * dt;
    }
    this.view = stepView(this.view, this.goal(), dt * 3);
  }

  /** Back to the first view. */
  reset(): void {
    this.yaw = START.yaw;
    this.pitch = START.pitch;
    this.zoom = 1;
    this.idle = 0;
    this.pan.set(0, 0, 0);
  }

  /** Keep the pan inside the part's box. */
  holdPan(): void {
    this.pan.clamp(this.at.copy(this.size).multiplyScalar(-0.5), this.from.copy(this.size).multiplyScalar(0.5));
  }
}
