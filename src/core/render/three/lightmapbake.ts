// A bake as the game loads it: the manifest, the lightmaps (KTX2 or PNG) and the receivers' UVs; and which sun frames an hour takes
// (`lightmapmix.ts` re-exports these).
import { NearestFilter, NoColorSpace, Texture } from 'three';
import type * as threeTypes from 'three';
import { ktx2Loader } from './baked';
import { shareTex } from './geometry';

/** The two key frames round `hour` (`hours` rising) and each one's share; outside them, the nearest alone. */
export function keyFrames(hour: number, hours: readonly number[]): [number, number][] {
  const [first] = hours;
  if (first === undefined) {
    return [];
  }
  if (hour <= first) {
    return [[first, 1]];
  }
  let a = first;
  for (const b of hours) {
    if (hour <= b) {
      const f = (hour - a) / (b - a);
      return [
        [a, 1 - f],
        [b, f],
      ];
    }
    a = b;
  }
  return [[a, 1]];
}

/**
 * A light group's lightmap: its file, the scale its RGBM decodes by, a lamp group's baked lead intensity, a sun frame's hour. `ktx2` names the
 * same map as a KTX2 file (`tools/bake/lightmaps.mjs`): the game loads that one when it can, and the PNG when it cannot.
 */
interface BakeGroup {
  id: string;
  kind: 'lamp' | 'sky' | 'city' | 'sun';
  file: string;
  ktx2?: string;
  scale: number;
  lead?: number;
  hour?: number;
}

/** A receiver: its hash, its corners (three a triangle, unindexed) and where its UVs start in `meshes.bin` (in corners). */
export interface BakeMesh {
  name: string;
  hash: string;
  corners: number;
  offset: number;
}

/**
 * A lamp group's direct light on the receivers, for when the lamp cap takes its lights out of the scene: one channel of the file `map`
 * (`BakeManifest.direct.files`), the square root of the light over `scale`; `colour` gives it its hue; `lead` as a `BakeGroup`'s.
 */
interface BakeDirect {
  id: string;
  map: number;
  channel: number;
  scale: number;
  colour: [number, number, number];
  lead: number;
}

/** `manifest.json` (`tools/bake/bake.mjs`): the atlas's size, the groups, the sun frames with no light (`dark`), the receivers. */
export interface BakeManifest {
  version: number;
  encoding: string;
  width: number;
  height: number;
  texelsPerMetre: number;
  samples: number;
  groups: BakeGroup[];
  dark: string[];
  meshes: BakeMesh[];
  direct?: { files: string[]; groups: BakeDirect[] };
  /** `meshes.bin` gzipped (a third of the size; the game unzips it as it reads it), when the bake has it: `meshes.packed`. */
  uvs?: string;
}

/**
 * A bake as loaded: the manifest, each group's lightmap (RGBM, unflipped: row 0 is the atlas's top), the receivers' UVs (two Uint16 a corner),
 * and the capped lamps' direct light once asked for (`loadDirect`).
 */
export interface Bake {
  manifest: BakeManifest;
  maps: Map<string, Texture>;
  uvs: Uint16Array;
  direct?: Texture[];
}

/** The file at `url`; throws when the server does not give it. */
async function fetchFile(url: string): Promise<Response> {
  const r = await fetch(url);
  if (!r.ok) {
    throw new Error(`${url}: ${r.status}`);
  }
  return r;
}

/** A lightmap file as the bytes it holds: the alpha is not a coverage and the values are not colours. */
async function dataTexture(url: string): Promise<Texture> {
  const r = await fetchFile(url),
    blob = await r.blob();
  const t = new Texture(await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }));
  t.flipY = false;
  t.generateMipmaps = false;
  t.magFilter = NearestFilter;
  t.minFilter = NearestFilter;
  t.colorSpace = NoColorSpace;
  t.needsUpdate = true;
  return shareTex(t);
}

const directLoads = new WeakMap<Bake, Promise<void>>();

async function readDirect(base: string, bake: Bake, files: readonly string[]): Promise<void> {
  bake.direct = await Promise.all(files.map(async (f) => dataTexture(base + f)));
}

/**
 * Loads the capped lamps' direct light of `bake` (from `base`, as `loadBake`), once: only a graphics setting with a lamp cap needs it. A bake
 * with none stays as it is.
 */
export async function loadDirect(base: string, bake: Bake): Promise<void> {
  const d = bake.manifest.direct;
  if (!d || bake.direct) {
    return;
  }
  const load = directLoads.get(bake) ?? readDirect(base, bake, d.files);
  directLoads.set(bake, load);
  await load;
}

/**
 * The groups' maps from their KTX2 files: one byte a texel on the GPU where the PNG's is four (a quarter of the memory), and about half the
 * file. The bytes are RGBM as in the PNG: no sRGB, no mips, nearest.
 */
async function ktx2Maps(
  base: string,
  groups: readonly BakeGroup[],
  renderer: threeTypes.WebGLRenderer,
): Promise<[string, Texture][]> {
  const l = await ktx2Loader(renderer);
  try {
    return await Promise.all(
      groups.map(async (g): Promise<[string, Texture]> => {
        const t = await l.loadAsync(base + (g.ktx2 ?? ''));
        t.generateMipmaps = false;
        t.magFilter = NearestFilter;
        t.minFilter = NearestFilter;
        t.colorSpace = NoColorSpace;
        return [g.id, shareTex(t)];
      }),
    );
  } finally {
    l.dispose();
  }
}

/** The groups' maps from their PNGs (the bytes as they are: the alpha is RGBM's multiplier). */
async function pngMaps(base: string, groups: readonly BakeGroup[]): Promise<[string, Texture][]> {
  return Promise.all(groups.map(async (g): Promise<[string, Texture]> => [g.id, await dataTexture(base + g.file)]));
}

/** The groups' maps: from the KTX2 files when there is a `renderer` and every group has one, else (or when one fails) from the PNGs. */
async function loadMaps(
  base: string,
  groups: readonly BakeGroup[],
  renderer?: threeTypes.WebGLRenderer,
): Promise<[string, Texture][]> {
  if (!renderer || !groups.every((g) => g.ktx2 !== undefined && g.ktx2 !== '')) {
    return pngMaps(base, groups);
  }
  try {
    return await ktx2Maps(base, groups, renderer);
  } catch {
    return pngMaps(base, groups);
  }
}

/** The receivers' UVs from the plain `meshes.bin`. */
async function plainUvs(base: string): Promise<Uint16Array> {
  const r = await fetchFile(`${base}meshes.bin`);
  return new Uint16Array(await r.arrayBuffer());
}

/** The same from `file`, gzipped or not, which must hold two values for each corner up to the last receiver's end. */
async function packedUvs(base: string, file: string, meshes: readonly BakeMesh[]): Promise<Uint16Array> {
  let corners = 0;
  for (const m of meshes) {
    corners = Math.max(corners, m.offset + m.corners);
  }
  const bytes = 4 * corners;
  const r = await fetchFile(base + file);
  let b = await r.arrayBuffer();
  const h = new Uint8Array(b, 0, Math.min(3, b.byteLength));
  if (h[0] === 0x1f && h[1] === 0x8b && h[2] === 8) {
    const unzipped = new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'));
    b = await new Response(unzipped).arrayBuffer();
  }
  if (b.byteLength !== bytes) {
    throw new Error(`${base}${file}: ${b.byteLength} bytes, not ${bytes}`);
  }
  return new Uint16Array(b);
}

/**
 * The receivers' UVs. What the packed file holds decides, not the headers: a server may send the gzip as it is, or as a `Content-Encoding` the
 * browser has undone already, or gzip it a second time. A browser with no `DecompressionStream`, a file that is no gzip or is not the size the
 * receivers say reads the plain `meshes.bin`.
 */
async function loadUvs(base: string, { uvs, meshes }: BakeManifest): Promise<Uint16Array> {
  if (uvs === undefined || uvs === '' || typeof DecompressionStream === 'undefined') {
    return plainUvs(base);
  }
  try {
    return await packedUvs(base, uvs, meshes);
  } catch {
    return plainUvs(base);
  }
}

/** Is it a manifest in the format this game reads (the rest of it is as the bake tool writes it). */
const readable = (json: unknown): json is BakeManifest =>
  typeof json === 'object' &&
  json !== null &&
  'version' in json &&
  json.version === 1 &&
  'encoding' in json &&
  json.encoding === 'rgbm-sqrt';

/** The format a manifest that cannot be read says it has. */
const formatOf = (json: unknown): { version?: unknown; encoding?: unknown } =>
  typeof json === 'object' && json !== null ? json : {};

async function loadManifest(base: string): Promise<BakeManifest> {
  const r = await fetchFile(`${base}manifest.json`);
  const json: unknown = await r.json();
  if (!readable(json)) {
    const { version, encoding } = formatOf(json);
    throw new Error(`${base}: a bake this game cannot read (${String(version)}, ${String(encoding)})`);
  }
  return json;
}

/**
 * Loads the bake under `base` (a URL ending in `/`). With a `renderer` and a KTX2 file for every group, the maps come from those; a file that
 * fails to load or to transcode sends all of them to the PNGs.
 */
export async function loadBake(base: string, renderer?: threeTypes.WebGLRenderer): Promise<Bake> {
  const manifest = await loadManifest(base);
  const uvs = loadUvs(base, manifest),
    maps = loadMaps(base, manifest.groups, renderer);
  return { manifest, uvs: await uvs, maps: new Map(await maps) };
}
