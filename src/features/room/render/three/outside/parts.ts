// Small shared pieces of the outside: a box with its uvs in metres, so a repeating texture runs on across boxes.
import { BoxGeometry, Mesh } from 'three';
import type * as threeTypes from 'three';

/** Whether an object is a mesh, of a mesh's usual geometry and material. */
export const isMesh = (o: threeTypes.Object3D): o is threeTypes.Mesh => o instanceof Mesh;

/** Free the geometries of every mesh under `root`. */
export function disposeGeometries(root: threeTypes.Object3D): void {
  root.traverse((o) => {
    if (isMesh(o)) {
      o.geometry.dispose();
    }
  });
}

/** Each face's uvs from its own plane, in metres. */
function metreUV(g: threeTypes.BufferGeometry): threeTypes.BufferGeometry {
  const { position: p, normal: n, uv } = g.attributes;
  if (!p || !n || !uv) {
    throw new Error('metreUV: the geometry lacks a position, normal or uv');
  }
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)),
      ay = Math.abs(n.getY(i)),
      az = Math.abs(n.getZ(i));
    if (az >= ax && az >= ay) {
      uv.setXY(i, p.getX(i), p.getY(i));
    } else if (ax >= ay) {
      uv.setXY(i, p.getZ(i), p.getY(i));
    } else {
      uv.setXY(i, p.getX(i), p.getZ(i));
    }
  }
  return g;
}

/** A box's two corners: x0, y0, z0, then x1, y1, z1. */
export type Span = readonly [number, number, number, number, number, number];

/** A box between two corners, its uvs in metres of the frame it is built in. */
export function block(m: threeTypes.Material, [x0, y0, z0, x1, y1, z1]: Span): Mesh {
  const g = new BoxGeometry(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0)).translate(
    (x0 + x1) / 2,
    (y0 + y1) / 2,
    (z0 + z1) / 2,
  );
  return new Mesh(metreUV(g), m);
}
