// Raycast picking of the 3D scene: an object answers with the hover id (`userData.id`) of the nearest ancestor that has one. The ids are the ones the Pixi renderer uses, so the HUD's tooltips and cards work as they are.
import { Raycaster, Vector2 } from 'three';
import type * as threeTypes from 'three';

export const tag = <T extends threeTypes.Object3D>(o: T, id: string): T => {
  o.userData['id'] = id;
  return o;
};

/** The ray test of an object no ray stops at. One function for all: the merges keep meshes with different ray tests apart (`mergeSiblings`). */
export const NO_RAY = (): void => {
  // it adds no hit
};

/** See through this object: glass, glow and light cones never stop a ray. */
export const seeThrough = <T extends threeTypes.Object3D>(o: T): T => {
  o.raycast = NO_RAY;
  return o;
};

export function idOf(o: threeTypes.Object3D | null): string | null {
  for (let p = o; p; p = p.parent) {
    if (typeof p.userData['id'] === 'string') {
      return p.userData['id'];
    }
  }
  return null;
}

/** The object that carries the id (what the outline draws round). */
export function ownerOf(o: threeTypes.Object3D | null): threeTypes.Object3D | null {
  for (let p = o; p; p = p.parent) {
    if (typeof p.userData['id'] === 'string') {
      return p;
    }
  }
  return null;
}

export function findById(root: threeTypes.Object3D, id: string): threeTypes.Object3D | null {
  let found: threeTypes.Object3D | null = null;
  root.traverse((o) => {
    if (!found && o.userData['id'] === id) {
      found = o;
    }
  });
  return found;
}

/**
 * The layer of a mesh that is not drawn (no camera has it) and still answers a ray: a part whose stand-in draws in its place at a distance
 * (`partlod.ts`), so a pick and its outline find the part itself.
 */
export const UNDRAWN = 1;

/**
 * An unseen box that only answers a ray (an empty socket, a thin part easy to click): on the undrawn layer it costs no draw. With a clear
 * material alone it was a blended draw of the full light shader over all it covers, for no pixel.
 */
export const unseen = <T extends threeTypes.Object3D>(o: T): T => {
  o.layers.set(UNDRAWN);
  o.castShadow = false;
  o.receiveShadow = false;
  return o;
};

const ray = new Raycaster(),
  at = new Vector2();
ray.layers.enable(UNDRAWN);

/** The pointer on the view (`nx`, `ny` in -1..1, y up). */
interface Pointer {
  nx: number;
  ny: number;
}

/** A pointer, and the objects its ray goes through (`skip`). */
interface PointerRay extends Pointer {
  skip?: ((o: threeTypes.Object3D) => boolean) | undefined;
}

function hit(roots: readonly threeTypes.Object3D[], camera: threeTypes.Camera, { nx, ny, skip }: PointerRay) {
  at.set(nx, ny);
  ray.setFromCamera(at, camera);
  // a ray meets hidden objects too (a faded cooler, a shroud): skip them
  return ray.intersectObjects([...roots], true).find((h) => shown(h.object) && skip?.(h.object) !== true);
}

/** What is under the pointer. The nearest surface wins, even when it has no id: a wall hides what stands behind it. */
export const pick = (
  roots: readonly threeTypes.Object3D[],
  camera: threeTypes.Camera,
  pointer: Pointer,
): threeTypes.Object3D | null => hit(roots, camera, pointer)?.object ?? null;

/**
 * Where the ray under the pointer meets that nearest surface (world), or null: the camera zooms and pans at its depth. `skip`: an object the ray goes through (a plate
 * that only takes a click over a window: the camera's depth is the surface behind it).
 */
export const pickPoint = (
  roots: readonly threeTypes.Object3D[],
  camera: threeTypes.Camera,
  pointer: PointerRay,
): threeTypes.Vector3 | null => hit(roots, camera, pointer)?.point ?? null;

export function shown(o: threeTypes.Object3D): boolean {
  for (let p: threeTypes.Object3D | null = o; p; p = p.parent) {
    if (!p.visible) {
      return false;
    }
  }
  return true;
}
