// Which meshes go into which stand-in (standins.ts): the set each material of a mesh joins.
import { Matrix4 } from 'three';
import type * as threeTypes from 'three';
import { attrsKey, drawsPlain, hasMorphs, isBatched, isInstanced, isSkinned, isStandard } from './mergeable';
import { stillMaterial } from './materials';
import { ON_VERTEX, palKeys } from './palettematerial';
import { materialKey } from './sharing';

/** One material of a mesh in a stand-in set: `split` when the mesh has a list of materials (the set takes only that material's groups). */
export interface Join {
  key: string;
  /** A palette set: the key of its program. */
  prog: string | null;
  mat: threeTypes.Material;
  split: boolean;
}

const ON_PALETTE: ReadonlySet<string> = new Set(['_pc', '_prm']);
const copy = new Matrix4();

/** Is this mesh mirrored, or a copy of this instanced mesh (its triangles would turn their backs in a merge)? The world matrices must be set. */
function mirrored(m: threeTypes.Mesh): boolean {
  const d = m.matrixWorld.determinant();
  if (!isInstanced(m)) {
    return d <= 0;
  }
  for (let i = 0; i < m.count; i++) {
    m.getMatrixAt(i, copy);
    if (d * copy.determinant() <= 0) {
      return true;
    }
  }
  return false;
}

/** Can the mesh join a stand-in at all: not skinned, batched, morphed or mirrored, no draw hook, and no empty or coloured instances? */
function fits(m: threeTypes.Mesh): boolean {
  if (isSkinned(m) || isBatched(m)) {
    return false;
  }
  if (isInstanced(m) && (m.count < 1 || Boolean(m.instanceColor))) {
    return false;
  }
  return !hasMorphs(m) && drawsPlain(m) && !mirrored(m);
}

/** The materials the mesh draws with; of a list of materials, each one its groups use, once. */
function materialsOf(m: threeTypes.Mesh): (threeTypes.Material | undefined)[] {
  const list = m.material;
  return Array.isArray(list) ? [...new Set(m.geometry.groups.map((g) => list[g.materialIndex ?? 0]))] : [list];
}

/** What a palette set draws `mat` as (`palKeys`, or the key of a still material). Null: `mat` joins only its own meshes. */
const palOf = (mat: threeTypes.Material): string | null =>
  palKeys.get(mat) ?? (isStandard(mat) && stillMaterial(mat) ? materialKey(mat, ON_VERTEX) : null);

/** How `m` joins a stand-in with its material `mat`. Null: it cannot. */
function joinOf(m: threeTypes.Mesh, mat: threeTypes.Material | undefined): Join | null {
  if (!mat || mat.transparent || mat.opacity !== 1 || !mat.visible) {
    return null;
  }
  const pal = palOf(mat),
    attrs = attrsKey(m.geometry, pal === null ? undefined : ON_PALETTE);
  if (attrs === null) {
    return null;
  }
  const flags = `${m.castShadow}|${m.receiveShadow}|${m.renderOrder}|${m.layers.mask}`,
    split = Array.isArray(m.material);
  return pal === null
    ? { key: `mat:${mat.uuid}|${attrs}|${flags}`, prog: null, mat, split }
    : { key: `pal:${attrs}|${pal}|${flags}`, prog: `${attrs}|${pal}`, mat, split };
}

/**
 * How `m` joins a stand-in, one join per material (two materials of one program join the same set): the key of its set and, for a palette
 * set, the key of its program. Null: it stays out.
 */
export function joinsOf(m: threeTypes.Mesh): Join[] | null {
  if (!fits(m)) {
    return null;
  }
  const out: Join[] = [];
  for (const mat of materialsOf(m)) {
    const join = joinOf(m, mat);
    if (!join) {
      return null;
    }
    out.push(join);
  }
  return out.length > 0 ? out : null;
}

/**
 * The set a mesh joins in a stand-in (`standIns`), or null: it stays out. A still material (and a palette mesh) joins the meshes of its
 * program (`pal:`): their colours, roughness and metalness go on the vertices. A material that carries state (a skin, a ring, an LED: `own`,
 * or it glows) joins only the meshes of that same material object (`mat:`), so the stand-in shows the state as they do. Each set has one
 * attribute layout, one pair of shadow flags, one order and one layer mask. A mesh with a list of materials joins one set per material
 * (the keys, joined by ` + `), and only when each of its materials can. Out: a see-through mesh, a skinned, batched, morphed or mirrored
 * one, one with a draw hook or instance colours. The world matrices must be set.
 */
export const standInKey = (m: threeTypes.Mesh): string | null =>
  joinsOf(m)
    ?.map((j) => j.key)
    .join(' + ') ?? null;
