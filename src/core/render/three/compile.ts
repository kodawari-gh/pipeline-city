// The shader programs, linked without holding the page (docs/render/load.md). On ANGLE D3D11 a lit program of the room takes about a second
// to link; drawn before it is linked, it holds the frame, and the page, until it is. `startPrograms` starts the programs a scene needs, and the
// driver links them on its own threads (KHR_parallel_shader_compile); the page draws on (the boot screen, the last picture) and asks
// `linked` each frame, or `whenLinked` waits (linkwait.ts). Without the extension every program is ready at once and links at its first draw,
// as before.
import { HalfFloatType, Material, Mesh, OrthographicCamera, PlaneGeometry, Scene, WebGLRenderTarget } from 'three';
import type * as threeTypes from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { depthCasters, dropTextures, shadowLights } from './depthcasters';
import { materialsOf } from './nodes';

/** A program as three keeps it: `isReady` asks the driver whether its link has ended, without waiting; `getUniforms` is its first use (`prime`). */
export interface Program {
  isReady: () => boolean;
  getUniforms?: () => unknown;
}

/**
 * Has its link ended, or is the program gone? Three sets a destroyed program's `program` to undefined (its material was disposed while it
 * linked: a machine built again, a Lambert of Low dropped). The driver never calls such a program ready, so a wait on it would not end.
 */
export const gone = (p: Program): boolean => 'program' in p && p.program === undefined;
export const programDone = (p: Program): boolean => gone(p) || p.isReady();

/** Are they all linked (or gone)? */
export const linked = (programs: readonly Program[]): boolean => programs.every((p) => programDone(p));

const isMaterial = (m: unknown): m is threeTypes.Material => m instanceof Material;

const isProgram = (p: unknown): p is Program =>
  typeof p === 'object' &&
  p !== null &&
  'isReady' in p &&
  typeof p.isReady === 'function' &&
  (!('getUniforms' in p) || p.getUniforms === undefined || typeof p.getUniforms === 'function');

/** Every program a material has made, from what the renderer keeps of it (`properties.get`). */
function madePrograms(props: unknown): Program[] {
  if (typeof props !== 'object' || props === null || !('programs' in props) || !(props.programs instanceof Map)) {
    return [];
  }
  const made: unknown[] = [...props.programs.values()];
  return made.filter((p) => isProgram(p));
}

/** The program a material was last given, from the same. */
function currentProgram(props: unknown): Program | null {
  if (typeof props !== 'object' || props === null || !('currentProgram' in props)) {
    return null;
  }
  return isProgram(props.currentProgram) ? props.currentProgram : null;
}

/** The opaque materials of the meshes under `fades`: `fadeTree` makes them see-through, another program each. */
function opaqueUnder(fades: readonly threeTypes.Object3D[]): Set<threeTypes.Material> {
  const flip = new Set<threeTypes.Material>();
  for (const f of fades) {
    f.traverse((x) => {
      for (const m of materialsOf(x)) {
        if (!m.transparent) {
          flip.add(m);
        }
      }
    });
  }
  return flip;
}

/** What `startPrograms` takes besides the renderer and what it draws. */
interface StartOptions {
  cam: threeTypes.Camera;
  /** The scene whose lights light the root (default: the root). */
  scene?: Scene;
  fades?: readonly threeTypes.Object3D[];
  toCanvas?: boolean;
}

/**
 * Starts linking the programs `root` draws with, lit by `scene`'s lights (default `root`), and returns them. `root` is the scene, or an object
 * about to join it: then it must not be in the scene yet, or its lights count twice. The hidden parts count too (the die under its lid), and
 * the see-through variant of each opaque material under `fades` (`fadeTree` makes it transparent: another program). The programs are made for
 * a render target (linear, not tone mapped), as the frame draws into the scene's own (`post.ts`); `toCanvas`: for a frame that draws to the canvas
 * itself, with the renderer's tone mapping and colour space (the showcase viewer): the key of a program holds both, so the other kind is never used.
 * Set the lights as they will be drawn first: a light shown or hidden, or one that casts a shadow or stops, makes every lit program again.
 */
export function startPrograms(
  r: threeTypes.WebGLRenderer,
  root: threeTypes.Object3D,
  { cam, scene, fades = [], toCanvas = false }: StartOptions,
): Program[] {
  const flip = opaqueUnder(fades);
  const was = r.getRenderTarget(),
    rt = toCanvas ? null : new WebGLRenderTarget(1, 1, { type: HalfFloatType }),
    out = new Set<Program>();
  // (each variant a material has made: a see-through double-sided one makes two, its back and its front)
  const take = (mats: Set<threeTypes.Material>) => {
    for (const m of mats) {
      const props: unknown = r.properties.get(m);
      for (const q of madePrograms(props)) {
        out.add(q);
      }
      const current = currentProgram(props);
      if (current) {
        out.add(current);
      }
    }
  };
  r.setRenderTarget(rt);
  try {
    take(r.compile(root, cam, scene));
    if (flip.size > 0) {
      for (const m of flip) {
        m.transparent = true;
        m.needsUpdate = true;
      }
      take(r.compile(root, cam, scene));
    }
    return [...out];
  } finally {
    for (const m of flip) {
      m.transparent = false;
      m.needsUpdate = true;
    }
    r.setRenderTarget(was);
    rt?.dispose();
  }
}

/**
 * Starts linking the programs of passes that draw a quad (`Pass`): each material a pass holds, or its quad (`FullScreenQuad`), or an array of
 * its own holds (the bloom's blurs). Their defines must stand as they will be drawn (a pass that sets them as it draws is left out).
 */
export function startPassPrograms(r: threeTypes.WebGLRenderer, passes: readonly object[]): Program[] {
  const mats = new Set<threeTypes.Material>();
  const add = (v: unknown) => {
    if (isMaterial(v)) {
      mats.add(v);
    } else if (v instanceof FullScreenQuad && isMaterial(v.material)) {
      // (a pass may make its quad with no material: `new FullScreenQuad(null)`)
      mats.add(v.material);
    }
  };
  for (const p of passes) {
    for (const v of Object.values(p)) {
      const held: unknown[] = Array.isArray(v) ? v : [v];
      for (const one of held) {
        add(one);
      }
    }
  }
  // (no normals, as `FullScreenQuad`'s triangle has none: three makes another program for a geometry with them, and that one would be drawn unlinked)
  const quad = new Mesh(new PlaneGeometry(2, 2).deleteAttribute('normal')),
    cam = new OrthographicCamera(),
    out: Program[] = [];
  for (const m of mats) {
    quad.material = m;
    out.push(...startPrograms(r, quad, { cam }));
  }
  quad.geometry.dispose();
  return out;
}

/**
 * Starts linking the programs of the shadows' depth pass. three makes a depth material for each kind of caster when a light first draws its
 * shadow map, and `compile` does not: the first frame links them (6 in the room, 0.1 s). `depthCasters` makes the same materials in the same
 * state (`WebGLShadowMap.getDepthMaterial`: the side, the maps, the alpha test), and a mesh of each kind of caster under `root` (default the
 * scene) with the same geometry, instancing and skin; this compiles them: the programs are the ones the depth pass finds. The lights are the
 * scene's and `root`'s, as for `startPrograms` (their count is in every program's key). The depth pass is drawn with no fog (`_emptyScene`) and
 * into a render target: the programs are made so too, in a scene of their own that holds only the lights and these meshes.
 */
export function startShadowPrograms(
  r: threeTypes.WebGLRenderer,
  scene: threeTypes.Object3D,
  { cam, root = scene }: { cam: threeTypes.Camera; root?: threeTypes.Object3D },
): Program[] {
  if (!r.shadowMap.enabled) {
    return [];
  }
  const { lights, kinds } = shadowLights(scene, root);
  if (kinds.size === 0) {
    return [];
  }
  const { meshes, held } = depthCasters(r, root, kinds);
  if (meshes.length === 0) {
    return [];
  }
  // (the lights stay in their own trees: only this scene's list of children names them)
  const own = new Scene();
  own.children = [...lights, ...meshes];
  try {
    return startPrograms(r, own, { cam });
  } finally {
    dropTextures(held);
  }
}

/** The programs the materials under `root` have made so far (none is made here). */
function programsOf(r: threeTypes.WebGLRenderer, root: threeTypes.Object3D): Program[] {
  const out = new Set<Program>();
  root.traverse((x) => {
    for (const m of materialsOf(x)) {
      if (!r.properties.has(m)) {
        continue;
      }
      for (const q of madePrograms(r.properties.get(m))) {
        out.add(q);
      }
    }
  });
  return [...out];
}

/**
 * Calls `free` (which disposes the materials under `root`) once the programs they made have linked: now if they have. The browser asks the
 * driver about a program that still links, and a program deleted meanwhile logs `GL_INVALID_VALUE: glGetProgramiv` for each such ask (a preset
 * change that builds the room again, with a program of the old room not yet linked). `ms`: the time between two looks.
 */
export function freeWhenLinked(
  r: threeTypes.WebGLRenderer,
  root: threeTypes.Object3D,
  { free, ms = 100 }: { free: () => void; ms?: number },
): void {
  const programs = programsOf(r, root);
  const look = () => {
    if (linked(programs)) {
      free();
    } else {
      setTimeout(look, ms);
    }
  };
  look();
}
