// The Low tier's cheaper material model: a Lambert program (no specular, no PBR maps) for the room's standard materials.
import { Material, MeshStandardMaterial } from 'three';
import type * as threeTypes from 'three';
import { must } from '../must';
import { lambertOf, progOf } from './lambert';
import type * as lambertTypes from './lambert';
import { isMesh } from './nodes';

type Std = lambertTypes.Std;
const STRIPPED = ['normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'bumpMap'] as const;
type Stripped = (typeof STRIPPED)[number];

const isStandard = (m: Material): m is Std => m instanceof MeshStandardMaterial;
const isPatched = (m: Material): boolean => m.onBeforeCompile !== Material.prototype.onBeforeCompile;

/** Is `o` `root` or under it? */
const under = (o: threeTypes.Object3D, root: threeTypes.Object3D): boolean => {
  for (let p: threeTypes.Object3D | null = o; p; p = p.parent) {
    if (p === root) {
      return true;
    }
  }
  return false;
};

/** What one `cheapMaterials` holds: the swaps it made, the maps it took off, its Lamberts and the program state it saw on their sources. */
interface Held {
  swaps: { mesh: threeTypes.Mesh; index: number | null; from: Material }[];
  stripped: Map<Std, Partial<Record<Stripped, unknown>>>;
  made: Map<Std, threeTypes.MeshLambertMaterial>;
  prog: Map<Std, lambertTypes.Prog>;
}

/** Take the maps a cheap material does without off `m`, and note them. */
function strip(held: Held, m: Std): void {
  if (held.stripped.has(m)) {
    return;
  }
  const was: Partial<Record<Stripped, unknown>> = {};
  let any = false;
  for (const k of STRIPPED) {
    if (m[k]) {
      was[k] = m[k];
      Object.assign(m, { [k]: null });
      any = true;
    }
  }
  if (any) {
    held.stripped.set(m, was);
    m.needsUpdate = true;
  }
}

/** What to draw in `m`'s place: `m` itself (not standard, or patched or lightmapped and now stripped), else its Lambert, one per source. */
function cheapOf(held: Held, m: Material): Material {
  if (!isStandard(m)) {
    return m;
  }
  if (isPatched(m) || m.lightMap) {
    strip(held, m);
    return m;
  }
  let l = held.made.get(m);
  if (!l) {
    held.made.set(m, (l = lambertOf(m)));
    held.prog.set(m, progOf(m));
  }
  return l;
}

/** Swap what `root` holds that is still standard. A cheap mesh is a Lambert now, so it comes back as it is and is not swapped twice. */
function swapAll(held: Held, root: threeTypes.Object3D): void {
  root.traverse((mesh) => {
    if (!isMesh(mesh) || mesh.userData['standIn'] === true) {
      return;
    }
    if (Array.isArray(mesh.material)) {
      const list = mesh.material;
      for (const [i, m] of list.entries()) {
        const c = cheapOf(held, m);
        if (c !== m) {
          held.swaps.push({ mesh, index: i, from: m });
          list[i] = c;
        }
      }
    } else {
      const c = cheapOf(held, mesh.material);
      if (c !== mesh.material) {
        held.swaps.push({ mesh, index: null, from: mesh.material });
        mesh.material = c;
      }
    }
  });
}

/** Forget the swaps of the meshes that left `root`, and drop the Lamberts that no swap holds now. */
function forgetGone(held: Held, root: threeTypes.Object3D): void {
  const { swaps, made, prog } = held;
  for (let i = swaps.length - 1; i >= 0; i--) {
    if (!under(must(swaps[i], 'swap').mesh, root)) {
      swaps.splice(i, 1);
    }
  }
  const used = new Set(swaps.map((s) => s.from));
  for (const [s, l] of made) {
    if (!used.has(s)) {
      l.dispose();
      made.delete(s);
      prog.delete(s);
    }
  }
}

/** Copy the program-level state of each source onto its Lambert, and ask for a new program when one of the values changed. */
function followSources({ made, prog }: Held): void {
  for (const [s, l] of made) {
    const p = must(prog.get(s), 'program state'),
      now = progOf(s);
    // (these change the program or the sorting: a new compile)
    const dirty =
      p.transparent !== now.transparent ||
      p.side !== now.side ||
      p.alpha !== now.alpha ||
      p.map !== now.map ||
      p.emap !== now.emap;
    prog.set(s, now);
    l.side = s.side;
    l.alphaTest = s.alphaTest;
    if (dirty) {
      l.needsUpdate = true;
    }
  }
}

/** Give the originals and their maps back; the Lamberts go. */
function restore({ swaps, stripped, made, prog }: Held): void {
  for (const { mesh, index, from } of swaps) {
    if (index === null) {
      mesh.material = from;
    } else if (Array.isArray(mesh.material)) {
      mesh.material[index] = from;
    }
  }
  for (const [m, was] of stripped) {
    Object.assign(m, was);
    m.needsUpdate = true;
  }
  for (const l of made.values()) {
    l.dispose();
  }
  swaps.length = 0;
  stripped.clear();
  made.clear();
  prog.clear();
}

/**
 * Swap `root`'s standard materials for cheaper ones, and return the function that undoes it (originals and maps back).
 * - A plain standard material (no `onBeforeCompile`, no light map) becomes a Lambert, one per source material.
 * - A patched one keeps its program, and loses its normal, roughness, metalness, ao and bump maps.
 * - Basic, shader and other materials stay. A mesh with `userData.standIn` is skipped.
 * Call `sync` after a rebuild of the root adds or removes meshes: what is already cheap is not touched twice.
 */
export function cheapMaterials(root: threeTypes.Object3D): { sync: () => void; undo: () => void } {
  const held: Held = { swaps: [], stripped: new Map(), made: new Map(), prog: new Map() };
  swapAll(held, root);
  return {
    /**
     * Pick up what a rebuild added under `root` and forget what it removed (their Lamberts go, unless another mesh still uses the source).
     * Then copy the program-level state (transparent, side, alphaTest, map presence) onto the Lambert copies, and ask for a new program when
     * one of them changed. Call it when the tier changes or a rebuild changes the root, not per frame: the live values need no sync (see `lambertOf`).
     */
    sync() {
      forgetGone(held, root);
      swapAll(held, root);
      followSources(held);
    },
    undo() {
      restore(held);
    },
  };
}

export type Cheap = ReturnType<typeof cheapMaterials>;

/**
 * What the probe does this frame: whether it takes a capture, and the bounces left. Low takes its first capture (an env to light with) and no
 * bounce after it: once `probed`, its bounces are 0 whatever the frame is, and it captures again only when the light changed (the hour, a lamp,
 * the lamp cap: a capture kept from before lit the machine by a room that is no more, a half brighter than High's on the case's back wall).
 * Else a capture is wanted while bounces are left, or the light changed.
 */
export function probePlan(o: {
  low: boolean;
  probed: boolean;
  busy: boolean;
  bounces: number;
  keyChanged: boolean;
  waited: boolean;
}): { request: boolean; bounces: number } {
  if (o.low && o.probed) {
    return { request: !o.busy && o.keyChanged && o.waited, bounces: 0 };
  }
  if (o.busy) {
    return { request: false, bounces: o.bounces };
  }
  const request = o.bounces > 0 || (o.keyChanged && o.waited);
  return { request, bounces: request ? Math.max(0, o.bounces - 1) : o.bounces };
}
