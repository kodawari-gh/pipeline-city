// The still of a part on a shop tile (`tools/stills.mjs` bakes them).
import { Box3, PerspectiveCamera, Vector3 } from 'three';
import type * as threeTypes from 'three';
import { disposeRenderContext } from './init';
import { studio } from './viewer';
import { FOV, stillView } from './viewframe';
import { disposeTree, readyPart } from './viewstudio';

/** Draw `frames` times, 120 ms apart. */
async function settle(draw: () => void, frames: number): Promise<void> {
  if (frames === 0) {
    return;
  }
  draw();
  await new Promise<void>((resolve) => {
    setTimeout(resolve, 120);
  });
  await settle(draw, frames - 1);
}

/** A 2D copy of the canvas `from`, `w` x `h` pixels. */
function copyOf(from: HTMLCanvasElement, w: number, h: number): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const g = out.getContext('2d');
  if (!g) {
    throw new Error('no 2D context for the still');
  }
  g.drawImage(from, 0, 0);
  return out;
}

/**
 * The still of a part: the showcase's first view of it, in the same studio without the floor, on a clear ground, `w` x `h` pixels. The part is
 * disposed after.
 */
export async function renderStill(o: threeTypes.Object3D, w: number, h: number): Promise<HTMLCanvasElement> {
  const { renderer, scene, pmrem, key, floor, place } = studio(true, true),
    camera = new PerspectiveCamera(FOV, w / h, 1, 100_000);
  renderer.setPixelRatio(1);
  renderer.setSize(w, h, false);
  key.shadow.mapSize.set(2048, 2048);
  floor.visible = false;
  const hooks = readyPart(o);
  for (const k of hooks) {
    k.open?.();
  }
  scene.add(o);
  const b = new Box3().setFromObject(o);
  place({ size: b.getSize(new Vector3()), centre: b.getCenter(new Vector3()) });
  stillView(camera, w / h, b);
  // (a part's baked art comes in over a few frames: render until it has)
  await settle(() => {
    for (const k of hooks) {
      k.frame?.(camera, h);
    }
    renderer.render(scene, camera);
  }, 8);
  const out = copyOf(renderer.domElement, w, h);
  scene.remove(o);
  for (const k of hooks) {
    k.dispose?.();
  }
  disposeTree(o);
  floor.geometry.dispose();
  floor.material.dispose();
  disposeRenderContext({ scene, pmrem, renderer });
  return out;
}
