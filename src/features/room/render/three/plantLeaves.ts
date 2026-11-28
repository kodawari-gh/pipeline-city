// The plants' leaves (`plants3d.ts`): the blade, its painted face and relief, its materials and its placing.
import { BufferGeometry, DoubleSide, Float32BufferAttribute, Matrix4, Mesh, Vector3 } from 'three';
import type * as threeTypes from 'three';
import { paint, place, shareTex } from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { relief } from './furniture/textures';

/** A leaf's half width (a share of its full half width) at u, from its base (0) to its tip (1). */
const OUTLINE = {
  /** the fiddle-leaf fig: a wedge at the base, widest past the middle, a waist below that, a broad round tip */
  fig: (u: number) =>
    Math.max(0, Math.sin(Math.PI * u * u)) ** 0.55 * (1 - 0.12 * Math.exp(-(((u - 0.42) / 0.1) ** 2))),
  /** pothos: a heart, wide at its lobes, to a pointed tip */
  heart: (u: number) => Math.sin(Math.PI * (0.22 + 0.78 * u)) ** 0.9,
  /** a succulent's or an aloe's fleshy blade: wide at its base, to a point */
  lance: (u: number) => (1 - u) ** 0.9 * Math.min(1, 0.55 + u * 3),
} as const;
type LeafShape = keyof typeof OUTLINE;

/**
 * A leaf blade `len` long (+y from its base at the origin) and `wid` across (x), its face to +z: the halves rise off the midrib by `fold` (a
 * share of the half width), the blade curls toward its face by `curl` (a share of its length) and its edge waves by `wave`. A heart's lobes
 * sweep back past its base. u runs across the blade, v from its base to its tip (the texture's veins follow).
 */
export function leafBlade(
  shape: LeafShape,
  [len, wid]: readonly [number, number],
  o: { fold?: number; curl?: number; wave?: number; nu?: number; nv?: number } = {},
): BufferGeometry {
  const { nu = 10, nv = 6, fold = 0.25, curl = 0.12, wave = 0 } = o,
    f = OUTLINE[shape];
  const pos: number[] = [],
    uv: number[] = [],
    idx: number[] = [];
  for (let i = 0; i <= nu; i++) {
    const u = i / nu,
      half = (f(u) * wid) / 2;
    for (let j = 0; j <= nv; j++) {
      const v = (j / nv) * 2 - 1,
        a = Math.abs(v);
      const y = u * len - (shape === 'heart' ? 0.14 * len * a * a * (1 - u) ** 3 : 0);
      const z = fold * a ** 1.3 * half + curl * len * u * u + wave * half * 0.18 * Math.sin(u * 13 + v * 2) * a * a;
      pos.push(v * half, y, z);
      uv.push((v + 1) / 2, u);
      if (i && j) {
        const k = i * (nv + 1) + j;
        idx.push(k - nv - 2, k - nv - 1, k, k - nv - 2, k, k - 1);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** How deep a leaf's veins sink into its blade (`relief`, in the texture's texels): a faint relief that only a grazing light picks out. */
const VEIN_DEPTH = 2;

/** A leaf's midrib and its side veins curving to the edge, in `col`: the side veins at `side` opacity, the midrib at `mid`. */
function ribs(
  c: CanvasRenderingContext2D,
  [w, h]: readonly [number, number],
  o: { col: string; veins: number; side: number; mid: number },
): void {
  c.strokeStyle = o.col;
  c.fillStyle = o.col;
  c.lineCap = 'round';
  c.lineWidth = 2;
  c.globalAlpha = o.side;
  for (let k = 1; k <= o.veins; k++) {
    const y = h - (k / (o.veins + 1)) * h * 0.95;
    for (const s of [-1, 1]) {
      c.beginPath();
      c.moveTo(w / 2, y);
      c.quadraticCurveTo(w / 2 + s * w * 0.25, y - h * 0.02, w / 2 + s * w * 0.5, y - h * 0.09);
      c.stroke();
    }
  }
  c.globalAlpha = o.mid;
  c.beginPath();
  c.moveTo(w / 2 - 3, h);
  c.lineTo(w / 2 + 3, h);
  c.lineTo(w / 2 + 0.5, 0);
  c.lineTo(w / 2 - 0.5, 0);
  c.closePath();
  c.fill();
  c.globalAlpha = 1;
}

interface LeafSheets {
  map: threeTypes.Texture | null;
  normalMap: threeTypes.Texture | null;
}

/** A cached leaf's two sheets: they stay with the cache (`shareTex`). */
export const sharedLeaf = (l: LeafSheets): LeafSheets => {
  shareTex(l.map);
  shareTex(l.normalMap);
  return l;
};

/**
 * A leaf's painted face (the canvas's top is its tip) and its relief: the ground, its midrib and side veins a shade toward `vein` (a small change
 * of colour, not a drawn line), `extra` on top; the veins sunk into the blade in the normal map.
 */
export function leafTex(
  ground: string,
  vein: string,
  o: { veins: number; extra?: (c: CanvasRenderingContext2D, w: number, h: number) => void },
): LeafSheets {
  const { veins, extra } = o;
  const map = paint({ w: 128, h: 256 }, (c, w, h) => {
    c.fillStyle = ground;
    c.fillRect(0, 0, w, h);
    // a soft sheen down the middle of each half, the edge a little darker
    const g = c.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, 'rgba(0,0,0,0.16)');
    g.addColorStop(0.28, 'rgba(255,255,255,0.06)');
    g.addColorStop(0.5, 'rgba(0,0,0,0)');
    g.addColorStop(0.72, 'rgba(255,255,255,0.06)');
    g.addColorStop(1, 'rgba(0,0,0,0.16)');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    ribs(c, [w, h], { col: vein, veins, side: 0.12, mid: 0.25 });
    extra?.(c, w, h);
  });
  const height = paint({ w: 128, h: 256 }, (c, w, h) => {
    c.fillStyle = '#808080';
    c.fillRect(0, 0, w, h);
    ribs(c, [w, h], { col: '#000000', veins, side: 0.45, mid: 0.6 });
  });
  return { map, normalMap: relief(height, VEIN_DEPTH) };
}

/** The leaves' three tints over one leaf map: fresh, pale, dusty. */
export const LEAF_TINTS = [0xff_ff_ff, 0xd7_e4_c9, 0xae_bb_9f] as const;
/** Three tones of one leaf material (light, mid, deep): the leaves of a plant take turns. */
export function leafMats(tex: LeafSheets, roughness: number): threeTypes.Material[] {
  return LEAF_TINTS.map((c) => mat(c, { ...tex, roughness, side: DoubleSide }));
}

/** A leaf from base point `at` along `dir`, its face turned toward `face` (and rolled about its midrib by `roll`). */
export function aimed(
  geo: BufferGeometry,
  m: threeTypes.Material,
  o: { at: Vector3; dir: Vector3; face: Vector3; roll?: number },
): Mesh {
  const { at, dir, face, roll = 0 } = o;
  const y = dir.clone().normalize();
  let z = face.clone().addScaledVector(y, -face.dot(y));
  if (z.lengthSq() < 1e-6) {
    z = new Vector3(0, 0, 1).addScaledVector(y, -y.z);
  }
  z.normalize();
  const x = new Vector3().crossVectors(y, z),
    zr = z.clone().multiplyScalar(Math.cos(roll)).addScaledVector(x, Math.sin(roll)),
    xr = new Vector3().crossVectors(y, zr);
  const leaf = place(new Mesh(geo, m));
  leaf.applyMatrix4(new Matrix4().makeBasis(xr, y, zr).setPosition(at));
  return leaf;
}
