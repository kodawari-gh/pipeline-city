// The cables in 3D as real cables (docs/render/three.md). The 2D draws each lead along a lane of right angles; here a lead comes
// out of a rubber grommet in the tray beside its socket (the run from the power supply is behind the tray) and hangs into its plug under its
// own weight (`hang`, rope.ts), round the parts in its way. A power lead is a comb of individually sleeved strands, one per pin column, and a
// loose lead is the same comb with its plug at the end (cablerig3d.ts; plughand3d.ts holds it in the player's hand). The board's power and SATA
// sockets and their plugs are in sockets3d.ts.
import { BoxGeometry, Group, Mesh, Vector2 } from 'three';
import { fitLow, instanced, place, SEG } from '@/core/render/three/geometry';
import type * as geometryTypes from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { hang, naturalLength } from '@/core/render/three/rope';
import type * as ropeTypes from '@/core/render/three/rope';
import { Sleeve } from '@/core/render/three/sleeve';
import { CASE_Z } from '@/features/room/render/three/roomplan';
import { samplesFor, sleeveMat } from './cables3d';
import { outlinePts, shapeOf, slab } from './casekit3d';

/** The tray's face: a grommet sits in it, a lead comes out of it. */
export const TRAY_Z = CASE_Z + 70;

/** What a cable keeps clear of: the planes it lies against and the boxes it goes round. */
export interface Env {
  planes: ropeTypes.Plane[];
  solids: ropeTypes.Solid[];
}

/** A cable's look: its radius, its sleeve, the accent woven into it (null: a plain jacket). */
export interface Look {
  r: number;
  base: string;
  accent: string | null;
}

/** Whether the points are several strands'. */
const isBundle = (pts: readonly ropeTypes.V3[] | readonly ropeTypes.V3[][]): pts is readonly ropeTypes.V3[][] =>
  Array.isArray(pts[0]?.[0]);

/** A cable along settled points (several: one strand each, one mesh). */
export function cableMesh(pts: readonly ropeTypes.V3[] | readonly ropeTypes.V3[][], look: Look): Mesh {
  const paths = isBundle(pts) ? pts : [[...pts]];
  const steps = samplesFor(Math.max(...paths.map((p) => p.length))),
    sides = look.accent === null || look.accent === '' ? 10 : 14;
  const sleeve = (n: number, k: number) => {
    const s = new Sleeve(paths.length, look.r, { samples: n, radial: k });
    s.update(paths);
    return s.geometry;
  };
  // (the lower level, LOD-05: the cheapest of half or all the steps on fewer sides whose outline stays within `LOW_TOL`, at most 3/4 of the
  // triangles; a fat cord may keep all its sides, and then has none)
  const half = Math.max(SEG.sleeveStepsLow, Math.ceil(steps / 2));
  const tries = [half, steps]
    .flatMap((n) => [SEG.sleeveLow, 8, 10, 12, 14].filter((k) => k <= sides).map((k) => [n, k] as const))
    .filter(([n, k]) => n * k <= 0.75 * steps * sides)
    .toSorted((a, b) => a[0] * a[1] - b[0] * b[1]);
  const lower = tries.map(
      ([n, k]) =>
        () =>
          sleeve(n, k),
    ),
    full = sleeve(steps, sides);
  const mesh = new Mesh(fitLow(full, lower), sleeveMat(look.base, look.accent));
  return place(mesh);
}

/**
 * How a cable hangs between two ends: `natural` routes it (the smooth curve's length times `slack`, default 1.03: a lead combed into place),
 * otherwise it is `slack` longer than the gap (a factor) plus `extra` (a cord that drapes).
 */
export interface HangOpts {
  natural?: boolean;
  handle?: number;
  slack?: number;
  extra?: number;
  stiff?: number;
  n?: number;
  lead?: number;
}

/** A cable to hang: its look, what it keeps clear of, and how it hangs. */
export interface Hung extends HangOpts {
  look: Look;
  env: Env;
}

/** The settled points of one cable between two ends (`HangOpts`). */
export function hangPts(a: ropeTypes.RopeEnd, b: ropeTypes.RopeEnd, o: Hung): ropeTypes.V3[] {
  const { look, env } = o,
    gap = Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1], a.at[2] - b.at[2]),
    handle = o.handle ?? 1,
    lead = o.lead ?? look.r * 2.5;
  const natural = o.natural === true;
  const length = natural
    ? naturalLength(a, b, { handle, lead }) * (o.slack ?? 1.03) + (o.extra ?? 0)
    : gap * (o.slack ?? 1.15) + (o.extra ?? 120);
  return hang({
    a,
    b,
    length,
    r: look.r,
    stiff: o.stiff ?? 0.5,
    n: o.n ?? 26,
    ...env,
    lead,
    ...(natural ? { sag: 0.25, handle } : {}),
  });
}

/** One cable hung between two ends (`HangOpts`). */
export const hung = (a: ropeTypes.RopeEnd, b: ropeTypes.RopeEnd, o: Hung): Mesh => cableMesh(hangPts(a, b, o), o.look);

/** How a case finishes a cable hole in its tray: the ring's tone (`metal`: a machined ring), the rubber flaps' tone (null: a bare hole in a rolled lip). */
export interface GrommetStyle {
  tone: number;
  metal: boolean;
  flap: number | null;
}

/** The membrane flaps inside a grommet, a row from each long edge up to a slit down the middle. */
function grommetFlaps(
  r: geometryTypes.RectLike,
  args: { along: boolean; lean: number },
): { x: number; y: number; z: number; sx: number; sy: number; sz: number }[] {
  const { along, lean } = args;
  const len = along ? r.h : r.w,
    wide = along ? r.w : r.h,
    n = Math.max(1, Math.round(len / 34)),
    pitch = len / n,
    slit = 8,
    fw = (wide - slit) / 2;
  return Array.from({ length: n }, (_, i) => i).flatMap((i) =>
    [-1, 1].map((s) => {
      const a = (along ? r.y : r.x) + (i + 0.5) * pitch,
        o = (s * (slit + fw)) / 2;
      if (!along) {
        return { x: a, y: -(r.y + r.h / 2 + o), z: TRAY_Z + 10, sx: pitch - 6, sy: fw, sz: 6 };
      }
      return {
        x: r.x + r.w / 2 + o + (lean * (r.y + r.h - a)) / r.h,
        y: -a,
        z: TRAY_Z + 10,
        sx: fw,
        sy: pitch - 6,
        sz: 6,
      };
    }),
  );
}

/** A grommet's plain black rubber. */
const RUBBER: GrommetStyle = { tone: 0x10_11_14, metal: false, flap: 0x1a_1b_20 };

/**
 * A cable hole in the tray over a layout rect: the moulded ring standing round it, the dark hole, and the membrane's slit flaps sunk inside the ring,
 * a row from each long edge up to a slit down the middle. `lean`: how far the slot's top runs east of its foot (a slanted cut-out).
 */
export function grommet(r: geometryTypes.RectLike, style: GrommetStyle = RUBBER, lean = 0): Group {
  const g = new Group(),
    e = 34,
    rad = Math.min(r.w, r.h) / 2,
    along = r.h >= r.w,
    rubber = mat(style.tone, style.metal ? { metalness: 0.75, roughness: 0.3 } : { roughness: 0.75 });
  // (a slanted slot's points slide along x with their height)
  const sheared = (pts: Vector2[]) =>
    lean ? pts.map((p) => new Vector2(p.x + (lean * (r.y + r.h + p.y)) / r.h, p.y)) : pts;
  const inner = sheared(outlinePts(r, rad)),
    outer = outlinePts({ x: r.x - e, y: r.y - e, w: r.w + 2 * e, h: r.h + 2 * e }, rad + e),
    ring = shapeOf(sheared(outer), [inner]);
  g.add(slab(ring, TRAY_Z - 6, TRAY_Z + 24, rubber, 6));
  const hole = shapeOf(inner),
    dark = mat(0x05_06_08, { roughness: 0.9 });
  g.add(slab(hole, TRAY_Z - 2, TRAY_Z + 2, dark));
  if (style.flap === null) {
    return g;
  }
  const flaps = grommetFlaps(r, { along, lean });
  g.add(instanced(new BoxGeometry(1, 1, 1), mat(style.flap, { roughness: 0.8 }), flaps));
  return g;
}

/** Spread `n` points along a layout segment from `a` to `b` (both included when n > 1). */
const spread = (a: [number, number], b: [number, number], n: number): [number, number][] =>
  Array.from({ length: n }, (_, i) => {
    const t = n > 1 ? i / (n - 1) : 0.5;
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  });

/** The ends of `n` strands coming out of a grommet slot (layout rect) toward the glass. */
export function fromSlot(r: geometryTypes.RectLike, n: number): ropeTypes.RopeEnd[] {
  const along = r.h >= r.w,
    pts = along
      ? spread([r.x + r.w / 2, r.y + 20], [r.x + r.w / 2, r.y + r.h - 20], n)
      : spread([r.x + 20, r.y + r.h / 2], [r.x + r.w - 20, r.y + r.h / 2], n);
  return pts.map(([x, y]) => ({ at: [x, -y, TRAY_Z + 24], dir: [0, 0, 1] }));
}

/** World point from layout x, y and a depth. */
export const at = (x: number, y: number, z: number): ropeTypes.V3 => [x, -y, z];
