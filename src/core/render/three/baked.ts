// Baked textures (docs/render/three.md "Textures"): the painted maps that never change, stored as KTX2 in `public/tex/` by
// `npm run bake:tex` (tools/bake/textures.mjs). They stay compressed on the GPU: a quarter to an eighth of the RGBA8 size. The boot loads the
// set before the first build (`loadBaked`); a painter asks for its key (`bakedTex`) and paints its canvas only when the key is not there
// (no file, a load that failed, a test with no DOM, `?nobaked`). So the canvas painters stay the source: the bake runs them.
import type { Texture, WebGLRenderer } from 'three';
import type * as ktxTypes from 'three/addons/loaders/KTX2Loader.js';
import { anisotropy } from './geometry';
import { BASIS_PATH } from './gltf';

/** Where the set is served from. */
const BAKED_URL = `${import.meta.env.BASE_URL}tex/`;
/** `manifest.json`: the keys of the set; `<key>.ktx2` is the file of each. */
export interface BakedManifest {
  keys: string[];
}

const BAKED = new Map<string, Texture>();
let loading: Promise<void> | null = null;

/** The baked texture of a key, or null: the caller then paints its canvas. The texture is shared, so clone it for an own repeat. */
export function bakedTex(key: string): Texture | null {
  const t = BAKED.get(key) ?? null;
  if (t) {
    t.anisotropy = anisotropy();
  }
  return t;
}

/** A KTX2 loader for this renderer's GPU (the formats it can take). The caller disposes it when its files are in: that ends its transcoder threads. */
export async function ktx2Loader(renderer: WebGLRenderer): Promise<ktxTypes.KTX2Loader> {
  const { KTX2Loader } = await import('three/addons/loaders/KTX2Loader.js');
  return new KTX2Loader().setTranscoderPath(BASIS_PATH).detectSupport(renderer);
}

const isManifest = (m: unknown): m is BakedManifest =>
  typeof m === 'object' &&
  m !== null &&
  'keys' in m &&
  Array.isArray(m.keys) &&
  m.keys.every((k: unknown) => typeof k === 'string');

async function loadKey(l: ktxTypes.KTX2Loader, k: string): Promise<void> {
  try {
    const t = await l.loadAsync(`${BAKED_URL}${k}.ktx2`);
    t.name = `baked:${k}`;
    BAKED.set(k, t);
  } catch {
    // the key stays absent: its painter paints
  }
}

async function loadSet(renderer: WebGLRenderer): Promise<void> {
  if (new URLSearchParams(location.search).has('nobaked')) {
    return;
  }
  const res = await fetch(`${BAKED_URL}manifest.json`);
  if (!res.ok) {
    return;
  }
  const manifest: unknown = await res.json();
  if (!isManifest(manifest)) {
    return;
  }
  const l = await ktx2Loader(renderer);
  // (the transcoder first, before the 20 files: the last map then stands 0.15 to 0.35 s after the loader, in place of 0.43 to 0.53 s)
  await l.init();
  await Promise.all(manifest.keys.map(async (k) => loadKey(l, k)));
  l.dispose();
}

async function tryLoadSet(renderer: WebGLRenderer): Promise<void> {
  try {
    await loadSet(renderer);
  } catch {
    // no set: every painter paints
  }
}

/**
 * Load the set, once a page. It never fails: a key that did not load is absent, and its painter paints. Call it with the first renderer,
 * and wait for it before the first build. `?nobaked` skips it (the painted look, to compare).
 */
export async function loadBaked(renderer: WebGLRenderer): Promise<void> {
  return (loading ??= tryLoadSet(renderer));
}
