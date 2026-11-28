// The 2D art a set of 3D parts wears: the bakers, the faces that wear them and the queue that bakes their tiles. The live machine keeps one
// (machine3d.ts, its queue run by the board's view); a part shown on its own (the gallery's turntable, core/render/three/viewer.ts) keeps its
// own, which the viewer runs with `frame` before each render and drops with `dispose` (`attach` hands both to it on the part's root).
import { Frustum, Group, Vector3 } from 'three';
import type * as threeTypes from 'three';
import type { Container } from 'pixi.js';
import { ArtSurface, BakeQueue, FINISH, frustumOf, screenPx } from '@/core/render/three/artlod';
import type * as artlodTypes from '@/core/render/three/artlod';
import { rectBox, softBox } from '@/core/render/three/geometry';
import type * as geometryTypes from '@/core/render/three/geometry';
import { ArtBaker, startBaker } from './bake';
import type { Raise, RaisedBox } from './parts3d';

/** The texture densities (pixels per unit) of the board's own face and of a part raised off it, rising. */
export const LV_BOARD = [0.2, 0.8, 2.4, 7];
const LV_RAISED = [0.6, 2.4, 7];
/**
 * The same for a part's face and for the dies (their names are 9 to 14 units high). The finest is for the closest view (`LIMITS.heightMin`:
 * about 10 screen pixels per unit), where the silkscreen and the die names stay sharp.
 */
export const LV_PART = [0.4, 1.4, 3, 8],
  LV_DIE = [0.5, 1.6, 4.5, 10];

const AT = new Vector3();

export class ArtSet {
  private readonly bakers: ArtBaker[] = [];
  private readonly surfaces: ArtSurface[] = [];
  private readonly reveals: { at: threeTypes.Object3D; apply: (zoom: number) => void }[] = [];
  private readonly frustum = new Frustum();

  /** `q`: the queue that bakes the tiles (the live machine's, run by its view); none: its own, run by `frame`. */
  constructor(private readonly q = new BakeQueue()) {
    startBaker();
  }

  /** One piece of 2D art, built now (with the layout as it is now). */
  baker(build: () => Container): ArtBaker {
    const b = new ArtBaker(build);
    this.bakers.push(b);
    return b;
  }

  /** A flat face at depth `z` over `r` that wears the art of `bake`. */
  // oxlint-disable-next-line eslint/max-params -- a positional signature that part builders outside this file set call
  surface(
    parent: threeTypes.Object3D,
    bake: artlodTypes.Bake,
    r: geometryTypes.RectLike,
    z: number,
    levels: readonly number[],
    finish: artlodTypes.Finish = FINISH.board,
  ): ArtSurface {
    const s = new ArtSurface(r, z, { bake, queue: this.q, levels, finish });
    this.surfaces.push(s);
    parent.add(s.root);
    return s;
  }

  /** Take a face and its art away (a part built again alone): its tiles and its textures go. */
  drop(s: ArtSurface, b?: ArtBaker): void {
    const i = this.surfaces.indexOf(s);
    if (i !== -1) {
      this.surfaces.splice(i, 1);
    }
    s.root.removeFromParent();
    s.dispose();
    const j = b ? this.bakers.indexOf(b) : -1;
    if (b && j >= 0) {
      this.bakers.splice(j, 1);
      b.dispose();
    }
  }

  /** A box whose top wears the art of its own rect: the flat drawing stood up into a part; `bevel` rounds its edges. */
  private raised(b: ArtBaker, { parent, r, z0, z1, side, bevel = 0 }: RaisedBox): Group {
    const g = new Group();
    g.add(bevel > 0 ? softBox(r, z0, z1, side, bevel) : rectBox(r, z0, z1, side));
    this.surface(g, b.bake, r, z1, LV_RAISED);
    parent.add(g);
    return g;
  }

  /** The `Raise` of a part's builder (parts3d.ts): its raised boxes wear `b` on top. */
  raise(b: ArtBaker): Raise {
    return (box) => this.raised(b, box);
  }

  /** On its own (`frame`): run `apply` every frame with the zoom seen at `at` (screen pixels per unit), as the machine's reveals do (a lid fades). */
  reveal(at: threeTypes.Object3D, apply: (zoom: number) => void): () => void {
    const r = { at, apply };
    this.reveals.push(r);
    return () => {
      const i = this.reveals.indexOf(r);
      if (i !== -1) {
        this.reveals.splice(i, 1);
      }
    };
  }

  /** Show the part as from up close from now on, whatever the zoom: its reveals done (a CPU's lid gone, its die's floorplan showing). */
  private opened = false;
  readonly open = (): void => {
    this.opened = true;
  };

  /** Each face asks for the tiles the camera needs (`H`: the view's height in device pixels). */
  // oxlint-disable-next-line eslint/max-params -- a positional signature that machine/lod.ts calls
  update(cam: threeTypes.PerspectiveCamera, frustum: Frustum, H: number, dpr: number, now: number): void {
    const view = { cam, frustum, H, dpr, now };
    for (const s of this.surfaces) {
      s.update(view);
    }
  }

  /** Hand the set to the viewer on the part's root. */
  attach(o: threeTypes.Object3D): void {
    o.userData['frame'] = this.frame;
    o.userData['dispose'] = this.dispose;
    o.userData['open'] = this.open;
  }

  /** Per frame under a host that runs the queue (the Build stage's wall, with the stage's own queue): the reveals, then the faces' tiles. */
  readonly look = (cam: threeTypes.PerspectiveCamera, H: number, dpr: number): void => {
    const now = performance.now();
    for (const r of this.reveals) {
      const at = r.at.getWorldPosition(AT);
      r.apply(this.opened ? Infinity : screenPx(cam.position.distanceTo(at), cam.fov, H));
    }
    frustumOf(cam, this.frustum);
    this.update(cam, this.frustum, H, dpr, now);
  };

  /** Per frame, on its own: the reveals, then the faces' tiles; the queue bakes a few. */
  readonly frame = (cam: threeTypes.PerspectiveCamera, H: number): void => {
    this.look(cam, H, 1);
    this.q.run(8);
  };

  readonly dispose = (): void => {
    for (const s of this.surfaces) {
      s.dispose();
    }
    for (const b of this.bakers) {
      b.dispose();
    }
  };
}
