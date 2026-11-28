// The shapes the plugs are built from (plugs3d.ts), each in the plug's own frame.
import { BoxGeometry, LatheGeometry, Mesh, Path, Shape, Vector2 } from 'three';
import type * as threeTypes from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { extrude, instanced, place, SEG } from '@/core/render/three/geometry';

type Range = readonly [number, number];

/** A box in the plug's own frame, from one end to the other along each axis. */
export function box({ x, y, z }: { x: Range; y: Range; z: Range }, m: threeTypes.Material): Mesh {
  const o = new Mesh(new BoxGeometry(x[1] - x[0], y[1] - y[0], z[1] - z[0]), m);
  o.position.set((x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2);
  return place(o);
}

/** Small boxes of one material (contacts, ribs), drawn as one instanced mesh. */
export function boxes(m: threeTypes.Material, items: Parameters<typeof instanced>[2]): ReturnType<typeof place> {
  const unit = new BoxGeometry(1, 1, 1);
  return place(instanced(unit, m, items));
}

/** A rounded rectangle drawn into a path, its corners `radius` (capped by the sides). */
function roundRect(
  p: Path,
  { x0, y0, x1, y1 }: { x0: number; y0: number; x1: number; y1: number },
  radius: number,
): void {
  const k = Math.max(0.5, Math.min(radius, (x1 - x0) / 2 - 0.5, (y1 - y0) / 2 - 0.5));
  p.moveTo(x0 + k, y0);
  p.lineTo(x1 - k, y0);
  p.quadraticCurveTo(x1, y0, x1, y0 + k);
  p.lineTo(x1, y1 - k);
  p.quadraticCurveTo(x1, y1, x1 - k, y1);
  p.lineTo(x0 + k, y1);
  p.quadraticCurveTo(x0, y1, x0, y1 - k);
  p.lineTo(x0, y0 + k);
  p.quadraticCurveTo(x0, y0, x0 + k, y0);
}

/**
 * A moulded sleeve of any outline `sh` (drawn in by `bev`, the roll puts it back), `z0` to `z1` along z, its edges rolled `bev`, the whole of it drawn
 * in round its middle to `sx` x `sy` times its size at `z1`.
 */
export function loft(
  sh: Shape,
  { sx, sy, z0, z1, bev }: { sx: number; sy: number; z0: number; z1: number; bev: number },
  m: threeTypes.Material,
): Mesh {
  const d = Math.max(1, z1 - z0 - 2 * bev);
  const g = extrude(sh, {
      depth: d,
      bevelEnabled: true,
      bevelThickness: bev,
      bevelSize: bev,
      bevelSegments: SEG.plug,
      curveSegments: SEG.caseCurve,
    }),
    p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const t = (p.getZ(i) + bev) / (d + 2 * bev);
    p.setXYZ(i, p.getX(i) * (1 + (sx - 1) * t), p.getY(i) * (1 + (sy - 1) * t), z0 + bev + p.getZ(i));
  }
  const creased = toCreasedNormals(g, 0.7);
  return place(new Mesh(creased, m));
}

/** A moulded sleeve: a `w0` x `h0` rounded rectangle at `z0` drawn in to `w1` x `h1` at `z1`, its corners `r`, its edges rolled `bev`. */
export function taper(
  { w0, h0, w1, h1 }: { w0: number; h0: number; w1: number; h1: number },
  { z0, z1, r, bev }: { z0: number; z1: number; r: number; bev: number },
  m: threeTypes.Material,
): Mesh {
  const sh = new Shape();
  roundRect(sh, { x0: -w0 / 2 + bev, y0: -h0 / 2 + bev, x1: w0 / 2 - bev, y1: h0 / 2 - bev }, r - bev);
  return loft(sh, { sx: w1 / w0, sy: h1 / h0, z0, z1, bev }, m);
}

/** A boot's size at `z`, between its `w` x `h` end at `z0` and its `w1` x `h1` end at `z1` (mm, `b` units a mm). */
export function bootAt(
  B: { w: number; h: number; w1: number; h1: number },
  { z, z0, z1, b }: { z: number; z0: number; z1: number; b: number },
): { w: number; h: number } {
  const u = (z - z0) / (z1 - z0);
  return { w: (B.w + (B.w1 - B.w) * u) * b, h: (B.h + (B.h1 - B.h) * u) * b };
}

/** A ribbed strain relief round the cable, along +z from `z0` (radius `r0`) to `z1` (radius `r1`), a rib every `pitch`. */
export function relief(
  { z0, z1, r0, r1, pitch, rib }: { z0: number; z1: number; r0: number; r1: number; pitch: number; rib: number },
  m: threeTypes.Material,
): Mesh {
  const L = z1 - z0,
    n = Math.max(6, Math.round(L / (pitch / 2))),
    pts = [new Vector2(0, 0)];
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      ridge = i > 1 && i < n - 1 && i % 2 === 0 ? rib : 0;
    pts.push(new Vector2(r0 + (r1 - r0) * t + ridge, t * L));
  }
  pts.push(new Vector2(0, L));
  const g: threeTypes.BufferGeometry = new LatheGeometry(pts, SEG.disc);
  g.rotateX(Math.PI / 2);
  const o = new Mesh(g, m);
  o.position.z = z0;
  return place(o);
}

/** An outline `w` x `h` round its middle, its two corners on the -y side cut `c` (HDMI's key). */
export function keyed<P extends Path>(p: P, { w, h }: { w: number; h: number }, c: number): P {
  const x = w / 2,
    y = h / 2;
  p.moveTo(-x + c, -y);
  p.lineTo(x - c, -y);
  p.lineTo(x, -y + c);
  p.lineTo(x, y);
  p.lineTo(-x, y);
  p.lineTo(-x, -y + c);
  p.lineTo(-x + c, -y);
  return p;
}

/** The pull tab: a strip `w` wide (along x) from `z0` to `z1`, its far end rounded round a ring's hole (radius `ring`), `t` thick, its top face at `y`. */
export function pullTab(
  { w, z0, z1, ring, t, y }: { w: number; z0: number; z1: number; ring: number; t: number; y: number },
  m: threeTypes.Material,
): Mesh {
  const r = w / 2,
    zc = z1 - r,
    s = new Shape(),
    hole = new Path();
  s.moveTo(-r, z0);
  s.lineTo(r, z0);
  s.lineTo(r, zc);
  s.absarc(0, zc, r, 0, Math.PI, false);
  s.lineTo(-r, z0);
  hole.absarc(0, zc, ring, 0, Math.PI * 2, true);
  s.holes.push(hole);
  // (its depth runs down from the top face: the shape's y is the plug's z)
  const g = extrude(s, { depth: t, bevelEnabled: false, curveSegments: SEG.curveFlat })
    .rotateX(Math.PI / 2)
    .translate(0, y, 0);
  return place(new Mesh(g, m));
}
