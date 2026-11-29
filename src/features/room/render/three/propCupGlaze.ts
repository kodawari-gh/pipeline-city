// The tea cup's turned shape and its painted ash glaze (`propCup.ts`).
import { NoColorSpace, Vector2 } from 'three';
import { paint } from '@/core/render/three/geometry';

/** Where the glaze stops on the cup's outside (mm up from its foot) round it (`a`, radians): a wavy line, a few drips running lower. */
const DRIPS: readonly (readonly [number, number, number])[] = [
  [0.6, 0.09, 7],
  [1.9, 0.06, 5],
  [2.7, 0.11, 8.5],
  [4.1, 0.07, 4],
  [5.2, 0.1, 6.5],
];
function glazeEdge(a: number): number {
  let y = 19 + 1.6 * Math.sin(3 * a + 1) + 0.9 * Math.sin(7 * a + 0.4);
  for (const [at, w, len] of DRIPS) {
    const off = Math.sin(a - at),
      d = Math.atan2(off, Math.cos(a - at)) / w;
    if (Math.abs(d) < 1) {
      y -= len * Math.sqrt(1 - d * d);
    }
  }
  return y;
}

interface Profile {
  pts: Vector2[];
  /** the wall's first and last index (for the glaze map) */
  outer: readonly [number, number];
}

/**
 * The yunomi's side, a lathe profile in mm, at most `SEG.latheProfile` points: the foot (the recess's centre, the foot ring's edge and
 * corner), the wall turned up from it (its shoulder, the full belly, the top), the rim, the inside down to its floor. The points sit where
 * the curve bends and at the rim and the foot; the near-straight runs between them are dropped.
 */
export function cupProfile(): Profile {
  const pts = [
    [0, 3],
    [18.6, 2.2],
    [20.2, 0],
    [24.2, 2],
    [29.6, 9.6],
    [33.3, 22],
    [34.2, 46],
    [33.3, 77],
    [31.7, 78.8],
    [30.6, 77],
    [27.6, 17],
    [0, 10],
  ].map(([r, y]) => new Vector2(r, y));
  return { pts, outer: [4, 7] };
}

/** The glaze map's v at the height y on the wall: a point's index along the profile. */
function vAt({ pts, outer }: Profile, y: number): number {
  let [i] = outer;
  while (i < outer[1] && (pts[i + 1]?.y ?? Infinity) < y) {
    i++;
  }
  const a = pts[i] ?? new Vector2(),
    b = pts[Math.min(outer[1], i + 1)] ?? a,
    share = (y - a.y) / Math.max(1e-6, b.y - a.y);
  return (i + Math.min(1, Math.max(0, share))) / (pts.length - 1);
}

/** The canvas row of the height y, on a sheet `h` high. */
function rowAt(profile: Profile, y: number, h: number): number {
  return (1 - vAt(profile, y)) * h;
}

/** Each column round the cup: the bare clay under the glaze's edge, the pooled glaze over it. */
function columns(
  c: CanvasRenderingContext2D,
  profile: Profile,
  { w, h, rough }: { w: number; h: number; rough: boolean },
): void {
  for (let px = 0; px < w; px++) {
    const ye = glazeEdge(((px + 0.5) / w) * Math.PI * 2),
      top = rowAt(profile, ye, h);
    c.fillStyle = rough ? '#e6e6e6' : '#7b5237';
    c.fillRect(px, top, 1, h - top);
    // the pooled glaze over its edge: thick, blue-grey, a deeper line where it stopped
    const pool = rowAt(profile, ye + 4, h);
    const gr = c.createLinearGradient(0, pool, 0, top);
    gr.addColorStop(0, rough ? 'rgba(30,30,30,0)' : 'rgba(110,128,136,0)');
    gr.addColorStop(0.7, rough ? 'rgba(22,22,22,0.9)' : 'rgba(110,128,136,0.85)');
    gr.addColorStop(1, rough ? 'rgba(22,22,22,1)' : 'rgba(78,92,100,1)');
    c.fillStyle = gr;
    c.fillRect(px, pool, 1, top - pool);
  }
}

/** The lip, where the glaze thins over the edge, and the iron in the clay speckling through. */
function lipAndIron(c: CanvasRenderingContext2D, profile: Profile, [w, h]: readonly [number, number]): void {
  const { pts, outer } = profile;
  const lip0 = rowAt(profile, 74, h),
    lip1 = (1 - (outer[1] + 2) / (pts.length - 1)) * h,
    lg = c.createLinearGradient(0, lip0, 0, lip1);
  lg.addColorStop(0, 'rgba(138,104,74,0)');
  lg.addColorStop(0.6, 'rgba(138,104,74,0.55)');
  lg.addColorStop(1, 'rgba(138,104,74,0.2)');
  c.fillStyle = lg;
  c.fillRect(0, lip1, w, lip0 - lip1);
  for (let k = 0; k < 260; k++) {
    const dark = Math.abs(Math.sin(k * 7.3));
    c.fillStyle = `rgba(70,48,30,${0.25 + 0.4 * dark})`;
    const s = 0.6 + Math.abs(Math.sin(k * 3.1)) * 1.4,
      x = Math.abs(Math.sin(k * 12.9898)),
      y = Math.abs(Math.sin(k * 78.233));
    c.fillRect(x * w, y * h * 0.92, s, s);
  }
}

const glazePainter =
  (profile: Profile, rough: boolean) =>
  (c: CanvasRenderingContext2D, w: number, h: number): void => {
    c.fillStyle = rough ? '#2e2e2e' : '#d6cfbf';
    c.fillRect(0, 0, w, h);
    columns(c, profile, { w, h, rough });
    if (!rough) {
      lipAndIron(c, profile, [w, h]);
    }
  };

/**
 * The glaze map, painted down the profile (v: a point's index along it) and round (u), and its roughness map the same way (glaze glossy,
 * the pooled glaze glassier, the bare clay rough).
 */
export function glazeMaps(profile: Profile): {
  map: ReturnType<typeof paint>;
  roughnessMap: ReturnType<typeof paint>;
} {
  const map = paint({ w: 512, h: 256 }, glazePainter(profile, false)),
    roughnessMap = paint({ w: 512, h: 256 }, glazePainter(profile, true));
  if (roughnessMap) {
    roughnessMap.colorSpace = NoColorSpace;
  }
  return { map, roughnessMap };
}
