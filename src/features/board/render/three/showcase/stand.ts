// How the showcase stands a built part (showcase.ts): under the layout of its tier, upright and centred, with its own 2D art and the markers that
// carry the camera's zoom.
import { Box3, Group, Object3D, Vector3 } from 'three';
import type { RectLike } from '@/core/render/three/geometry';
import { LAYOUT_CASE, LAYOUT_TIER, setLayoutTier } from '../../layout/layout';
import { ArtSet } from '../artset3d';
import type { Lying } from '../routerboard3d';

/** Build with the layout of this board tier (the builders read the layout's module state), then put the live board's layout back. */
export function withLayout<T>(build: () => T, tier = 3, cas = tier): T {
  const was = [LAYOUT_TIER, LAYOUT_CASE] as const;
  setLayoutTier(tier, cas);
  try {
    return build();
  } finally {
    setLayoutTier(...was);
  }
}

/** Centre a built part on the origin, resting on y = 0. */
export function centred(root: Object3D): Group {
  const out = new Group();
  out.add(root);
  out.updateMatrixWorld(true);
  const b = new Box3().setFromObject(out),
    c = b.getCenter(new Vector3());
  root.position.set(-c.x, -b.min.y, -c.z);
  return out;
}

/** Stand a part built in board space (x east, y north, z up off the board) so z is up, then centre it. `turn`: also bring the board's y along x. */
export function upright(root: Object3D, turn = false): Group {
  const tilt = new Group(),
    spin = new Group();
  tilt.rotation.x = -Math.PI / 2;
  tilt.add(root);
  spin.add(tilt);
  if (turn) {
    spin.rotation.y = Math.PI / 2;
  }
  return centred(spin);
}

/** Build with its own art set (the 2D art baked onto the faces): the viewer runs it and drops it with the part (`ArtSet.attach`). */
export function withArt(build: (art: ArtSet) => Object3D): Object3D {
  const art = new ArtSet(),
    o = build(art);
  art.attach(o);
  return o;
}

/** A point over the centre of a face `r` at depth `z`, under `parent`: the camera's zoom there reveals the face (`ArtSet.reveal`), as the game's reveals do. */
export function marker(parent: Object3D, r: RectLike, z: number): Object3D {
  const o = new Object3D();
  o.position.set(r.x + r.w / 2, -(r.y + r.h / 2), z);
  parent.add(o);
  return o;
}

/** The same at the middle of a face that stands or lies (a `Lying`: a card on edge). */
export function markerOn(parent: Object3D, l: Lying): Object3D {
  const o = new Object3D();
  o.position.set(l.x + l.w / 2, l.y, l.z);
  parent.add(o);
  return o;
}
