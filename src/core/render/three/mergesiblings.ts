// The palette merge inside each parent of a built model (merge.ts): the machine's parts keep their ids, fades, motion and picks.
import { Object3D } from 'three';
import type * as threeTypes from 'three';
import { attrsKey, drawKey, loose } from './mergeable';
import type * as mergeableTypes from './mergeable';
import { ON_VERTEX, paletteOf } from './palettematerial';
import { freeGone, paletteMesh } from './palettemesh';
import { materialKey } from './sharing';

export interface SiblingOptions {
  /** Subtrees left as they are: built again after the build (the cables), or with meshes a writer moves one by one (the side panel's screws). */
  skip?: readonly Object3D[];
  /** Subtrees that fade alone (`fadeTree`: a lid, a cooler, a spreader): a palette material is shared only inside one of them. */
  apart?: readonly Object3D[];
  /** Hears of each palette material made from a source material (the room keeps the reflections' register, as `mergePalette`'s `twin`). */
  twin?: (src: threeTypes.Material, copy: threeTypes.Material) => void;
  /** Low: the palette meshes keep High's PBR patch (`paletteOf`), so the machine's metal reflects the room as it does at High. */
  pbr?: boolean;
}

/** The meshes of one parent that merge, and the key of the palette material they share: their scope and their program. */
interface SiblingSet {
  share: string;
  meshes: mergeableTypes.StandardMesh[];
}

/** A number for each thing, the same for the same one: it stands for the thing in a set's key. */
function numbering(): (x: unknown) => number {
  const ids = new Map<unknown, number>();
  return (x) => {
    const n = ids.get(x) ?? ids.size;
    ids.set(x, n);
    return n;
  };
}

/** The loose meshes under `root` (not its own children) by parent, draw flags, ray test and program. */
function collect(root: Object3D, o: SiblingOptions): SiblingSet[] {
  const skip = new Set(o.skip),
    apart = new Set(o.apart),
    idOf = numbering(),
    sets = new Map<string, SiblingSet>();
  const add = (m: mergeableTypes.StandardMesh, scope: Object3D): void => {
    const key = materialKey(m.material, ON_VERTEX),
      attrs = attrsKey(m.geometry);
    if (key === null || attrs === null) {
      return;
    }
    const prog = `${attrs}|${key}`,
      at = `${idOf(m.parent)}|${drawKey(m)}|${idOf(Reflect.get(m, 'raycast'))}|${prog}`;
    const set = sets.get(at) ?? { share: `${idOf(scope)}|${prog}`, meshes: [] };
    sets.set(at, set);
    set.meshes.push(m);
  };
  const walk = (x: Object3D, scope: Object3D): void => {
    if (skip.has(x)) {
      return;
    }
    const s = typeof x.userData['id'] === 'string' || apart.has(x) ? x : scope;
    if (x.parent && x.parent !== root && loose(x)) {
      add(x, s);
    }
    for (const c of x.children) {
      walk(c, s);
    }
  };
  walk(root, root);
  return [...sets.values()];
}

/** The sets that merge. A lone mesh joins too when its scope has others of its program: it takes their palette material, one material less. */
function worthIt(sets: readonly SiblingSet[]): SiblingSet[] {
  const per = new Map<string, number>();
  for (const { share, meshes } of sets) {
    per.set(share, (per.get(share) ?? 0) + meshes.length);
  }
  return sets.filter(({ share }) => (per.get(share) ?? 0) >= 2);
}

/** One set becomes one mesh in its parent, with the palette material of its share (`pals`). False: its meshes stay as they are. */
function mergeInParent(
  { share, meshes }: SiblingSet,
  pals: Map<string, threeTypes.MeshStandardMaterial>,
  o: SiblingOptions,
): boolean {
  const [first] = meshes,
    parent = first?.parent;
  if (!first || !parent) {
    return false;
  }
  const known = pals.get(share),
    pal = known ?? paletteOf(first.material, o.pbr),
    out = paletteMesh(meshes, parent.matrixWorld.clone().invert(), pal);
  if (!out) {
    if (!known) {
      pal.dispose();
    }
    return false;
  }
  if (!known) {
    o.twin?.(first.material, pal);
    pals.set(share, pal);
  }
  parent.remove(...meshes);
  parent.add(out);
  out.updateMatrixWorld(); // (it stands where its meshes stood before the next frame: a box or a ray taken now finds it there)
  return true;
}

/** `mergeSiblings` in steps: it yields after each set it merges, so a caller can give the page a turn between them (`Machine3D.make`). */
export function* mergeSiblingsSteps(root: Object3D, o: SiblingOptions = {}): Generator<void, number> {
  root.updateMatrixWorld(true);
  const pals = new Map<string, threeTypes.MeshStandardMaterial>(),
    gone: mergeableTypes.StandardMesh[] = [];
  for (const set of worthIt(collect(root, o))) {
    if (mergeInParent(set, pals, o)) {
      gone.push(...set.meshes);
      yield;
    }
  }
  freeGone(root, gone);
  return gone.length;
}

/**
 * The palette merge (`mergePalette`) inside each parent under `root`: the loose meshes (`loose`) of one parent whose materials differ only in
 * colour, roughness and metalness, with the same attributes, shadow, order, culling, layer and ray flags, become one mesh in that parent (a
 * lone one too, when its scope has others of its program). So the parent's id (a pick and its outline), its fade, its visibility and its
 * motion hold for the merged mesh as they did for each mesh. The merged meshes of one program in one scope (the nearest `userData.id`
 * ancestor, or an `apart` subtree) share one palette material. Left as they are: the root's own children (a holder lifts them one by one),
 * what is under `skip`, a mesh with a name or userData (a fan's rotor: the meshes under it still merge, as they turn with it), and a
 * material that glows, fades, has a writer (`own`) or a patch of unknown inputs. Returns how many meshes were merged.
 */
export function mergeSiblings(root: Object3D, o: SiblingOptions = {}): number {
  const run = mergeSiblingsSteps(root, o);
  for (let step = run.next(); ; step = run.next()) {
    if (step.done === true) {
      return step.value;
    }
  }
}

/**
 * `mergeSiblings` inside one group: the loose meshes of `group` and of each group under it merge by parent, as in a built model. For a prop or a
 * plug built on its own (callers use it in the Low build only). The group keeps its place under its parent.
 */
export function mergeWithin(group: Object3D, o: SiblingOptions = {}): number {
  const { parent } = group,
    holder = new Object3D();
  holder.add(group);
  const n = mergeSiblings(holder, o);
  if (parent) {
    parent.add(group);
  } else {
    holder.remove(group);
  }
  return n;
}
