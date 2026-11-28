// What the shadow cache (shadows.ts) measures: a caster's fingerprint and world bounds, a light's range and the layers its map draws.
import { Matrix4, Sphere } from 'three';
import type * as threeTypes from 'three';

/** A light, with the shadow the ones that cast one carry. */
export type Light = threeTypes.Light & { shadow?: threeTypes.LightShadow };

export const isMesh = (o: threeTypes.Object3D): o is threeTypes.Mesh => 'isMesh' in o && o.isMesh === true;

const isInstanced = (m: threeTypes.Mesh): m is threeTypes.InstancedMesh =>
  'isInstancedMesh' in m && m.isInstancedMesh === true;

export const isPoint = (l: Light): l is Light & threeTypes.PointLight => 'isPointLight' in l && l.isPointLight === true;

const isSpot = (l: Light): l is Light & threeTypes.SpotLight => 'isSpotLight' in l && l.isSpotLight === true;

/** A fingerprint of one caster's place: its world matrix, weighted and summed. */
export function printOf(o: threeTypes.Object3D): number {
  const e = o.matrixWorld.elements;
  return (
    e[0] +
    2 * e[1] +
    3 * e[2] +
    5 * e[4] +
    7 * e[5] +
    11 * e[6] +
    13 * e[8] +
    17 * e[9] +
    19 * e[10] +
    0.37 * e[12] +
    0.53 * e[13] +
    0.71 * e[14]
  );
}

/** A caster's fingerprint: its place, its geometry and, for an instanced mesh, its copies' places. */
export function casterPrint(m: threeTypes.Mesh): number {
  const copies = isInstanced(m) ? 29 * m.instanceMatrix.version + 31 * m.count : 31;
  return printOf(m) + 23 * m.geometry.id + copies;
}

const _m = new Matrix4(),
  _one = new Sphere(),
  _part = new Sphere();

/**
 * A caster's world bounds, into `out`: its geometry's sphere, over its copies for an instanced mesh. No end (radius Infinity) where the
 * sphere is not sure: vertices that move (`userData.live`), a mesh kept out of the culling.
 */
export function boundsOf(m: threeTypes.Mesh, out: Sphere): Sphere {
  const g = m.geometry;
  if (!g.boundingSphere) {
    g.computeBoundingSphere();
  }
  const b = g.boundingSphere ?? new Sphere();
  if (isInstanced(m)) {
    out.makeEmpty();
    for (let i = 0; i < m.count; i++) {
      m.getMatrixAt(i, _m);
      out.union(_one.copy(b).applyMatrix4(_m));
    }
  } else {
    out.copy(b);
  }
  out.applyMatrix4(m.matrixWorld);
  if (m.userData['live'] === true || !m.frustumCulled || !Number.isFinite(b.radius)) {
    out.radius = Infinity;
  }
  return out;
}

/** The world bounds of the shown casters under `o` (a spinning part), into `out`. */
export function boundsUnder(o: threeTypes.Object3D, out: Sphere): Sphere {
  if (!o.visible || !Number.isFinite(out.radius)) {
    return out;
  }
  if (isMesh(o) && o.castShadow) {
    boundsOf(o, _part);
    if (Number.isFinite(_part.radius)) {
      out.union(_part);
    } else {
      out.radius = Infinity;
    }
  }
  for (const c of o.children) {
    boundsUnder(c, out);
  }
  return out;
}

/** The layers of the shown casters under `o` (a spinning part), as one mask. */
export function layersUnder(o: threeTypes.Object3D): number {
  if (!o.visible) {
    return 0;
  }
  let mask = isMesh(o) && o.castShadow ? o.layers.mask : 0;
  for (const c of o.children) {
    // oxlint-disable-next-line oxc/bad-bitwise-operator -- the union of two layer bit masks
    mask |= layersUnder(c);
  }
  return mask;
}

/**
 * The layers a light's map draws, as a mask: its shadow camera's, if they name a layer over 0. Else the map follows the view's camera
 * (three's `WebGLShadowMap`), which the cache does not know: every layer.
 */
export function layersOf(l: Light): number {
  const mask = l.shadow?.camera.layers.mask ?? 0;
  return (mask & ~1) === 0 ? -1 : mask;
}

/** The shape of a light's shadow view: its half angle and its width over its height. Nothing for a light with no such view (a sun). */
function viewOf(l: Light): { half: number; aspect: number; distance: number } | null {
  if (isPoint(l)) {
    return { half: Math.PI / 4, aspect: 1, distance: l.distance };
  }
  if (isSpot(l)) {
    const { shadow } = l;
    return { half: l.angle * shadow.focus, aspect: shadow.mapSize.x / shadow.mapSize.y, distance: l.distance };
  }
  return null;
}

/**
 * A light's range, into `out`: the sphere about its shadow camera's view (a point light's cube, a spot light's cone, as far as the light's
 * `distance`, else the camera's `far`). A caster outside it is not in the light's map. No end for a light with no such view (a sun).
 */
export function rangeOf(l: Light, out: Sphere): void {
  out.center.setFromMatrixPosition(l.matrixWorld);
  out.radius = Infinity;
  const camera = l.shadow?.camera,
    view = camera && viewOf(l);
  if (!view || view.half > 1.5) {
    return;
  }
  const t = Math.tan(view.half),
    far = 'far' in camera && typeof camera.far === 'number' ? camera.far : Infinity;
  // the far corner of the view
  out.radius = (view.distance || far) * Math.sqrt(1 + (1 + view.aspect * view.aspect) * t * t);
}

/** Is `o` in some scene (its parent chain reaches a `Scene`)? A light under a group that is no longer in a scene is not. */
export function inAScene(o: threeTypes.Object3D): boolean {
  for (let p: threeTypes.Object3D | null = o; p; p = p.parent) {
    if ('isScene' in p && p.isScene === true) {
      return true;
    }
  }
  return false;
}
