// The distance LOD of a built model (the machine, PERF6): far away its small parts draw as a few merged stand-ins (`standIns`, standins.ts)
// in place of hundreds of meshes. A stand-in holds the same triangles with the same materials, so the picture, the shadows and the state
// looks stay as they are: only the draw count falls. The parts stay in the tree on a layer no camera draws (`UNDRAWN`), so a ray, `findById`
// and the outline find them as before. No WebGL here: the rule (which meshes, the size classes, the switch) is tested without a renderer.
// The size classes and the hold rule: lodrules.ts. docs/render/lod.md "The machine's stand-ins".
import { Matrix4 } from 'three';
import type * as threeTypes from 'three';
import { must } from '../must';
import { BIG, LOD_RADII, farClasses, sizeClass, standInDraws } from './lodrules';
import type * as lodTypes from './lodrules';
import { standInKey, standIns } from './merge';
import { isInstancedMesh, isMesh } from './nodes';
import { UNDRAWN } from './pick';

export { LOD_BAND, LOD_OVERVIEW, LOD_PX, LOD_RADII, farClasses, heldBy, sizeClass, standInDraws } from './lodrules';
export type { LodScope } from './lodrules';

const COPY = new Matrix4();

/** The world radius of a mesh: its geometry's sphere at its scale; for an instanced mesh, the radius of its largest copy. World matrices set. */
function worldRadius(m: threeTypes.Mesh): number {
  if (!m.geometry.boundingSphere) {
    m.geometry.computeBoundingSphere();
  }
  let copy = 1;
  if (isInstancedMesh(m)) {
    copy = 0;
    for (let i = 0; i < m.count; i++) {
      m.getMatrixAt(i, COPY);
      copy = Math.max(copy, COPY.getMaxScaleOnAxis());
    }
  }
  return must(m.geometry.boundingSphere, 'bounding sphere').radius * m.matrixWorld.getMaxScaleOnAxis() * copy;
}

/**
 * The meshes under `root` that go in stand-ins. In: a shown mesh of a size class that can join a set (`standInKey`). Out: what is hidden now,
 * under `skip`, a moving subtree (`userData.spin`, `live`: a rotor, a held cable), an anchor that is a mesh itself, and a stand-in. A
 * cable's still rig (`userData.rig`) is in: the hand hides it while it holds the cable (the anchor is built again), and the owner builds
 * the anchor again when it builds the rig again (`Machine3D.setCable`).
 */
export function lodSources(root: threeTypes.Object3D, o: lodTypes.LodScope = {}): lodTypes.Source[] {
  root.updateWorldMatrix(true, true);
  const anchors = new Set(o.anchors),
    skip = new Set(o.skip),
    out: lodTypes.Source[] = [];
  const walk = (x: threeTypes.Object3D, anchor: threeTypes.Object3D, off: boolean): void => {
    const u = x.userData;
    if (!x.visible || u['spin'] === true || u['live'] === true || u['standIn'] === true) {
      return;
    }
    const own = x !== root && anchors.has(x),
      a = own ? x : anchor,
      left = own ? false : off || skip.has(x);
    if (!left && !own && x !== root && isMesh(x)) {
      const cls = sizeClass(worldRadius(x));
      if (cls >= 0 && standInKey(x) !== null) {
        out.push({ mesh: x, anchor: a, cls });
      }
    }
    for (const c of x.children) {
      walk(c, a, left);
    }
  };
  walk(root, root, false);
  return out;
}

/** How many meshes under `root` a camera on layer 0 draws: shown, with a shown material, on that layer. */
export function drawnMeshes(root: threeTypes.Object3D): number {
  let n = 0;
  root.traverseVisible((o) => {
    if (isMesh(o) && (o.layers.mask & 1) !== 0 && [o.material].flat().some((x) => x.visible)) {
      n++;
    }
  });
  return n;
}

/** Adds to `guards` each source and all over it, up to its anchor. */
function addGuards(
  guards: Set<threeTypes.Object3D>,
  sources: readonly threeTypes.Object3D[],
  anchor: threeTypes.Object3D,
): void {
  for (const s of sources) {
    for (let p: threeTypes.Object3D | null = s; p && p !== anchor; p = p.parent) {
      guards.add(p);
    }
  }
}

/** One stand-in as built: its mesh under its anchor, the meshes it draws for, their class and the layers they draw on. */
interface Built {
  mesh: threeTypes.Mesh;
  sources: threeTypes.Mesh[];
  anchor: threeTypes.Object3D;
  cls: number;
  mask: number;
  held: boolean;
}

/**
 * The stand-ins of one model and their switch. `build` makes them (all, or one anchor's again); `update` takes the zoom and swaps each
 * class between its parts and its stand-ins. A swap changes only layers: a part goes to `UNDRAWN` and its stand-in to the part's layers, or
 * back. Both stay `visible`, so the shadow scan (`ShadowCache`) sees no change, and the maps hold (the depth is the same).
 */
export class PartLod {
  private built: Built[] = [];
  /** By anchor: what was shown over each source when its stand-in was made. One of them hidden since: the anchor is built again. */
  private readonly guards = new Map<threeTypes.Object3D, threeTypes.Object3D[]>();
  /** By anchor: the palette materials made for its stand-ins, kept over a rebuild (their programs stay linked). */
  private readonly pals = new Map<threeTypes.Object3D, Map<string, threeTypes.MeshStandardMaterial>>();
  private far: boolean[] = LOD_RADII.map(() => false);
  /** What stays in full detail (`hold`), and the zoom from which all does. */
  private holds: ReadonlySet<threeTypes.Object3D> = new Set();
  private ceil = Infinity;
  /** The overview's stand-ins are not made yet (or not for each anchor): the next `update` at the overview makes them. */
  private owed = false;
  /** Some mesh is a source of more than one stand-in (`settle` holds them together). */
  private shared = false;

  /** `scope`: the anchors and the left-out subtrees as they are now (asked on each build). */
  constructor(
    private readonly root: threeTypes.Object3D,
    private readonly scope: () => lodTypes.LodScope = () => ({}),
  ) {
    this.build();
  }

  /** The stand-in meshes (of all the classes; `far` says which draw). */
  get standIns(): readonly threeTypes.Mesh[] {
    return this.built.map((b) => b.mesh);
  }
  /** Which classes draw as stand-ins now. */
  get farNow(): readonly boolean[] {
    return this.far;
  }
  /** The meshes a stand-in draws for, or none. */
  sourcesOf(standIn: threeTypes.Object3D): readonly threeTypes.Mesh[] {
    return this.built.find((b) => b.mesh === standIn)?.sources ?? [];
  }
  /** Does this stand-in draw now (its parts do not)? */
  draws(standIn: threeTypes.Object3D): boolean {
    const b = this.built.find((x) => x.mesh === standIn);
    return b !== undefined && this.far[b.cls] === true && !b.held;
  }
  /** Is this stand-in held in full detail now (a mesh it draws for is held, or shares a stand-in with one)? */
  held(standIn: threeTypes.Object3D): boolean {
    return Boolean(this.built.find((x) => x.mesh === standIn)?.held);
  }

  /**
   * Hold these objects in full detail, each with all under it (`standInDraws`), and all of the model from the zoom `ceil` in (`farClasses`).
   * The same holds as before: no work. The ceiling takes effect at the next `update`.
   */
  hold(objects: readonly threeTypes.Object3D[], ceil = Infinity): void {
    this.ceil = ceil;
    if (objects.length === this.holds.size && objects.every((o) => this.holds.has(o))) {
      return;
    }
    this.holds = new Set(objects);
    this.settle();
  }

  /**
   * Sets each stand-in's hold and swaps those that changed (and the `fresh` ones). Stand-ins that share a mesh (the materials of one mesh
   * with a list of them, `standIns`) are held together, so a mesh draws whole or not at all.
   */
  private settle(fresh?: ReadonlySet<Built>): void {
    const held = new Set(this.built.filter((b) => !standInDraws(true, b.sources, this.holds)));
    if (this.shared) {
      for (let grew = held.size > 0; grew;) {
        grew = false;
        const meshes = new Set([...held].flatMap((b) => b.sources));
        for (const b of this.built) {
          if (!held.has(b) && b.sources.some((s) => meshes.has(s))) {
            held.add(b);
            grew = true;
          }
        }
      }
    }
    for (const b of this.built) {
      const h = held.has(b);
      if (h !== b.held || fresh?.has(b) === true) {
        b.held = h;
        this.swap(b);
      }
    }
  }

  /** Make the stand-ins again as the model stands: all, or those of one anchor (`only`: its content changed). The old ones are freed. */
  build(only?: threeTypes.Object3D): void {
    this.drop(only);
    const by = new Map<threeTypes.Object3D, threeTypes.Mesh[][]>(),
      fresh = new Set<Built>();
    for (const s of lodSources(this.root, this.scope())) {
      if (only && s.anchor !== only) {
        continue;
      }
      let sets = by.get(s.anchor);
      if (!sets) {
        by.set(s.anchor, (sets = LOD_RADII.map(() => [])));
      }
      must(sets[s.cls], 'size class').push(s.mesh);
    }
    for (const [anchor, sets] of by) {
      let pals = this.pals.get(anchor);
      if (!pals) {
        this.pals.set(anchor, (pals = new Map<string, threeTypes.MeshStandardMaterial>()));
      }
      const guards = new Set<threeTypes.Object3D>();
      for (const [cls, meshes] of sets.entries()) {
        // the overview's class holds most of the model's triangles: it is made when the overview is first reached, not at each build
        if (cls === BIG && this.far[BIG] !== true) {
          this.owed ||= meshes.length > 1;
          continue;
        }
        for (const { mesh, sources } of standIns(anchor, meshes, pals)) {
          const b: Built = { mesh, sources, anchor, cls, mask: mesh.layers.mask, held: false };
          addGuards(guards, sources, anchor);
          this.built.push(b);
          fresh.add(b);
        }
      }
      if (guards.size > 0) {
        this.guards.set(anchor, [...guards]);
      }
    }
    // (a stand-in names each of its sources once)
    const all = this.built.flatMap((b) => b.sources);
    this.shared = new Set(all).size < all.length;
    this.settle(fresh);
  }

  /** Take the stand-ins away (all, or one anchor's) and free their geometry: the parts draw again. Call it before an anchor's content is disposed. */
  drop(only?: threeTypes.Object3D): void {
    this.built = this.built.filter((b) => {
      if (only && b.anchor !== only) {
        return true;
      }
      this.swap(b, false);
      b.mesh.removeFromParent();
      b.mesh.userData['standIn'] = false;
      b.mesh.geometry.dispose();
      return false;
    });
    if (only) {
      this.guards.delete(only);
    } else {
      this.guards.clear();
    }
  }

  /**
   * The switch, after the camera moved: `zoom` is the screen pixels per world unit at the model. A class that crossed its limit swaps (with
   * the dead band, `farClasses`). While any class is far, an anchor with a part hidden since its build is built again without it (the part
   * draws itself when it shows again). No class crossed and nothing hidden: a few compares and one read per guard, no other work.
   */
  update(zoom: number): void {
    const far = farClasses(zoom, this.far, this.ceil),
      was = this.far;
    this.far = far;
    if (far[BIG] === true && this.owed) {
      this.owed = false;
      this.build();
    }
    if (far.some(Boolean)) {
      const stale = [...this.guards].filter(([, nodes]) => nodes.some((o) => !o.visible)).map(([anchor]) => anchor);
      for (const anchor of stale) {
        this.build(anchor);
      }
    }
    for (const b of this.built) {
      if (far[b.cls] !== was[b.cls]) {
        this.swap(b);
      }
    }
  }

  /** Put a stand-in and its parts on the layers of the side that draws (`far`: default as the class and the holds say). */
  private swap(b: Built, far = this.far[b.cls] === true && !b.held): void {
    b.mesh.layers.mask = far ? b.mask : 1 << UNDRAWN;
    for (const s of b.sources) {
      s.layers.mask = far ? 1 << UNDRAWN : b.mask;
    }
  }

  /** Free the stand-ins and the palette materials made for them. */
  dispose(): void {
    this.drop();
    for (const pals of this.pals.values()) {
      for (const m of pals.values()) {
        m.dispose();
      }
    }
    this.pals.clear();
  }
}
