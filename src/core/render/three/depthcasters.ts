// The casters of the shadows' depth pass, made as three makes them (`WebGLShadowMap`): `startShadowPrograms` (compile.ts) links their
// programs before the first frame draws a shadow map.
import {
  BackSide,
  DoubleSide,
  FrontSide,
  InstancedMesh,
  Mesh,
  MeshDepthMaterial,
  MeshDistanceMaterial,
  SkinnedMesh,
  VSMShadowMap,
} from 'three';
import type * as threeTypes from 'three';

/** What three's depth pass reads from a material (`WebGLShadowMap.getDepthMaterial`); only some kinds of material have the maps. */
type Casting = threeTypes.Material & {
  map?: threeTypes.Texture | null;
  alphaMap?: threeTypes.Texture | null;
  displacementMap?: threeTypes.Texture | null;
  displacementScale?: number;
  displacementBias?: number;
};
/** The side three's depth pass draws a material's faces with: the opposite one, so a lit face does not shadow itself (`WebGLShadowMap`). */
const SHADOW_SIDE: Record<threeTypes.Side, threeTypes.Side> = {
  [FrontSide]: BackSide,
  [BackSide]: FrontSide,
  [DoubleSide]: DoubleSide,
};
/** Does `v` carry three's type flag, or the field, `name`? */
const flagged = (v: object, name: string): boolean => Boolean(Reflect.get(v, name));
const isMesh = (o: threeTypes.Object3D): o is Mesh => flagged(o, 'isMesh');
const isInstanced = (o: threeTypes.Object3D): o is InstancedMesh => flagged(o, 'isInstancedMesh');
const isSkinned = (o: threeTypes.Object3D): o is SkinnedMesh => flagged(o, 'isSkinnedMesh');
const isLight = (o: threeTypes.Object3D): o is threeTypes.Light => flagged(o, 'isLight');
const isPointLight = (o: threeTypes.Object3D): o is threeTypes.PointLight => flagged(o, 'isPointLight');
/** The kind of depth pass a light draws: a point light's is `distance`. */
type DepthKind = 'depth' | 'distance';
type DepthMaterial = MeshDepthMaterial | MeshDistanceMaterial;
/** The depth materials `depthCasters` made for a renderer, by the state that keys their program: made once, kept while the renderer lives (a disposed one would free its program). */
const depthMade = new WeakMap<threeTypes.WebGLRenderer, Map<string, DepthMaterial>>();

/** What a depth material is made with, and the state that keys its program. */
interface DepthKey {
  kind: DepthKind;
  side: threeTypes.Side;
  test: number;
  state: string;
}

/** The visible lights of `scene` and of `root` (an object about to join it), and the kinds of depth pass the casting ones draw. */
export function shadowLights(
  scene: threeTypes.Object3D,
  root: threeTypes.Object3D,
): { lights: Set<threeTypes.Light>; kinds: Set<DepthKind> } {
  const lights = new Set<threeTypes.Light>(),
    kinds = new Set<DepthKind>();
  for (const tree of root === scene ? [scene] : [scene, root]) {
    tree.traverseVisible((o) => {
      if (!isLight(o)) {
        return;
      }
      lights.add(o);
      if (o.castShadow) {
        kinds.add(isPointLight(o) ? 'distance' : 'depth');
      }
    });
  }
  return { lights, kinds };
}

/** What the geometry and the object make of the program's key: the instances, the skin, the normals, the morph targets. */
function shapeKey(m: Mesh): string {
  const g = m.geometry,
    mp = g.morphAttributes;
  return [
    isInstanced(m),
    flagged(m, 'instanceColor'),
    isSkinned(m),
    Boolean(g.attributes['normal']),
    Boolean(mp.position),
    Boolean(mp.normal),
    Boolean(mp.color),
    (mp.position ?? mp.normal ?? mp.color)?.length ?? 0,
  ].join(',');
}

/** The key of the depth material three would draw `mat` with in a pass of `kind`. */
function depthKey(kind: DepthKind, mat: Casting, vsm: boolean): DepthKey {
  const side = mat.shadowSide ?? (vsm ? mat.side : SHADOW_SIDE[mat.side]),
    test = mat.alphaToCoverage ? 0.5 : mat.alphaTest;
  const state = [
    kind,
    side,
    mat.map?.channel ?? '-',
    mat.alphaMap?.channel ?? '-',
    mat.displacementMap?.channel ?? '-',
    test > 0,
  ].join(',');
  return { kind, side, test, state };
}

/** The pool's depth material for a key (made once), set as three sets it before it draws `mat` with it. */
function depthMaterial(
  pool: Map<string, DepthMaterial>,
  mat: Casting,
  { kind, side, test, state }: DepthKey,
): DepthMaterial {
  let dm = pool.get(state);
  if (!dm) {
    pool.set(state, (dm = kind === 'depth' ? new MeshDepthMaterial() : new MeshDistanceMaterial()));
  }
  return Object.assign(dm, {
    side,
    map: mat.map ?? null,
    alphaMap: mat.alphaMap ?? null,
    alphaTest: test,
    displacementMap: mat.displacementMap ?? null,
  });
}

/** A mesh that draws `m`'s geometry with `dm`, instanced or skinned as `m` is. */
function casterOf(m: Mesh, dm: DepthMaterial): Mesh {
  if (isInstanced(m)) {
    return Object.assign(new InstancedMesh(m.geometry, dm, 1), { instanceColor: m.instanceColor });
  }
  return isSkinned(m) ? new SkinnedMesh(m.geometry, dm) : new Mesh(m.geometry, dm);
}

/** One mesh for each kind of caster under `root` in each kind of pass, and the depth materials those meshes draw with. */
export function depthCasters(
  r: threeTypes.WebGLRenderer,
  root: threeTypes.Object3D,
  kinds: ReadonlySet<DepthKind>,
): { meshes: Mesh[]; held: Set<DepthMaterial> } {
  const vsm = r.shadowMap.type === VSMShadowMap;
  const pool = depthMade.get(r) ?? new Map<string, DepthMaterial>();
  depthMade.set(r, pool);
  const meshes: Mesh[] = [],
    seen = new Set<string>(),
    held = new Set<DepthMaterial>();
  const add = (m: Mesh, mat: Casting, shape: string) => {
    for (const kind of kinds) {
      const key = depthKey(kind, mat, vsm);
      if (!seen.has(key.state + shape)) {
        seen.add(key.state + shape);
        const dm = depthMaterial(pool, mat, key);
        held.add(dm);
        meshes.push(casterOf(m, dm));
      }
    }
  };
  // (the hidden casters count too, as in `startPrograms`: the die under its lid)
  root.traverse((m) => {
    if (!isMesh(m) || !(m.castShadow || (vsm && m.receiveShadow))) {
      return;
    }
    const shape = shapeKey(m);
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
      if (mat.visible) {
        add(m, mat, shape);
      }
    }
  });
  return { meshes, held };
}

/** Takes the textures off the kept depth materials: they would keep the images of a room that is gone. */
export function dropTextures(held: Iterable<DepthMaterial>): void {
  for (const dm of held) {
    dm.map = null;
    dm.alphaMap = null;
    dm.displacementMap = null;
  }
}
