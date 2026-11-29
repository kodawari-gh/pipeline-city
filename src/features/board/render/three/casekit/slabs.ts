// The case kit's solids (casekit3d.ts): slabs extruded from an outline along z (the side) or along x (the rear and front walls, with their
// openings), flat sheets, and decals on any face.
import { Mesh, PlaneGeometry, Vector2 } from 'three';
import type * as threeTypes from 'three';
import { extrude, place, SEG, withLow } from '@/core/render/three/geometry';
import type * as geometryTypes from '@/core/render/three/geometry';
import { isCut } from '@/features/room/render/shell/casedecor';
import type * as casedecorTypes from '@/features/room/render/shell/casedecor';
import { clipX, coarse, grow, growCuts, isClosed, NONE, outlinePts, shapeOf, spanPts } from './outline';
import type * as outlineTypes from './outline';

/** The triangles `extrude` makes of `n` outline points in all, round `holes` holes, with `bands` bands up its sides. */
const extrudeTris = (n: number, holes: number, bands: number): number => 2 * (n + 2 * holes - 2) + 2 * n * bands;

const openLength = (a: Vector2[]): number => (isClosed(a) ? a.length - 1 : a.length);
const total = (a: number[]): number => {
  let t = 0;
  for (const v of a) {
    t += v;
  }
  return t;
};

/**
 * `extrude`, moved into place by `fit`, with a lower detail level on the geometry (LOD-05; `lowOf`, palettemesh.ts): the same shape with each
 * outline through `coarse` and its bevel in one step. A shape gets a level only when the level has at most half its triangles and saves
 * 100 at least (a plain plate has none).
 */
export function extruded(
  s: threeTypes.Shape,
  o: threeTypes.ExtrudeGeometryOptions,
  fit: (g: threeTypes.ExtrudeGeometry) => threeTypes.ExtrudeGeometry,
): threeTypes.ExtrudeGeometry {
  const seg = o.curveSegments ?? SEG.curveRound;
  const outer = s.getPoints(seg),
    holes = s.holes.map((h) => h.getPoints(seg)),
    lowOuter = coarse(outer),
    lowHoles = holes.map((h) => coarse(h));
  const bands = (k: number) => (o.bevelEnabled === true ? 1 + 2 * k : 1);
  const points = openLength(outer) + total(holes.map((h) => openLength(h))),
    lowPoints = lowOuter.length + total(lowHoles.map((h) => h.length));
  const full = extrudeTris(points, holes.length, bands(o.bevelSegments ?? 3));
  const low = extrudeTris(lowPoints, holes.length, bands(1));
  return withLow(
    fit(extrude(s, o)),
    () => fit(extrude(shapeOf(lowOuter, lowHoles), { ...o, bevelSegments: 1 })),
    low <= full / 2 && full - low >= 100,
  );
}

/** A flat shape extruded from depth z0 to z1, its edges rounded by `bevel` inside its outline. */
// oxlint-disable-next-line eslint/max-params -- the kit's call shape: its tests and many part files give these positionally
export function slab(shape: threeTypes.Shape, z0: number, z1: number, m: threeTypes.Material, bevel = 0): Mesh {
  const b = Math.max(0, Math.min(bevel, (z1 - z0) / 2.2));
  const g = extruded(
    shape,
    {
      depth: z1 - z0 - 2 * b,
      bevelEnabled: b > 0,
      bevelThickness: b,
      bevelSize: b,
      bevelOffset: -b,
      bevelSegments: SEG.bevel,
      curveSegments: SEG.caseCurve,
    },
    (x) => x.translate(0, 0, z0 + b),
  );
  return place(new Mesh(g, m));
}

/** A body's top or floor (the outline `pts`, depth `z0` to `z1`) with a rectangular opening through it: whole bands before and after, the pieces either side between. */
export function slabWithOpening(
  pts: Vector2[],
  o: {
    z0: number;
    z1: number;
    hole: { x0: number; x1: number; z0: number; z1: number };
    m: threeTypes.Material;
  },
): Mesh[] {
  const { z0, z1, hole, m } = o;
  return [
    slab(shapeOf(pts), z0, hole.z0, m),
    slab(shapeOf(pts), hole.z1, z1, m),
    slab(shapeOf(clipX(pts, hole.x0, -1)), hole.z0, hole.z1, m),
    slab(shapeOf(clipX(pts, hole.x1, 1)), hole.z0, hole.z1, m),
  ];
}

/** A ring: the outline of `r` grown by `e`, less `r` itself (a bezel, a trim line, a light frame), `z0` to `z1`. */
// oxlint-disable-next-line eslint/max-params -- the kit's call shape: its tests give these positionally
export function ring(
  r: geometryTypes.RectLike,
  rad: number,
  cuts: casedecorTypes.Cuts,
  e: number,
  z0: number,
  z1: number,
  m: threeTypes.Material,
  inset = 0,
): Mesh {
  const chamfered = isCut(cuts),
    outerCuts = chamfered ? growCuts(cuts, e) : NONE,
    innerCuts = chamfered ? growCuts(cuts, -inset) : NONE;
  const outer = outlinePts(grow(r, e), rad + e, outerCuts),
    inner = outlinePts(grow(r, -inset), Math.max(0, rad - inset), innerCuts);
  return slab(shapeOf(outer, [inner]), z0, z1, m);
}

/**
 * A wall across x (from x0 to x1) over the span `s`, with its openings `holes` (the rear wall's slot row and fan, a front's intake). A hole is a
 * span, or any outline of `wallPt` points (a keyed mouth).
 */
// oxlint-disable-next-line eslint/max-params -- the kit's call shape: its tests and many part files give these positionally
export function wallX(
  x0: number,
  x1: number,
  s: outlineTypes.Span,
  holes: (outlineTypes.Span | Vector2[])[],
  m: threeTypes.Material,
  bevel = 0,
): Mesh {
  const b = Math.max(0, Math.min(bevel, (x1 - x0) / 2.2));
  // the shape's (u, v) is the world's (z, y); its extrusion runs to -x after the turn
  const g = extruded(
    shapeOf(
      spanPts(s),
      holes.map((h) => (Array.isArray(h) ? h : spanPts(h))),
    ),
    {
      depth: x1 - x0 - 2 * b,
      bevelEnabled: b > 0,
      bevelThickness: b,
      bevelSize: b,
      bevelOffset: -b,
      bevelSegments: SEG.bevel,
      curveSegments: SEG.holeCurve,
    },
    (x) =>
      x
        .translate(0, 0, b)
        .rotateY(-Math.PI / 2)
        .translate(x1, 0, 0),
  );
  return place(new Mesh(g, m));
}

/** A sheet lying flat across the case (a shelf, the shroud's top): layout x from `x0` to `x1`, depth `z0` to `z1`, `t` thick under its top at layout `y`, with holes as world (x, z) outlines. */
// oxlint-disable-next-line eslint/max-params -- the kit's call shape: part files of other tickets give these positionally
export function plateY(
  x0: number,
  x1: number,
  z0: number,
  z1: number,
  y: number,
  t: number,
  holes: Vector2[][],
  m: threeTypes.Material,
  bevel = 0,
): Mesh {
  const b = Math.max(0, Math.min(bevel, t / 2.2)),
    s = shapeOf([new Vector2(x0, z0), new Vector2(x1, z0), new Vector2(x1, z1), new Vector2(x0, z1)], holes);
  // (the shape's (u, v) is the world's (x, z); its extrusion runs down from the top)
  const g = extruded(
    s,
    {
      depth: t - 2 * b,
      bevelEnabled: b > 0,
      bevelThickness: b,
      bevelSize: b,
      bevelOffset: -b,
      bevelSegments: SEG.bevelFlat,
      curveSegments: SEG.caseCurve,
    },
    (x) =>
      x
        .translate(0, 0, b)
        .rotateX(Math.PI / 2)
        .translate(0, -y, 0),
  );
  return place(new Mesh(g, m));
}

/** A flat textured face over a layout rect at depth z, facing the viewer (a decal on the side). */
export function decal(r: geometryTypes.RectLike, z: number, m: threeTypes.Material): Mesh {
  const o = new Mesh(new PlaneGeometry(r.w, r.h), m);
  o.position.set(r.x + r.w / 2, -(r.y + r.h / 2), z);
  o.receiveShadow = true;
  return o;
}

/** A flat face on a wall across x at `x`, over the span `s`, facing east (`dir` +1) or west (-1). */
// oxlint-disable-next-line eslint/max-params -- the kit's call shape: part files of other tickets give these positionally
export function decalX(x: number, s: outlineTypes.Span, dir: 1 | -1, m: threeTypes.Material): Mesh {
  const o = new Mesh(new PlaneGeometry(s.z1 - s.z0, s.y1 - s.y0), m);
  o.rotation.y = (dir * Math.PI) / 2;
  o.position.set(x, -(s.y0 + s.y1) / 2, (s.z0 + s.z1) / 2);
  o.receiveShadow = true;
  return o;
}

/** A flat face on the top of the case at layout height `y`, over x from `x0` to `x1` and depth `z0` to `z1`, facing up. */
// oxlint-disable-next-line eslint/max-params -- the kit's call shape: part files of other tickets give these positionally
export function decalTop(y: number, x0: number, x1: number, z0: number, z1: number, m: threeTypes.Material): Mesh {
  const o = new Mesh(new PlaneGeometry(x1 - x0, z1 - z0), m);
  o.rotation.x = -Math.PI / 2;
  o.position.set((x0 + x1) / 2, -y, (z0 + z1) / 2);
  o.receiveShadow = true;
  return o;
}
