// The showcase viewer: one part on a turntable, turned and zoomed by the player (shop preview). It owns a small WebGL context, built on the first
// part and disposed with `dispose`. The camera is the board's orbit (`camera.ts`) with the full turn allowed. Here is its studio; `viewrig.ts`
// runs it on the stage.
import {
  ACESFilmicToneMapping,
  AmbientLight,
  CircleGeometry,
  Color,
  DirectionalLight,
  Mesh,
  MeshStandardMaterial,
  PCFShadowMap,
  PMREMGenerator,
  SRGBColorSpace,
  Scene,
  WebGLRenderer,
} from 'three';
import { effective } from '@/app/graphics';
import { SEG } from './geometry';
import { disposeRenderContext, restoreStudioEnv, studioEnv, trackRender } from './init';
import { mountRig } from './viewrig';
import type * as rigTypes from './viewrig';
import { floorFade, placeStudio } from './viewstudio';

export type { Viewer } from './viewrig';

/** The studio a part is shown in (the showcase, and the stills of the shop's tiles): the room's reflections, a warm key light with its shadow, a cool rim, the floor disc. */
export function studio(antialias: boolean, still = false): rigTypes.Studio {
  const renderer = new WebGLRenderer({ antialias, alpha: true, preserveDrawingBuffer: still }); // (the multisampling is fixed at creation)
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.6;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  const scene = new Scene(),
    pmrem = new PMREMGenerator(renderer);
  scene.environment = studioEnv(pmrem);
  scene.environmentIntensity = 0.55;
  scene.add(new AmbientLight(0xff_ff_ff, 0.25));
  const key = new DirectionalLight(0xff_f0_dc, 2.4),
    rim = new DirectionalLight(0xff_ff_ff, 1.2);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  scene.add(key, key.target, rim, rim.target);
  // the floor of Build my PC's stage (`buildmode3d.ts`: the same roughness and metal), faded out at the rim over the studio's backdrop. This studio's key light
  // is about three times as strong as that stage's, so the paint is as much darker: lit, the two floors come out as one grey
  const floor = new Mesh(
    new CircleGeometry(1, SEG.fineDisc).rotateX(-Math.PI / 2),
    new MeshStandardMaterial({
      color: new Color(0x1c_1c_1e),
      roughness: 0.55,
      metalness: 0.25,
      ...(still ? {} : { transparent: true, alphaMap: floorFade() }),
    }),
  );
  floor.receiveShadow = true;
  scene.add(floor);
  trackRender(renderer, scene);
  return {
    renderer,
    scene,
    pmrem,
    key,
    floor,
    place: (part) => {
      placeStudio({ floor, key, rim }, part);
    },
  };
}

function disposeStudio({ renderer, scene, pmrem, floor }: rigTypes.Studio): void {
  floor.geometry.dispose();
  floor.material.alphaMap?.dispose();
  floor.material.dispose();
  disposeRenderContext({ scene, pmrem, renderer });
}

export function mountViewer(host: HTMLElement): rigTypes.Viewer {
  const set = studio(effective.peek().msaa > 0);
  return mountRig(host, set, {
    restore: () => {
      restoreStudioEnv(set.scene, set.pmrem);
    },
    dispose: () => {
      disposeStudio(set);
    },
  });
}
