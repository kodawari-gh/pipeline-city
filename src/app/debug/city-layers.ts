/**
 * The `?debug` overlay's city layers: each one off or on, and the city's stats. Only the overlay (`overlay.ts`, loaded by `whenDebug`) and the
 * tests import this; the city's view (`outside/view.ts`) does not, so without `?debug` these never ship in the board's chunk.
 */
import * as three from 'three';
import { drawn } from '@/features/room/render/three/outside/sweep';
import * as outside from '@/features/room/render/three/outside/view';

/** The layer of what the `?debug` overlay hides (no camera draws it). */
const HIDDEN_LAYER = 30;

/**
 * Turns one layer of the city off or on (never saved; the overlay's Auto turns all on). `lights`: the lamps' light, the windows, the signs'
 * light, the glow and every emissive at 0. `buildings`, `trees`, `streets` (with the land under them): each hides alone. `freeze`: the clock, so the traffic,
 * the leaves, the clouds and the steam stand. `cars`: the cars and the signals. `sky`, `steam`, `glow` (the glow chain), `mirror` (the room in the
 * glass), `flat` (the picture at 1 pixel per screen pixel, not `SUPER`). With none off, the view is as it is without `?debug`.
 */
export function debugLayer(v: outside.OutsideView, layer: string, off: boolean): void {
  if (off) {
    v.off.add(layer);
  } else {
    v.off.delete(layer);
  }
  // (the hour's light is set again at the next `frame`)
  if (layer === 'lights' || layer === 'glow' || layer === 'mirror') {
    v.key = -1;
  }
  const hide = (list: three.Object3D[] | undefined): void => {
    for (const o of list ?? []) {
      o.traverse((n) => {
        // (layers, not `visible`: a sweep sets that on each cut)
        if (off) {
          n.layers.set(HIDDEN_LAYER);
        } else {
          n.layers.set(0);
        }
      });
    }
  };
  if (layer === 'lights') {
    for (const l of v.lamps) {
      l.visible = !off;
    }
    hide(v.parts['signs']);
  } else if (layer === 'buildings') {
    hide(v.parts['buildings']);
  } else if (layer === 'trees') {
    hide(v.parts['trees']);
  } else if (layer === 'streets') {
    hide(v.parts['streets']);
  } else if (layer === 'cars') {
    hide(v.parts['cars']);
  } else if (layer === 'sky') {
    hide(v.parts['sky']);
  } else if (layer === 'steam') {
    hide(v.parts['steam']);
  }
  v.age = outside.EVERY;
}

/** A mesh with the default geometry and material types (a bare `instanceof` gives them as `any`). */
const isMesh = (o: three.Object3D): o is three.Mesh => o instanceof three.Mesh;

/** What the city's own picture draws,by its meshes now (the triangles from their draw ranges and instances; the calls a mesh each, and a group of a mesh more). Not the room's. */
export function debugStats(v: outside.OutsideView): { tris: number; calls: number } {
  let tris = 0,
    calls = 0;
  v.scene.traverseVisible((o) => {
    if (!isMesh(o) || !o.layers.isEnabled(0)) {
      return;
    }
    const g = o.geometry,
      { start, count } = g.drawRange,
      n = Math.max(0, Math.min(count, drawn(g) - start)) / 3;
    tris += n * (o instanceof three.InstancedMesh ? o.count : 1);
    calls += Array.isArray(o.material) ? Math.max(1, g.groups.length) : 1;
  });
  return { tris: Math.round(tris), calls };
}
