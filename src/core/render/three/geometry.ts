// Mesh builders of the 3D scene. The layout is 2D with y down (`layout.ts`): a rect of it plus a depth range is a box in the world, x east, y up, z out of the wall.
// The segment counts, the painted textures, the fan parts and the shared bases sit in `lowpoly.ts`, `paint.ts`, `fanparts.ts` and `shapebase.ts`.
import {
  BoxGeometry,
  BufferGeometry,
  CatmullRomCurve3,
  DynamicDrawUsage,
  InstancedMesh,
  Mesh,
  Object3D,
  Texture,
  TubeGeometry,
  Vector3,
} from 'three';
import type * as threeTypes from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { must } from '@/core/render/must';
import { fitLow, LOW_TOL, lowCylinder, SEG, withLow } from '@/core/render/three/lowpoly';
import { materialsOf } from '@/core/render/three/nodes';
import { shared } from '@/core/render/three/paint';
import { place } from '@/core/render/three/shapebase';

export { FAN_SCREW, FAN_THROAT, fanFlange, fanRotor } from '@/core/render/three/fanparts';
export { fanSides, fitLow, LOW_TOL, lowSides, SEG, withLow } from '@/core/render/three/lowpoly';
export { anisotropy, paint, paintLow, refilter, shadowBlob, shareTex } from '@/core/render/three/paint';
export { extrude, place } from '@/core/render/three/shapebase';

export interface RectLike {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Give a grid surface's closed rows (where it comes to a point, `cols` vertices a row) the normals of the row next to them: a parametric
 * surface gets a zero normal there, and a zero normal turns the whole frame black (it is NaN in the shader, and the post passes spread it).
 */
export function healNormals<T extends threeTypes.BufferGeometry>(g: T, cols: number): T {
  const n = must(g.attributes['normal'], 'normals'),
    ok = (i: number) => i >= 0 && i < n.count && Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) > 0.5;
  for (let i = 0; i < n.count; i++) {
    if (ok(i)) {
      continue;
    }
    const j = ok(i - cols) ? i - cols : i + cols;
    if (ok(j)) {
      n.setXYZ(i, n.getX(j), n.getY(j), n.getZ(j));
    }
  }
  return g;
}

/** A sharp box over a layout rect, from depth z0 to z1. */
// oxlint-disable-next-line eslint/max-params -- the rect is already one object (`r`); both depths and the material are required
export function rectBox(r: RectLike, z0: number, z1: number, m: threeTypes.Material): Mesh {
  const g = new BoxGeometry(r.w, r.h, z1 - z0),
    o = new Mesh(g, m);
  o.position.set(r.x + r.w / 2, -(r.y + r.h / 2), (z0 + z1) / 2);
  return place(o);
}

/**
 * Give a box's faces uvs from where they are, `tile` units to a texture's width, not 0 to 1 a face: the texture keeps one size on boxes of
 * every size and runs on across boxes that meet. Each face takes the two axes along it. For a mesh that is moved, not turned or scaled.
 */
export function worldUv<T extends Mesh>(o: T, tile: number): T {
  const g = o.geometry,
    p = g.getAttribute('position'),
    n = g.getAttribute('normal'),
    uv = g.getAttribute('uv'),
    at = o.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) + at.x,
      y = p.getY(i) + at.y,
      z = p.getZ(i) + at.z,
      ax = Math.abs(n.getX(i)),
      ay = Math.abs(n.getY(i)),
      az = Math.abs(n.getZ(i));
    let [u, v] = ay >= az ? [x, z] : [x, y];
    if (ax >= ay && ax >= az) {
      [u, v] = [z, y];
    }
    uv.setXY(i, u / tile, v / tile);
  }
  uv.needsUpdate = true;
  return o;
}

/**
 * The same box with soft edges: the room's stylised look (a low segment count keeps the triangles down). Its lower level is the plain box
 * while the box's corner stands off the round one by at most `LOW_TOL` (a radius up to 16), else one step a corner: a chamfer, whose
 * corner and edge points stay on the round (108 triangles for 300).
 */
// oxlint-disable-next-line eslint/max-params -- the required order of `rectBox`, so the two swap freely; the radius is optional
export function softBox(r: RectLike, z0: number, z1: number, m: threeTypes.Material, radius = 40): Mesh {
  const rad = Math.min(radius, r.w / 2.01, r.h / 2.01, (z1 - z0) / 2.01);
  const low = () =>
    rad * (Math.sqrt(3) - 1) <= LOW_TOL
      ? new BoxGeometry(r.w, r.h, z1 - z0)
      : new RoundedBoxGeometry(r.w, r.h, z1 - z0, 1, rad);
  const g = withLow(new RoundedBoxGeometry(r.w, r.h, z1 - z0, SEG.bevel, rad), low),
    o = new Mesh(g, m);
  o.position.set(r.x + r.w / 2, -(r.y + r.h / 2), (z0 + z1) / 2);
  return place(o);
}

/** A post: its base stands on the layout point (x, y) at depth `z`; `r` its radius, `h` its height. */
export interface PostShape {
  x: number;
  y: number;
  z: number;
  r: number;
  h: number;
  sides?: number;
  /** The top radius (default `r`): a taper. */
  rTop?: number;
}

/** A drum: centred on the layout point (x, y), from depth `z0` to `z1`, radius `r`. */
export interface DrumShape {
  x: number;
  y: number;
  z0: number;
  z1: number;
  r: number;
  sides?: number;
}

/** A rod: from world point `a` to `b`, radius `r`. */
export interface RodShape {
  a: readonly [number, number, number];
  b: readonly [number, number, number];
  r: number;
  sides?: number;
}

/** A tube's section: radius `r`, `sides` around it, `segs` steps along it (default three a point, at least 8). */
export interface TubeShape {
  r: number;
  sides?: number;
  segs?: number;
}

/** A cylinder standing on the layout point (x, y): its axis is world y. `y` is its base. */
export function post({ x, y, z, r, h, sides = SEG.post, rTop = r }: PostShape, m: threeTypes.Material): Mesh {
  const o = new Mesh(lowCylinder([rTop, r], h, sides), m);
  o.position.set(x, -y + h / 2, z);
  return place(o);
}

/** A disc-like cylinder facing the viewer (its axis is world z), centred on the layout point. */
export function drum({ x, y, z0, z1, r, sides = SEG.drum }: DrumShape, m: threeTypes.Material): Mesh {
  const o = new Mesh(lowCylinder([r, r], z1 - z0, sides), m);
  o.rotation.x = Math.PI / 2;
  o.position.set(x, -y, (z0 + z1) / 2);
  return place(o);
}

/** A straight rod from world point a to b (a lamp arm, a pipe run). */
export function rod({ a, b, r, sides = SEG.rod }: RodShape, m: threeTypes.Material): Mesh {
  const va = new Vector3(...a),
    vb = new Vector3(...b),
    len = va.distanceTo(vb);
  const o = new Mesh(lowCylinder([r, r], len, sides), m);
  o.position.copy(va).add(vb).multiplyScalar(0.5);
  o.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), vb.sub(va).normalize());
  return place(o);
}

/** A tube through 3D points (a cable, a lamp arm): a smooth curve, few sides. */
export function tube(
  points: readonly (readonly [number, number, number])[],
  { r, sides = SEG.tube, segs = Math.max(8, points.length * 3) }: TubeShape,
  m: threeTypes.Material,
): Mesh {
  const curve = new CatmullRomCurve3(
    points.map((p) => new Vector3(p[0], p[1], p[2])),
    false,
    'centripetal',
  );
  // (the lower level: half the sides, 4 at least, with half the steps along it or all of them, whichever keeps the outline within `LOW_TOL`;
  // a cable is a pixel or two wide from far)
  const full = new TubeGeometry(curve, segs, r, sides, false),
    few = Math.min(sides, Math.max(4, Math.ceil(sides / 2)));
  const tries =
    few < sides
      ? [Math.max(4, Math.ceil(segs / 2)), segs].map((n) => () => new TubeGeometry(curve, n, r, few, false))
      : [];
  return place(new Mesh(fitLow(full, tries), m));
}

/** A polyline with each inner corner cut by a round of radius `r` (a few points along the arc): a bent pipe for `tube`, tight at its bends. */
export function rounded(
  pts: readonly (readonly [number, number, number])[],
  r: number,
  per: number = SEG.corner,
): [number, number, number][] {
  const v = pts.map((p) => new Vector3(p[0], p[1], p[2])),
    first = must(pts[0], 'bend point'),
    out: [number, number, number][] = [[first[0], first[1], first[2]]];
  for (let i = 1; i + 1 < v.length; i++) {
    const p = must(v[i], 'bend point'),
      a = must(v[i - 1], 'bend point')
        .clone()
        .sub(p),
      b = must(v[i + 1], 'bend point')
        .clone()
        .sub(p);
    const k = Math.min(r, a.length() / 2, b.length() / 2),
      s = p.clone().addScaledVector(a.normalize(), k),
      e = p.clone().addScaledVector(b.normalize(), k);
    // a quadratic bend from the cut on the way in to the cut on the way out, the corner as its control point
    for (let j = 0; j <= per; j++) {
      const t = j / per,
        q = s
          .clone()
          .multiplyScalar((1 - t) ** 2)
          .addScaledVector(p, 2 * t * (1 - t))
          .addScaledVector(e, t * t);
      out.push([q.x, q.y, q.z]);
    }
  }
  const l = must(pts.at(-1), 'bend point');
  out.push([l[0], l[1], l[2]]);
  return out;
}

/** Many copies of one geometry in one draw call. Each item gives its copy's position, and optionally its scale and its turn round z (`rz`). */
export function instanced(
  g: threeTypes.BufferGeometry,
  m: threeTypes.Material | threeTypes.Material[],
  items: readonly {
    x: number;
    y: number;
    z: number;
    sx?: number;
    sy?: number;
    sz?: number;
    rz?: number;
  }[],
): InstancedMesh {
  const o = new InstancedMesh(g, m, items.length),
    d = new Object3D();
  o.instanceMatrix.setUsage(DynamicDrawUsage);
  for (const [i, it] of items.entries()) {
    d.position.set(it.x, it.y, it.z);
    d.rotation.z = it.rz ?? 0;
    d.scale.set(it.sx ?? 1, it.sy ?? 1, it.sz ?? 1);
    d.updateMatrix();
    o.setMatrixAt(i, d.matrix);
  }
  o.instanceMatrix.needsUpdate = true;
  return place(o);
}

/** Is `v` a texture a material may own: any but a render target's? */
const isOwnTexture = (v: unknown): v is threeTypes.Texture => v instanceof Texture && !v.isRenderTargetTexture;

/**
 * Free the geometries and the materials under `root`, and every texture on them (each material slot: `map`, `normalMap`...) that is not shared
 * (`shareTex`). `textures` frees the shared ones too. A render target's texture is never freed here, even with `textures`: the target
 * belongs to its owner (a room probe is still the envMap of the scene that rebuilds), so the owner frees it.
 */
export function disposeTree(root: Object3D, textures = false): void {
  root.userData['disposed'] = true; // (a late load of a part under it finds it thrown away, see `tornDown`)
  root.traverse((o) => {
    // (an instanced mesh frees its instance buffers on its own 'dispose' event; the geometry's dispose leaves them)
    if (o instanceof InstancedMesh) {
      o.dispose();
    }
    if ('geometry' in o && o.geometry instanceof BufferGeometry) {
      o.geometry.dispose();
    }
    for (const x of materialsOf(o)) {
      for (const v of Object.values(x)) {
        if (isOwnTexture(v) && (textures || !shared.has(v))) {
          v.dispose();
        }
      }
      x.dispose();
    }
  });
}

/**
 * True once the tree `o` stands in was thrown away (`disposeTree` on its root). A part that loads late checks this, not `parent`: a thrown-away
 * tree keeps its parent, so `parent` alone would let the late part into it, its geometry never freed.
 */
export function tornDown(o: Object3D): boolean {
  let top = o;
  while (top.parent) {
    top = top.parent;
  }
  return Boolean(top.userData['disposed']);
}
