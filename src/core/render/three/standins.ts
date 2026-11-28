// The stand-ins for a distance (partlod.ts, docs/render/lod.md "The machine's stand-ins"): the meshes of one set (standinjoin.ts) draw as
// one mesh under a frame.
import { BufferAttribute, Matrix4, Mesh } from 'three';
import type * as threeTypes from 'three';
import { isInstanced, isStandard, mergedGeometry } from './mergeable';
import { palKeys, paletteOf } from './palettematerial';
import { copyDraw, lowOf, painted } from './palettemesh';
import { NO_RAY } from './pick';
import { joinsOf } from './standinjoin';
import type * as joinTypes from './standinjoin';

/** A stand-in: one mesh that draws in the place of its meshes. */
export interface StandIn {
  mesh: threeTypes.Mesh;
  sources: threeTypes.Mesh[];
}

/** A mesh and one of its joins. */
interface Piece {
  m: threeTypes.Mesh;
  j: joinTypes.Join;
}

/** The pieces of one stand-in and, for a palette set, the key of its program. */
interface StandSet {
  prog: string | null;
  pieces: Piece[];
}

/** What a stand-in is built into: its frame, the matrix that takes the world into the frame, and the palette materials by program. */
interface Build {
  frame: threeTypes.Object3D;
  toFrame: Matrix4;
  pals: Map<string, threeTypes.MeshStandardMaterial>;
}

/** The vertices of the groups that draw with `mat` (an unindexed geometry with the groups of a list of materials; no two groups overlap). */
function groupsOf(
  g: threeTypes.BufferGeometry,
  mats: readonly threeTypes.Material[],
  mat: threeTypes.Material,
): threeTypes.BufferGeometry {
  const runs = g.groups.filter((r) => mats[r.materialIndex ?? 0] === mat),
    n = g.getAttribute('position').count,
    out = g.clone();
  for (const [name, a] of Object.entries(g.attributes)) {
    const vals: number[] = [];
    for (const r of runs) {
      for (let i = r.start; i < Math.min(r.start + r.count, n); i++) {
        for (let c = 0; c < a.itemSize; c++) {
          vals.push(a.getComponent(i, c));
        }
      }
    }
    // (an array of the attribute's own kind)
    const next = a.array.slice(0, vals.length);
    next.set(vals);
    out.setAttribute(name, new BufferAttribute(next, a.itemSize, a.normalized));
  }
  return out;
}

/** The triangles of a piece in its mesh's own space (unindexed, no groups). `j.split`: only the groups of `j.mat`. */
function trianglesOf({ m, j }: Piece, palette: boolean): threeTypes.BufferGeometry {
  // (a stand-in is seen from far: it takes the part's lower detail level when it has one, LOD-01; a split mesh only when the low keeps its groups)
  const low = lowOf(m.geometry),
    src = low && (!j.split || low.groups.length > 0) ? low : m.geometry;
  let base = src.index ? src.toNonIndexed() : src.clone();
  if (j.split && Array.isArray(m.material)) {
    const all = base;
    base = groupsOf(all, m.material, j.mat);
    all.dispose();
  }
  base.clearGroups();
  if (palette && isStandard(j.mat) && !base.hasAttribute('_pc')) {
    painted(base, j.mat);
  }
  return base;
}

/** The triangles of a piece in the frame `toFrame` takes the world to: one geometry, or one per copy of an instanced mesh. */
function copiesOf(piece: Piece, toFrame: Matrix4, palette: boolean): threeTypes.BufferGeometry[] {
  const { m } = piece,
    base = trianglesOf(piece, palette),
    inFrame = new Matrix4().multiplyMatrices(toFrame, m.matrixWorld);
  if (!isInstanced(m)) {
    return [base.applyMatrix4(inFrame)];
  }
  const copy = new Matrix4();
  return Array.from({ length: m.count }, (_, i) => {
    m.getMatrixAt(i, copy);
    return base.clone().applyMatrix4(copy.premultiply(inFrame));
  });
}

/** The sets of the meshes that can join a stand-in (`joinsOf`), in the order of the meshes. */
function setsOf(meshes: readonly threeTypes.Mesh[]): StandSet[] {
  const sets = new Map<string, StandSet>(),
    split = new Map<threeTypes.Mesh, StandSet[]>();
  for (const m of meshes) {
    const own = (joinsOf(m) ?? []).map((j) => {
      const set = sets.get(j.key) ?? { prog: j.prog, pieces: [] };
      sets.set(j.key, set);
      set.pieces.push({ m, j });
      return set;
    });
    if (Array.isArray(m.material)) {
      split.set(m, own);
    }
  }
  // a split mesh none of whose materials joins another part draws as it is
  for (const [m, own] of split) {
    if (own.every((set) => set.pieces.length < 2)) {
      for (const set of own) {
        set.pieces = set.pieces.filter((p) => p.m !== m);
      }
    }
  }
  return [...sets.values()];
}

/** The material of a set's stand-in; `own` is the material of its first piece. */
function materialFor({ prog, pieces }: StandSet, own: threeTypes.Material, pals: Build['pals']): threeTypes.Material {
  // (the materials of a palette set are all standard ones)
  if (prog === null || !isStandard(own)) {
    return own;
  }
  const has = pieces.find((p) => palKeys.has(p.j.mat));
  if (has) {
    return has.j.mat;
  }
  // (a stand-in draws as its sources do: the machine's palette meshes keep PBR at Low, `pbr`, so a stand-in's palette does too. Else a set with
  // no palette mesh in it drew Lambert at Low: the RAM chips went darker in Build my PC, PHONE-01)
  const pal = pals.get(prog) ?? paletteOf(own, true);
  pals.set(prog, pal);
  return pal;
}

/** The stand-in of one set, added under the frame. Null: its meshes draw as they are. */
function standInOf(set: StandSet, { frame, toFrame, pals }: Build): StandIn | null {
  const { prog, pieces } = set,
    [head] = pieces;
  if (!head || (pieces.length < 2 && !head.j.split)) {
    return null;
  }
  const parts = pieces.flatMap((p) => copiesOf(p, toFrame, prog !== null)),
    g = mergedGeometry(parts);
  if (!g) {
    return null;
  }
  const mesh = new Mesh(g, materialFor(set, head.j.mat, pals));
  copyDraw(head.m, mesh);
  mesh.raycast = NO_RAY;
  mesh.name = 'standin';
  mesh.userData['standIn'] = true;
  frame.add(mesh);
  mesh.updateMatrixWorld();
  return { mesh, sources: [...new Set(pieces.map((p) => p.m))] };
}

/**
 * The stand-ins of `meshes` for a distance: each set of two or more (`standInKey`) as one mesh under `frame`, in its space, with the same
 * triangles, so it draws, casts and takes shadows as they do. The meshes stay in the tree as they are: the caller stops their draw
 * (`PartLod`), and they still answer the rays and the outline. A stand-in answers no ray. A stand-in of a material with state draws with
 * that same material object. A palette set draws with the palette material of its first palette mesh, else with one of `pals` (by program;
 * made here when missing: the caller keeps the map over the rebuilds and disposes its materials). An instanced mesh joins copy by copy.
 * A mesh with a list of materials joins with each material's groups: it goes in only when one of them joins another (else it draws as it
 * is), and then it is a source of each stand-in it is in, a set of one included, so no group of it is lost.
 */
export function standIns(
  frame: threeTypes.Object3D,
  meshes: readonly threeTypes.Mesh[],
  pals = new Map<string, threeTypes.MeshStandardMaterial>(),
): StandIn[] {
  frame.updateWorldMatrix(true, true);
  const into: Build = { frame, toFrame: frame.matrixWorld.clone().invert(), pals };
  return setsOf(meshes).flatMap((set) => standInOf(set, into) ?? []);
}
