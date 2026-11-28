// Level of detail for the 2D art in the 3D world (docs/render/three.md). The 2D renderer's drawings (the board, the CPU
// die, a card's floorplan) are not redrawn: a flat surface wears them as a texture, baked at a few densities. Level 0 is one small texture;
// each higher level splits the surface into tiles of at most `TILE_PX` and bakes only the tiles in view, when the camera comes close enough to
// need them. A shared queue bakes a few per frame, the most wanted first. `fadeTree` fades a lid or a shroud away to show what is under it.
// The baking itself is the caller's (`Bake`): this file knows only three. The tiles (`arttiles.ts`), the queue (`bakequeue.ts`), the fade
// (`artfade.ts`) and the finish (`artfinish.ts`) sit beside it.
import { Box3, Frustum, Group, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry, Vector3 } from 'three';
import type * as threeTypes from 'three';
import { must } from '../must';
import { fadeTree, shown } from './artfade';
import { FINISH, artMaterial, rawSrgb } from './artfinish';
import type * as finishTypes from './artfinish';
import { levelFor, screenPx, tilesOf } from './arttiles';
import type * as tileTypes from './arttiles';
import type { BakeQueue } from './bakequeue';
import { anisotropy } from './geometry';
import { sceneChanged } from './ondemand';

export { fadeTree, ownMaterials, shown } from './artfade';
export { DECODE_SRGB, FINISH, rawSrgb } from './artfinish';
export type { Finish } from './artfinish';
export { TEXTURE_LEVELS, TILE_PX, levelFor, screenPx, tilesOf } from './arttiles';
export type { Bake, Rect } from './arttiles';
export { BakeQueue } from './bakequeue';

/** How long a surface keeps a level it no longer needs, so a wheel wobble never re-bakes (ms). */
const KEEP_MS = 2500;
/** How long the camera must stay at a level before its tiles bake (ms): a flight or a wheel spin passes the levels between without baking them. */
const SETTLE_MS = 150;

export interface SurfaceOpts {
  /** Draws the art of a tile. */
  bake: tileTypes.Bake;
  /** The queue the tiles bake in. */
  queue: BakeQueue;
  /** Texture pixels per layout unit of each level, rising. */
  levels: readonly number[];
  finish?: finishTypes.Finish;
}

/** What a frame shows an `ArtSurface`: the camera and its frustum, the view's height in device pixels (`H`), the pixel ratio and the time (ms). */
interface ArtView {
  cam: threeTypes.PerspectiveCamera;
  frustum: Frustum;
  H: number;
  dpr: number;
  now: number;
}

/** When a tile was last in view (ms). */
interface Tile {
  rect: tileTypes.Rect;
  mesh: Mesh | null;
  queued: boolean;
  box: Box3;
  seen: number;
}

let nextId = 0;

/** The surface's and a tile's box where its parents put them (`update`). */
const AT_BOX = new Box3(),
  AT_TILE = new Box3();

function disposeMesh(m: Mesh) {
  m.geometry.dispose();
  for (const mm of [m.material].flat()) {
    if (mm instanceof MeshStandardMaterial) {
      mm.map?.dispose();
    }
    mm.dispose();
  }
}

/**
 * A flat rect at depth `z` that wears the art baked by `bake`. It asks for level 0 once it is drawn, and for the tiles of a higher level when the
 * camera has needed it for `SETTLE_MS`; the lower levels stay underneath as the fallback while the tiles bake. Levels above the one needed stay
 * for `KEEP_MS` and bake no new tiles.
 */
export class ArtSurface {
  readonly root = new Group();
  private readonly key = `art${nextId++}:`;
  private readonly tiles: Tile[][];
  /** The level the camera needs, since when, and the highest level kept (it is `need` again `KEEP_MS` after the camera went out). */
  private need = 0;
  private needSince = 0;
  private keep = 0;
  private lowSince = 0;
  private opacity = 1;
  private readonly box: Box3;

  constructor(
    readonly rect: tileTypes.Rect,
    readonly z: number,
    private readonly o: SurfaceOpts,
  ) {
    this.box = new Box3(new Vector3(rect.x, -(rect.y + rect.h), z), new Vector3(rect.x + rect.w, -rect.y, z));
    this.tiles = o.levels.map((px) =>
      tilesOf(rect, px).map((r) => ({
        rect: r,
        mesh: null,
        queued: false,
        box: new Box3(new Vector3(r.x, -(r.y + r.h), z), new Vector3(r.x + r.w, -r.y, z)),
        seen: 0,
      })),
    );
  }

  private tilesAt(level: number): Tile[] {
    return must(this.tiles[level], 'art level');
  }

  private request(level: number, k: number, pri: number) {
    const t = must(this.tilesAt(level)[k], 'art tile');
    if (t.mesh || t.queued) {
      return;
    }
    t.queued = true;
    this.o.queue.add(`${this.key}${level}:${k}`, pri, () => {
      const cv = this.o.bake(t.rect, must(this.o.levels[level], 'art density'));
      if (!cv) {
        return false;
      }
      t.queued = false;
      t.mesh = this.mesh(t.rect, cv, level);
      this.root.add(t.mesh);
      return true;
    });
  }

  private mesh(r: tileTypes.Rect, cv: HTMLCanvasElement, level: number): Mesh {
    const tex = rawSrgb(cv);
    tex.anisotropy = anisotropy();
    const mesh = new Mesh(new PlaneGeometry(r.w, r.h), artMaterial(tex, this.o.finish ?? FINISH.board, level));
    mesh.position.set(r.x + r.w / 2, -(r.y + r.h / 2), this.z + 0.5);
    mesh.receiveShadow = true;
    if (this.opacity < 1) {
      fadeTree(mesh, this.opacity);
    }
    return mesh;
  }

  /**
   * Per frame: the level the camera needs here (from the nearest point of the rect), and the tiles of it that are in view. The rect is where the
   * surface's parents put it (a part moved or turned in 3D carries its 2D art along).
   */
  update(view: ArtView): void {
    if (!shown(this.root)) {
      return;
    }
    const { cam, frustum, now } = view;
    this.root.updateWorldMatrix(true, false);
    const m = this.root.matrixWorld,
      box = AT_BOX.copy(this.box).applyMatrix4(m),
      tile = (t: Tile) => AT_TILE.copy(t.box).applyMatrix4(m);
    if (!frustum.intersectsBox(box)) {
      return;
    }
    const d = box.distanceToPoint(cam.position),
      need = levelFor(this.o.levels, screenPx(d, cam.fov, view.H) * view.dpr);
    this.track(need, now);
    const { keep } = this,
      settled = now - this.needSince >= SETTLE_MS,
      seen = (t: Tile) => frustum.intersectsBox(tile(t));
    this.request(0, 0, -1e9 + d);
    // only the needed level bakes: the jobs of a level the camera passed are dropped
    for (let l = 1; l < this.tiles.length; l++) {
      if (l !== need || !settled) {
        this.unqueue(l);
      }
    }
    // under a kept level, a tile bakes only where the kept tiles in view do not cover it (out of a wheel wobble, nothing does)
    const covered = (t: Tile) =>
      keep > need && this.tilesAt(keep).every((u) => u.mesh !== null || !u.box.intersectsBox(t.box) || !seen(u));
    if (need > 0 && settled) {
      for (const [k, t] of this.tilesAt(need).entries()) {
        if (!seen(t)) {
          continue;
        }
        const pri = need * 1e6 + AT_TILE.distanceToPoint(cam.position);
        if (!covered(t)) {
          this.request(need, k, pri);
        }
      }
    }
    for (let l = keep + 1; l < this.tiles.length; l++) {
      this.free(l);
    }
    this.sweep(keep, now, seen);
  }

  /** The level needed now and since when, and the level kept: it rises at once and falls only once the need has stayed lower a while. */
  private track(need: number, now: number): void {
    if (need !== this.need) {
      this.need = need;
      this.needSince = now;
    }
    if (need >= this.keep) {
      this.keep = need;
      this.lowSince = 0;
    } else if (!this.lowSince) {
      this.lowSince = now;
    } else if (now - this.lowSince > KEEP_MS) {
      this.keep = need;
      this.lowSince = 0;
    }
  }

  /** A pan at a fine level leaves tiles behind: each goes once it has been out of view for a while (level 0 stays: it is the fallback). */
  private sweep(keep: number, now: number, seen: (t: Tile) => boolean): void {
    for (let l = 1; l <= keep; l++) {
      for (const t of this.tilesAt(l)) {
        if (seen(t)) {
          t.seen = now;
        } else if (t.mesh && now - t.seen > KEEP_MS) {
          this.dropTile(t);
        }
      }
    }
  }

  private dropTile(t: Tile) {
    if (!t.mesh) {
      return;
    }
    this.root.remove(t.mesh);
    disposeMesh(t.mesh);
    t.mesh = null;
    sceneChanged();
  }

  /** Take back the level's bake jobs that have not run (its baked tiles stay). */
  private unqueue(level: number) {
    const ts = this.tilesAt(level);
    if (!ts.some((t) => t.queued)) {
      return;
    }
    this.o.queue.drop(`${this.key}${level}:`);
    for (const t of ts) {
      t.queued = false;
    }
  }

  private free(level: number) {
    this.unqueue(level);
    for (const t of this.tilesAt(level)) {
      this.dropTile(t);
    }
  }

  setOpacity(a: number): void {
    this.opacity = a;
    fadeTree(this.root, a);
  }

  dispose(): void {
    this.o.queue.drop(this.key);
    for (let l = 0; l < this.tiles.length; l++) {
      this.free(l);
    }
  }
}

/** The camera's frustum, for `ArtSurface.update`. */
export function frustumOf(cam: threeTypes.PerspectiveCamera, out = new Frustum()): Frustum {
  cam.updateMatrixWorld();
  return out.setFromProjectionMatrix(new Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
}
