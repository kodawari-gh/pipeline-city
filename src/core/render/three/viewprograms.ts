// The showcase viewer's wait for a part's programs (`viewrig.ts`).
import type { PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { startPrograms, startShadowPrograms } from './compile';
import { warmLateModels } from './gltf';
import { ProgramGate } from './linkwait';

/** The gate on a new part's programs. */
export function partPrograms(
  { renderer, scene }: { renderer: WebGLRenderer; scene: Scene },
  camera: PerspectiveCamera,
): ProgramGate {
  // a part's programs link before it is drawn (docs/render/load.md): drawn unlinked, the ten and more of a lit part link at that draw and hold the page for 0.4 s
  const programs = new ProgramGate(() => [
    ...startPrograms(renderer, scene, { cam: camera, toCanvas: true }),
    ...startShadowPrograms(renderer, scene, { cam: camera }),
  ]);
  // (a model that comes in after them, a slow network, links its own while it is hidden: `joinModel`)
  warmLateModels(scene, (model) =>
    programs.started
      ? [
          ...startPrograms(renderer, model, { cam: camera, scene, toCanvas: true }),
          ...startShadowPrograms(renderer, scene, { cam: camera, root: model }),
        ]
      : null,
  );
  return programs;
}
