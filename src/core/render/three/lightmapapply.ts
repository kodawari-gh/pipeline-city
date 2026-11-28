// Puts a bake on the room: the shader patch that makes a material take its light map, and the pass that finds the receivers and gives each its
// UVs and the map (`lightmapmix.ts` re-exports these).
import { BufferAttribute, Matrix4, ShaderChunk } from 'three';
import type * as threeTypes from 'three';
import type * as bakeTypes from './lightmapbake';
import { MIN_AREA, area, framed, hasAo, meshHash, shown, solid } from './lightmapmesh';
// oxlint-disable-next-line import/no-unassigned-import -- the import patches `ShaderChunk` for its side effect, and `BEGIN` reads the result
import './arealoop';

type Bake = bakeTypes.Bake;
type BakeMesh = bakeTypes.BakeMesh;

/**
 * A spot light with this decay stands in for a light the bake holds whole, direct and bounced (the room's window: `key` in `room3d/parts.ts`). It
 * lights what moves; a mesh with a light map skips it, as the map has its light already. No other light has this decay.
 */
export const STAND_IN_DECAY = 0.8;

// three's light map chunk with the light map as the irradiance the probe's would be: it lights the diffuse layer and the rough reflections'
// multiple scattering, and the probe's irradiance stays out (a receiver would take the room's bounce twice)
const MAPS = ShaderChunk.lights_fragment_maps
  .replace('irradiance += lightMapIrradiance;', 'iblIrradiance += lightMapIrradiance;')
  .replace(
    'iblIrradiance += getIBLIrradiance( geometryNormal );',
    '#ifndef USE_LIGHTMAP\n\t\t\tiblIrradiance += getIBLIrradiance( geometryNormal );\n\t\t\t#endif',
  );
// and its direct lights without the stand-in
const SPOT_INFO = 'getSpotLightInfo( spotLight, geometryPosition, directLight );';
const BEGIN = ShaderChunk.lights_fragment_begin.replace(
  SPOT_INFO,
  `${SPOT_INFO}\n\t\t#ifdef USE_LIGHTMAP\n\t\tif ( abs( spotLight.decay - ${STAND_IN_DECAY.toFixed(3)} ) < 0.001 ) directLight.color = vec3( 0.0 );\n\t\t#endif`,
);

/**
 * Patches `m` to take its light map as its whole indirect diffuse light, in place of its environment's (which still gives its reflections),
 * and to skip the stand-in light (`STAND_IN_DECAY`). Without a light map it draws as before. Keeps an `onBeforeCompile` it already has; a
 * material patched before stays as it is.
 */
export function lightmapped(m: threeTypes.Material): void {
  if (m.userData['lightmapped'] === true) {
    return;
  }
  m.userData['lightmapped'] = true;
  const prev = m.onBeforeCompile.bind(m),
    key = `${m.customProgramCacheKey()}|lm`;
  m.onBeforeCompile = (sh: threeTypes.WebGLProgramParametersWithUniforms, r: threeTypes.WebGLRenderer) => {
    prev(sh, r);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <lights_fragment_maps>', MAPS)
      .replace('#include <lights_fragment_begin>', BEGIN);
  };
  m.customProgramCacheKey = () => key;
}

/**
 * What `applyLightmap` did: the meshes it lit; the names of those that look like receivers but have no bake; the bake's meshes it found no
 * mesh for; how many of the lit ones it found by their count of corners, not by their hash (they moved or grew since the bake).
 */
export interface Lit {
  meshes: threeTypes.Mesh[];
  missing: string[];
  stale: number;
  loose: number;
}

export interface LitOptions {
  /** The lightmap the receivers take. */
  map: threeTypes.Texture;
  /** Units a metre (the receivers' least surface, `MIN_AREA`). */
  metre: number;
  /** Meshes to leave out (the blinds: they move). */
  skip?: (o: threeTypes.Object3D) => boolean;
  /** Hears of each material copied for the receivers (one they shared with a mesh the bake does not light): the copy keeps the source's patches. */
  twin?: (src: threeTypes.Material, copy: threeTypes.Material) => void;
}

/** A mesh that may take a lightmap, with its one material and the hash it is known by. */
interface Surface {
  m: threeTypes.Mesh;
  mat: threeTypes.MeshStandardMaterial;
  hash: string;
}

/** One the bake has an entry for. */
type Receiver = Surface & { e: BakeMesh };

/** One that looks like a receiver but has no entry of its own. */
type Unbaked = Surface & { corners: number };

/** How many meshes hold each geometry and each material. */
type Uses = Map<unknown, number>;

/** What a mesh is looked up with: the way to the root's frame, the bake's entries by hash, and the pass's options. */
interface Lookup {
  toRoot: threeTypes.Matrix4;
  byHash: Map<string, BakeMesh>;
  options: LitOptions;
}

const isMesh = (o: threeTypes.Object3D): o is threeTypes.Mesh => 'isMesh' in o && Boolean(o.isMesh);

function meshesUnder(root: threeTypes.Object3D): threeTypes.Mesh[] {
  const all: threeTypes.Mesh[] = [];
  root.traverse((o) => {
    if (isMesh(o)) {
      all.push(o);
    }
  });
  return all;
}

function countUses(meshes: readonly threeTypes.Mesh[]): Uses {
  const uses: Uses = new Map();
  for (const m of meshes) {
    for (const held of [m.geometry, ...[m.material].flat()]) {
      uses.set(held, (uses.get(held) ?? 0) + 1);
    }
  }
  return uses;
}

/** A mesh drawn many times over or bent by bones: its geometry alone is not what is on screen. */
const posed = (m: threeTypes.Mesh): boolean =>
  ('isInstancedMesh' in m && Boolean(m.isInstancedMesh)) || ('isSkinnedMesh' in m && Boolean(m.isSkinnedMesh));

/** The mesh's material when it can take a lightmap: a plain mesh with one solid material that the caller does not leave out. */
function materialOf(m: threeTypes.Mesh, options: LitOptions): threeTypes.MeshStandardMaterial | null {
  const mat = m.material;
  return posed(m) || Array.isArray(mat) || !solid(mat) || options.skip?.(m) === true ? null : mat;
}

/** The bake's entry for the mesh, by hash and corners; else the mesh itself when it looks like a receiver; else nothing. */
function lookUp(m: threeTypes.Mesh, { toRoot, byHash, options }: Lookup): Receiver | Unbaked | null {
  const mat = materialOf(m, options);
  if (!mat) {
    return null;
  }
  const g = m.geometry,
    index = g.index?.array ?? null,
    corners = g.index?.count ?? g.getAttribute('position').count;
  let pos: Float32Array | null = null;
  const inRoot = () => (pos ??= framed(g, new Matrix4().multiplyMatrices(toRoot, m.matrixWorld)));
  // (a mesh lit before keeps the hash of its geometry as the bake saw it: its own is unindexed now)
  const kept: unknown = m.userData['bakeHash'];
  const hash = typeof kept === 'string' && kept !== '' ? kept : meshHash(inRoot(), index);
  const e = byHash.get(hash);
  if (e?.corners === corners) {
    return { m, mat, hash, e };
  }
  if (hasAo(g) || !shown(m)) {
    return null;
  }
  return area(inRoot(), index) >= MIN_AREA * options.metre * options.metre ? { m, mat, hash, corners } : null;
}

/** The meshes the bake knows by their hash, and those that look like receivers but have none, both in the tree's order. */
function sortByHash(meshes: readonly threeTypes.Mesh[], lookup: Lookup): { known: Receiver[]; unbaked: Unbaked[] } {
  const known: Receiver[] = [],
    unbaked: Unbaked[] = [];
  for (const m of meshes) {
    const found = lookUp(m, lookup);
    if (found && 'e' in found) {
      known.push(found);
    } else if (found) {
      unbaked.push(found);
    }
  }
  return { known, unbaked };
}

/**
 * A mesh that moved or grew since the bake (the desk and what stands on it, with the board's and the case's tier) has another hash, but its
 * triangles are the same ones in the same order. So a baked mesh not found goes to the first mesh left with its count of corners (both lists
 * are in the tree's order): it keeps its own baked light, a little off, in place of the probe's. Takes those meshes out of `unbaked` and adds
 * their entries' hashes to `found`.
 */
function matchByCorners(entries: readonly BakeMesh[], unbaked: Unbaked[], found: Set<string>): Receiver[] {
  const moved: Receiver[] = [];
  for (const e of entries) {
    const i = found.has(e.hash) ? -1 : unbaked.findIndex((x) => x.corners === e.corners);
    if (i === -1) {
      continue;
    }
    for (const { m, mat } of unbaked.splice(i, 1)) {
      moved.push({ m, mat, hash: e.hash, e });
      found.add(e.hash);
    }
  }
  return moved;
}

/**
 * Gives the receiver its lightmap UVs on a geometry unindexed as the bake cut it, and its own when another mesh holds it. A geometry no mesh
 * holds any more is disposed.
 */
function unwrap({ m, e, hash }: Receiver, uvs: Uint16Array, uses: Uses): void {
  const old = m.geometry,
    holders = uses.get(old) ?? 0,
    own = () => (holders > 1 ? old.clone() : old),
    g = old.index ? old.toNonIndexed() : own();
  if (g !== old) {
    m.geometry = g;
    uses.set(old, holders - 1);
    if (holders === 1) {
      old.dispose();
    }
  }
  g.setAttribute('uv1', new BufferAttribute(uvs.subarray(2 * e.offset, 2 * (e.offset + e.corners)), 2, true));
  m.userData['bakeHash'] = hash;
}

/** A copy of `src` for the receivers alone, with the source's shader patches. */
function twinOf(src: threeTypes.MeshStandardMaterial, { twin }: LitOptions): threeTypes.MeshStandardMaterial {
  const copy = src.clone();
  // oxlint-disable-next-line typescript/unbound-method -- handed to the copy, which calls it as its own method
  copy.onBeforeCompile = src.onBeforeCompile;
  // oxlint-disable-next-line typescript/unbound-method -- handed to the copy, which calls it as its own method
  copy.customProgramCacheKey = src.customProgramCacheKey;
  twin?.(src, copy);
  return copy;
}

/** The material each receiver draws with: its own with the lightmap on it, or a copy when a mesh the bake does not light shares it. */
function relit(receivers: readonly Receiver[], uses: Uses, options: LitOptions) {
  const litUses = new Map<threeTypes.Material, number>(),
    done = new Map<threeTypes.Material, threeTypes.MeshStandardMaterial>();
  for (const { mat } of receivers) {
    litUses.set(mat, (litUses.get(mat) ?? 0) + 1);
  }
  return (src: threeTypes.MeshStandardMaterial): threeTypes.MeshStandardMaterial => {
    let mat = done.get(src);
    if (!mat) {
      mat = (litUses.get(src) ?? 0) < (uses.get(src) ?? 0) ? twinOf(src, options) : src;
      mat.lightMap = options.map;
      lightmapped(mat);
      mat.needsUpdate = true;
      done.set(src, mat);
    }
    return mat;
  };
}

/**
 * Gives each mesh under `root` the bake knows (by its hash in `root`'s frame) its lightmap UVs (`uv1`, unindexed, as the bake cut them) and
 * `options.map` as its light map. A geometry another mesh shares is copied first, and so is a material a mesh the bake does not light shares.
 */
export function applyLightmap(root: threeTypes.Object3D, bake: Bake, options: LitOptions): Lit {
  root.updateMatrixWorld(true);
  const entries = bake.manifest.meshes,
    lookup = {
      toRoot: root.matrixWorld.clone().invert(),
      byHash: new Map(entries.map((e) => [e.hash, e])),
      options,
    };
  const all = meshesUnder(root),
    uses = countUses(all);
  const { known, unbaked } = sortByHash(all, lookup);
  const found = new Set(known.map((r) => r.hash)),
    moved = matchByCorners(entries, unbaked, found);
  const receivers = [...known, ...moved],
    materialFor = relit(receivers, uses, options);
  for (const r of receivers) {
    unwrap(r, bake.uvs, uses);
    r.m.material = materialFor(r.mat);
  }
  return {
    meshes: receivers.map((r) => r.m),
    missing: unbaked.map((x) => `${x.m.name || 'mesh'} ${x.hash}`),
    stale: entries.filter((e) => !found.has(e.hash)).length,
    loose: moved.length,
  };
}
