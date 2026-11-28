// The case kit's painted sheets (casekit3d.ts), painted once and shared by every rebuild, and the perforated sheets made of them.
import { DoubleSide, Group, Mesh, PlaneGeometry, RepeatWrapping } from 'three';
import type * as threeTypes from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { bakedTex } from '@/core/render/three/baked';
import { sheetCut } from '@/core/render/three/detail';
import { paintLow, shareTex } from '@/core/render/three/geometry';
import type * as geometryTypes from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { decal } from './slabs';

const TEX = new Map<string, threeTypes.Texture | null>();
// oxlint-disable-next-line eslint/max-params -- the kit's call shape: its tests and many part files give these positionally
export function tex(
  key: string,
  w: number,
  h: number,
  draw: (c: CanvasRenderingContext2D, w: number, h: number) => void,
): threeTypes.Texture | null {
  // (a big sheet is half size at Low and has its own cache entry: a switch back to High paints the full one)
  const cut = sheetCut(w, h),
    id = cut < 1 ? `${key}@low` : key;
  const cached = TEX.get(id);
  if (cached !== undefined) {
    return cached;
  }
  // (a baked sheet, `part-<key>` in `public/tex/`, stands for the canvas: `brushed` and `grain`)
  let t: threeTypes.Texture | null = bakedTex(`part-${key}`);
  if (t) {
    t.wrapS = RepeatWrapping;
    t.wrapT = RepeatWrapping;
  } else {
    t = paintLow({ w, h, repeat: [1, 1] }, draw);
  }
  TEX.set(id, shareTex(t));
  return t;
}

/** A copy of a shared sheet repeated `rx` by `ry` times (the copy shares the picture). */
export function tiled(t: threeTypes.Texture | null, rx: number, ry: number): threeTypes.Texture | null {
  if (!t) {
    return null;
  }
  const c = t.clone();
  c.needsUpdate = true;
  c.repeat.set(rx, ry);
  return c;
}

type Perf = 'round' | 'hex' | 'mesh' | 'slot';

type Centres = readonly (readonly [number, number])[];

/** Round holes in staggered rows. */
function roundHoles(c: CanvasRenderingContext2D): void {
  const centres: Centres = [
    [64, 55],
    [0, 166],
    [128, 166],
  ];
  for (const [x, y] of centres) {
    c.beginPath();
    c.arc(x, y, 25, 0, Math.PI * 2);
    c.fill();
  }
}

/** A honeycomb. */
function hexHoles(c: CanvasRenderingContext2D): void {
  const s = 128 / Math.sqrt(3),
    hs = s - 17;
  const centres: Centres = [
    [64, s * 0.5],
    [0, s * 2],
    [128, s * 2],
    [64, s * 3.5],
  ];
  for (const [x, y] of centres) {
    c.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = Math.PI / 6 + (i * Math.PI) / 3;
      c.lineTo(x + Math.cos(a) * hs, y + Math.sin(a) * hs);
    }
    c.fill();
  }
}

/** A long slot. */
function slotHoles(c: CanvasRenderingContext2D): void {
  c.beginPath();
  c.roundRect(40, 10, 48, 108, 24);
  c.fill();
}

/** A diamond mesh. */
function meshHoles(c: CanvasRenderingContext2D): void {
  const centres: Centres = [
    [64, 64],
    [0, 0],
    [128, 0],
    [0, 128],
    [128, 128],
  ];
  for (const [x, y] of centres) {
    c.beginPath();
    c.moveTo(x, y - 52);
    c.lineTo(x + 52, y);
    c.lineTo(x, y + 52);
    c.lineTo(x - 52, y);
    c.fill();
  }
}

const HOLES: Record<Perf, (c: CanvasRenderingContext2D) => void> = {
  round: roundHoles,
  hex: hexHoles,
  slot: slotHoles,
  mesh: meshHoles,
};

/** Whether a kind's sheet is square (the others are taller than wide, for their staggered rows). */
const square = (kind: Perf): boolean => kind === 'mesh' || kind === 'slot';

/** A sheet with holes cut through it (white, so the material tints it): round holes in staggered rows, a honeycomb, a diamond mesh or long slots. */
export function perforation(kind: Perf): threeTypes.Texture | null {
  return tex(`perf-${kind}`, 128, square(kind) ? 128 : 222, (c, w, h) => {
    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, w, h);
    c.globalCompositeOperation = 'destination-out';
    c.fillStyle = '#000';
    HOLES[kind](c);
  });
}

/** The finish of a perforated sheet: its metalness and roughness. */
export interface PerfLook {
  metal?: number;
  rough?: number;
}

/** The material of a perforated sheet over a face `w` by `h` units, `pitch` units per hole. */
// oxlint-disable-next-line eslint/max-params -- the kit's call shape: part files give these positionally
export function perfMat(
  kind: Perf,
  w: number,
  h: number,
  pitch: number,
  tone: number,
  o: PerfLook & { inside?: boolean } = {},
): threeTypes.Material {
  const t = tiled(perforation(kind), w / pitch, h / (pitch * (square(kind) ? 1 : 1.73)));
  const inside = o.inside === true;
  // The holes are alpha-tested. A hard cut on mip-averaged alpha shimmers when the view moves: the coverage mask (the scene is multisampled) smooths it.
  // The sheet is pulled forward in depth, so the dark backing a few units behind it never wins a pixel at a far zoom (the hole flicker).
  // Once a hole is smaller than a few pixels no filter can draw it steadily: the sheet fades to a solid, darker average (the holes' mean look).
  // (a thin sheet: over a real opening it shows from inside the case too)
  // (`inside`: a sheet in the case, behind the door. The factor scales the pull by the face's depth slope, which has no bound on a face seen
  // edge-on: a tray's floor, looked at from just under it, came forward through the shut door as a dark line. Such a sheet takes a fixed pull.)
  const m = mat(tone, {
    map: t,
    alphaTest: 0.5,
    alphaToCoverage: true,
    side: DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: inside ? 0 : -2,
    polygonOffsetUnits: inside ? -8 : -2,
    metalness: o.metal ?? 0.3,
    roughness: o.rough ?? 0.5,
  });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <map_fragment>',
      `#include <map_fragment>
      #ifdef USE_MAP
      { float tpp = max(length(dFdx(vMapUv * vec2(128.0))), length(dFdy(vMapUv * vec2(128.0))));
        float far = smoothstep(2.5, 9.0, tpp);
        diffuseColor.a = mix(diffuseColor.a, 1.0, far);
        diffuseColor.rgb *= mix(1.0, 0.55, far); }
      #endif`,
    );
  };
  m.customProgramCacheKey = () => 'perf-fade';
  return m;
}

const backingM = () => mat(0x05_06_08, { roughness: 0.9 });

/** A perforated plate over `r` at depth `z` on a dark backing (the holes show the dark), `pitch` units per hole. */
export function perforated(
  g: threeTypes.Group,
  r: geometryTypes.RectLike,
  o: PerfLook & { z: number; kind: Perf; pitch: number; tone: number },
): void {
  const { z, kind, pitch, tone, ...look } = o;
  g.add(decal(r, z, backingM()));
  g.add(decal(r, z + 5, perfMat(kind, r.w, r.h, pitch, tone, look)));
}

/** A window of a flat run: `[x0, x1, z0, z1, top?]`. */
export type FlatRect = [number, number, number, number, number?];

/** One window of a flat run at its height (`level.top` unless it gives its own) plus `level.lift`, its UVs scaled to the first window's pitch. */
function flatWindow(
  [x0, x1, z0, z1, own]: FlatRect,
  tile: { w: number; h: number },
  level: { top: number; lift: number },
): threeTypes.BufferGeometry {
  const p = new PlaneGeometry(x1 - x0, z1 - z0),
    uv = p.getAttribute('uv');
  // the material tiles the first window's size: scale the others' UVs to the same pitch
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, (uv.getX(i) * (x1 - x0)) / tile.w, (uv.getY(i) * (z1 - z0)) / tile.h);
  }
  p.rotateX(-Math.PI / 2);
  p.translate((x0 + x1) / 2, (own ?? level.top) + level.lift, (z0 + z1) / 2);
  return p;
}

/**
 * Many flat windows (`[x0, x1, z0, z1, top?]`, any sizes, each at world height `top` unless it gives its own): one backing mesh and one
 * perforated mesh for the whole run (merged geometry, one material; each window's UVs keep the hole pitch), so a run costs two draws.
 */
// oxlint-disable-next-line eslint/max-params -- the kit's call shape: part files give these positionally
export function perforatedFlatRun(
  top: number,
  rects: FlatRect[],
  kind: Perf,
  pitch: number,
  tone: number,
  o: PerfLook = {},
): threeTypes.Group {
  const g = new Group();
  const [first] = rects;
  if (!first) {
    return g;
  }
  const w = first[1] - first[0],
    h = first[3] - first[2];
  const geo = (lift: number): threeTypes.BufferGeometry => {
    const windows = rects.map((r) => flatWindow(r, { w, h }, { top, lift }));
    return mergeGeometries(windows, false);
  };
  const back = new Mesh(geo(3), backingM());
  const sheetM = perfMat(kind, w, h, pitch, tone, { ...o, inside: true });
  const perf = new Mesh(geo(5), sheetM);
  back.receiveShadow = true;
  perf.receiveShadow = true;
  g.add(back, perf);
  return g;
}
