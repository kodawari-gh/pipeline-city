// Shared materials (docs/render/three.md "Merges"): the equal materials under a root draw as one.
import { Material } from 'three';
import type * as threeTypes from 'three';
import { stillMaterial } from './materials';

// the program key of a material with no patch; the patches a shared material may carry (`boxenv`, `bakedao`, `lightmapmix`): each reads only
// uniforms the whole room shares or its mesh's own attributes. Another patch may hold uniforms of its own (`artlod`): no share.
const plain = (): string => Material.prototype.onBeforeCompile.toString();
const PURE = /^(?:\|box|\|lm|\|ao[\d.e-]+)*$/u;
// the fields that do not change the picture or the program (`userData` is keyed whole, the two hooks by the program key)
const SKIP = new Set([
  'uuid',
  'id',
  'name',
  'version',
  'userData',
  '_listeners',
  'onBeforeCompile',
  'customProgramCacheKey',
]);
const ids = new WeakMap<object, number>();
let nextId = 0;
const idOf = (o: object): number => {
  let n = ids.get(o);
  if (n === undefined) {
    ids.set(o, (n = ++nextId));
  }
  return n;
};

/** Does `v` carry three's type flag `name`? */
const flagged = (v: object, name: string): boolean => Boolean(Reflect.get(v, name));
const isColor = (v: object): v is threeTypes.Color => flagged(v, 'isColor');
const isVector = (v: object): v is { toArray: () => unknown[] } =>
  ['isVector2', 'isVector3', 'isVector4', 'isEuler'].some((name) => flagged(v, name));
const isStandard = (m: Material): m is threeTypes.MeshStandardMaterial => flagged(m, 'isMeshStandardMaterial');
const isMesh = (x: threeTypes.Object3D): x is threeTypes.Mesh => flagged(x, 'isMesh');
/** Does `x` draw with a material (a mesh, a line, points, a sprite)? */
const drawsWith = (x: threeTypes.Object3D): x is threeTypes.Object3D & { material: Material | Material[] } =>
  flagged(x, 'material');

// (no JSON.stringify: a texture's `toJSON` would read its whole picture)
function ser(v: unknown, depth = 0): string {
  if (typeof v === 'string') {
    return JSON.stringify(v);
  }
  if (typeof v !== 'object' || v === null) {
    return String(v);
  }
  if (isColor(v)) {
    return `c${v.r},${v.g},${v.b}`;
  }
  if (isVector(v)) {
    return `v${v.toArray().join(',')}`;
  }
  if (depth < 8 && Array.isArray(v)) {
    return `[${v.map((e) => ser(e, depth + 1)).join(',')}]`;
  }
  const proto = Object.getPrototypeOf(v) as unknown;
  if (depth < 8 && (proto === Object.prototype || proto === null)) {
    return `{${Object.keys(v)
      .toSorted()
      .map((k) => `${JSON.stringify(k)}:${ser(Reflect.get(v, k), depth + 1)}`)
      .join(',')}}`;
  }
  // a texture, a clipping plane: the same object or none
  return `#${idOf(v)}`;
}

/**
 * What a standard (or physical) material draws as: its type, every field that changes the picture or the program (colours, roughness, maps by
 * identity, defines, sides, blending, polygon offset, clipping...), its `userData` and its program key. Two materials with the same key draw the
 * same. Null: not one to share (not standard, a patch of unknown inputs, a hook of its own). `omit`: fields left out of the key (a palette
 * merge keeps each mesh's colour, roughness and metalness on its vertices, `palettemerge.ts`).
 */
export function materialKey(m: Material, omit?: ReadonlySet<string>): string | null {
  if (!isStandard(m)) {
    return null;
  }
  const pk = m.customProgramCacheKey(),
    base = plain();
  if (!pk.startsWith(base) || !PURE.test(pk.slice(base.length))) {
    return null;
  }
  const out = [m.type, `pk=${pk.slice(base.length)}`, `ud=${ser(m.userData)}`];
  for (const k of Object.keys(m).toSorted()) {
    if (SKIP.has(k) || omit?.has(k) === true) {
      continue;
    }
    const v: unknown = Reflect.get(m, k);
    if (typeof v === 'function') {
      return null;
    }
    out.push(`${k}=${ser(v)}`);
  }
  return out.join(';');
}

const names = (x: object): string => Object.keys(x).toSorted().join(',');
// a mesh's inputs to the program that three does not check on each draw (its attributes, its kind): a shared material keeps one program
const kind = (o: threeTypes.Mesh): string => {
  const g = o.geometry;
  return `${o.type}|${names(g.attributes)}|${names(g.morphAttributes)}|${flagged(o, 'instanceColor')}|${flagged(o, 'morphTexture')}`;
};

export interface ShareOptions {
  /** Subtrees left as they are: built again or written after the build (the key rack). Their materials are not shared outside them either. */
  skip?: readonly threeTypes.Object3D[];
  /** Subtrees that fade alone (`fadeTree`: a lid, a cooler, a spreader): each is a scope of its own, so a fade changes nothing outside it. */
  apart?: readonly threeTypes.Object3D[];
  /** Hears of each material replaced by an equal one before it is disposed (the room's reflections drop it). */
  onReplace?: (old: Material, canon: Material) => void;
  /**
   * Share equal materials across parts, not only inside one (PHONE-01: the Low machine has 424 materials of 217 different looks, and each change of
   * material costs a draw its uniform upload). A fade subtree (`apart`) still shares only inside itself. A part that goes away disposes a material
   * the other parts use: three sets it up again at its next draw, so this costs one setup, not a wrong picture.
   */
  across?: boolean;
}

/** The standard materials under the root before and after a share. */
export interface Shared {
  before: number;
  after: number;
}

/** How the meshes under the root use one material: their scope and kind, and whether it must stay as it is. */
interface Use {
  scope: threeTypes.Object3D;
  kind: string | null;
  meshes: threeTypes.Mesh[];
  fixed: boolean;
  fade: boolean;
}

/** Where the walk is: the scope it is in, and whether a skipped subtree or a fading one holds it. */
interface Spot {
  scope: threeTypes.Object3D;
  fixed: boolean;
  fade: boolean;
}

/** Adds what `x`, at `spot`, draws to the uses of its materials. */
function note(uses: Map<Material, Use>, x: threeTypes.Object3D, spot: Spot): void {
  if (!drawsWith(x)) {
    return;
  }
  const m = x.material,
    mesh = isMesh(x) ? x : null;
  for (const a of Array.isArray(m) ? m : [m]) {
    let u = uses.get(a);
    if (!u) {
      uses.set(a, (u = { scope: spot.scope, kind: null, meshes: [], fixed: false, fade: false }));
    }
    if (spot.fixed || Array.isArray(m) || mesh === null) {
      u.fixed = true;
      continue;
    }
    const k = kind(mesh);
    if (u.meshes.length > 0 && (u.scope !== spot.scope || u.kind !== k)) {
      u.fixed = true;
    }
    u.scope = spot.scope;
    u.kind = k;
    u.fade ||= spot.fade;
    u.meshes.push(mesh);
  }
}

/** The uses of every material under `root`. */
function usesOf(root: threeTypes.Object3D, o: ShareOptions): Map<Material, Use> {
  const uses = new Map<Material, Use>(),
    skip = new Set(o.skip),
    apart = new Set(o.apart);
  // `fade`: under a subtree that fades alone, at any depth (an id'd part inside a fading lid is still faded with it)
  const walk = (x: threeTypes.Object3D, under: Spot): void => {
    const spot: Spot = {
      scope: typeof x.userData['id'] === 'string' || apart.has(x) ? x : under.scope,
      fixed: under.fixed || skip.has(x),
      fade: under.fade || apart.has(x),
    };
    note(uses, x, spot);
    for (const c of x.children) {
      walk(c, spot);
    }
  };
  walk(root, { scope: root, fixed: false, fade: false });
  return uses;
}

/**
 * Shares equal materials under `root`: of the materials with the same `materialKey`, used in the same scope (the nearest ancestor tagged with
 * a `userData.id`, which a rebuild disposes and a hover outlines as a whole, or an `apart` subtree) by the same kind of mesh, every mesh takes
 * the first and the others are disposed. Fewer materials draw with fewer uniform uploads (each change of material uploads its uniforms and its
 * lights' state). Left as they are: a material a writer changes (`own`, `PartSkin`, a glow, a fade), one of unknown inputs, one used across
 * scopes or kinds of mesh or by more than a plain mesh, and everything under `skip`. A writer that must change a mesh's material marks it `own`
 * before the share.
 */
export function shareMaterials(root: threeTypes.Object3D, o: ShareOptions = {}): Shared {
  const canon = new Map<string, Material>();
  let before = 0,
    after = 0;
  for (const [m, u] of usesOf(root, o)) {
    if (!isStandard(m)) {
      continue;
    }
    before++;
    const key = u.fixed || !stillMaterial(m) ? null : materialKey(m);
    if (key === null) {
      after++;
      continue;
    }
    const at = `${o.across === true && !u.fade ? 'all' : idOf(u.scope)}|${u.kind}|${key}`,
      c = canon.get(at);
    if (!c) {
      canon.set(at, m);
      after++;
      continue;
    }
    for (const mesh of u.meshes) {
      mesh.material = c;
    }
    o.onReplace?.(m, c);
    m.dispose();
  }
  return { before, after };
}
