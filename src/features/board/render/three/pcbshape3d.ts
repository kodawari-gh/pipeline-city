// The shapes of a PCB (docs/PC_PARTS.md "Detail"): its slab, a sticker draped over its parts, its gold edge fingers and pad rings.
import { BoxGeometry, Mesh, PlaneGeometry, RingGeometry, Vector2 } from 'three';
import type * as threeTypes from 'three';
import { extrude, instanced, SEG, withLow } from '@/core/render/three/geometry';
import type * as geometryTypes from '@/core/render/three/geometry';
import { LAMINATE, mat } from '@/core/render/three/materials';
import { shapeOf } from './casekit3d';

/**
 * A PCB's body from its layout outline `pts` (y down), depth z0 to z1: its faces in the mask's colour, its routed edge the laminate's (the glass
 * weave in its resin, lighter than the mask, so a thin board reads as one).
 */
export function pcbSlab(
  pts: readonly (readonly [number, number])[],
  depth: { z0: number; z1: number },
  look: { mask: number; edge?: number },
): Mesh {
  const outline = pts.map(([x, y]) => new Vector2(x, -y));
  const g = extrude(shapeOf(outline), {
    depth: depth.z1 - depth.z0,
    bevelEnabled: false,
    curveSegments: SEG.caseCurve,
  });
  g.translate(0, 0, depth.z0);
  const o = new Mesh(g, [mat(look.mask, { roughness: 0.6 }), mat(look.edge ?? LAMINATE, { roughness: 0.85 })]);
  o.castShadow = true;
  o.receiveShadow = true;
  return o;
}

/** A layout arc round `c`, from angle a0 to a1 (radians, 0 along +x, turning toward +y: south), in n steps. */
export const arc = (
  c: { x: number; y: number; r: number },
  [a0, a1]: readonly [number, number],
  n = 8,
): [number, number][] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = a0 + ((a1 - a0) * i) / n;
    return [c.x + Math.cos(a) * c.r, c.y + Math.sin(a) * c.r] as [number, number];
  });

// ------------------------------------------------------------------ labels
/** What a label lies over: a part's rect, its top's depth, how far past its edge the label takes to come down to the board. */
export interface Bump {
  r: geometryTypes.RectLike;
  top: number;
  fall: number;
}

/** The draped sheet for `drape`: a mesh of grain `grain` over `r`, riding on `bumps`. */
function drapeSheet(
  r: geometryTypes.RectLike,
  args: {
    base: number;
    lift: number;
    bumps: readonly Bump[];
    flat: boolean;
    grain: number;
    cx: number;
    cy: number;
  },
): PlaneGeometry {
  const { base, lift, bumps, flat, grain, cx, cy } = args;
  const nx = flat ? 1 : Math.max(2, Math.round(r.w / grain)),
    ny = flat ? 1 : Math.max(2, Math.round(r.h / grain)),
    geo = new PlaneGeometry(r.w, r.h, nx, ny);
  const p = geo.getAttribute('position'),
    top = Math.max(base + lift, ...bumps.map((b) => b.top + lift));
  // (every corner of a quad that touches a part rides at the part's top: a part smaller than the grain would else poke through the label
  // between two vertices, or lift one vertex into a spike; the way down takes one quad at least)
  const sx = r.w / nx,
    sy = r.h / ny;
  for (let i = 0; i < p.count; i++) {
    const x = cx + p.getX(i),
      y = cy - p.getY(i);
    const z = flat ? top : ridden({ x, y, sx, sy }, { base, lift, bumps });
    p.setZ(i, z);
  }
  geo.computeVertexNormals();
  return geo;
}

/** The depth of a vertex at (x, y) of a grain `sx` by `sy`: on each part's top, coming down past its edges. */
function ridden(
  v: { x: number; y: number; sx: number; sy: number },
  on: { base: number; lift: number; bumps: readonly Bump[] },
): number {
  const { x, y, sx, sy } = v,
    { base, lift } = on;
  let z = base + lift;
  for (const b of on.bumps) {
    const dx = Math.max(b.r.x - sx - x, 0, x - (b.r.x + b.r.w + sx)),
      dy = Math.max(b.r.y - sy - y, 0, y - (b.r.y + b.r.h + sy)),
      d = Math.hypot(dx, dy),
      fall = Math.max(b.fall, sx, sy);
    if (d >= fall) {
      continue;
    }
    const s = 1 - d / fall,
      k = s * s * (3 - 2 * s);
    z = Math.max(z, base + lift + (b.top - base) * k);
  }
  return z;
}

/** A sticker: its rect, the board's depth under it, the parts it drapes over, the mesh's grain (layout units), `flat` for Low. */
export interface Sticker {
  r: geometryTypes.RectLike;
  base: number;
  bumps: readonly Bump[];
  step?: number;
  flat?: boolean;
}

/**
 * A sticker over a layout rect that lies on the board at depth `base` and drapes over the parts under it (`bumps`): it rides on each
 * part's top and comes down past its edges, so the packages show through it as real labels do.
 * `flat` (Low): one quad, over the top of the highest part, so no part pokes through it and its picture keeps its whole rect (a coarse grain
 * would cut the packages through the label and tear its edge).
 */
export function drape(sticker: Sticker, m: threeTypes.Material): Mesh {
  const { r, base, bumps, step = 7, flat = false } = sticker;
  const cx = r.x + r.w / 2,
    cy = r.y + r.h / 2,
    lift = 3;
  const sheet = (grain: number): PlaneGeometry => drapeSheet(r, { base, lift, bumps, flat, grain, cx, cy });
  // (the lower detail level, LOD-05: three times the grain by the same rule, so no part comes through it; a sheet of a few quads has none)
  const o = new Mesh(
    withLow(sheet(step), () => sheet(step * 3), !flat && Math.max(r.w, r.h) / step >= 6),
    m,
  );
  o.position.set(cx, -cy, 0);
  o.receiveShadow = true;
  return o;
}

// ------------------------------------------------------------------ edge fingers
/**
 * Gold, as the ENIG finish of the fingers and the pads. Each call makes its own: a part's fade and its disposal write to its materials, and a
 * scene must not share one with another scene (`buildmode3d.shared.test.ts`).
 */
export const gold = (): threeTypes.MeshStandardMaterial => mat(0xd4_af_5f, { metalness: 1, roughness: 0.24 });

/**
 * Gold edge fingers from layout x `x` for `len` (they run along x into the socket), centred on the layout ys `top` on the PCB's top (z1) and
 * `bottom` on its underside (z0), each `width` across.
 */
export function fingers(
  g: threeTypes.Group,
  tab: { x: number; len: number; width: number; z0: number; z1: number },
  ys: { top: readonly number[]; bottom: readonly number[] },
): void {
  const { x, len, width, z0, z1 } = tab;
  const items = [
    ...ys.top.map((y) => ({ x: x + len / 2, y: -y, z: z1 + 0.4, sx: len, sy: width, sz: 0.8 })),
    ...ys.bottom.map((y) => ({ x: x + len / 2, y: -y, z: z0 - 0.4, sx: len, sy: width, sz: 0.8 })),
  ];
  g.add(instanced(new BoxGeometry(1, 1, 1), gold(), items));
}

/** A gold ring round a mounting hole or a notch (the ground pad), on a PCB face at depth z: `half` keeps the west half (a notch on the east edge). */
export function padRing(
  at: { x: number; y: number; z: number },
  look: { r0: number; r1: number; half?: boolean; under?: boolean },
): Mesh {
  const { r0, r1, half = false, under = false } = look;
  const ring = new Mesh(
    new RingGeometry(r0, r1, SEG.bigDisc, 1, half ? Math.PI / 2 : 0, half ? Math.PI : Math.PI * 2),
    gold(),
  );
  ring.position.set(at.x, -at.y, under ? at.z - 0.5 : at.z + 0.5);
  if (under) {
    ring.rotation.x = Math.PI;
  }
  return ring;
}
