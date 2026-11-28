// The showcase viewer: one part on a turntable, turned and zoomed by the player (shop preview). It owns a small WebGL context, built on the first
// part and disposed with `dispose`. The camera is the board's orbit (`camera.ts`) with the full turn allowed.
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
  PerspectiveCamera,
  SRGBColorSpace,
  Scene,
  WebGLRenderer,
} from 'three';
import type * as threeTypes from 'three';
import { effect } from '@preact/signals';
import { effective, pixelRatio } from '@/app/graphics';
import { startPrograms, startShadowPrograms } from './compile';
import { SEG, anisotropy, refilter } from './geometry';
import { warmLateModels } from './gltf';
import { disposeRenderContext, restoreStudioEnv, studioEnv, trackRender } from './init';
import { ProgramGate } from './linkwait';
import { DrawGate } from './ondemand';
import { attachPad } from './paddom';
import { FOV } from './viewframe';
import type * as frameTypes from './viewframe';
import { viewGestures } from './viewgestures';
import { runFrames } from './viewloop';
import { ViewState } from './viewstate';
import type * as stateTypes from './viewstate';
import { floorFade, placeStudio } from './viewstudio';

export interface Viewer {
  /** Show another part (null: an empty stage). The old one is disposed. */
  setObject: (o: threeTypes.Object3D | null) => void;
  /** Keep the part clear of the panels over the stage (Gallery: the categories and the dock). Zero all round: the whole stage. */
  setInsets: (i: stateTypes.StageInsets) => void;
  /** Back to the first view. */
  reset: () => void;
  setAutoTurn: (on: boolean) => void;
  resize: () => void;
  dispose: () => void;
}

/** The shadow map's side by the shadow quality (Off, Low, Med, High, Ultra). */
const SHADOW_PX = [1, 512, 1024, 2048, 4096];

/** A part's studio: its renderer, scene and lights. */
interface Studio {
  renderer: WebGLRenderer;
  scene: Scene;
  pmrem: PMREMGenerator;
  key: DirectionalLight;
  floor: Mesh<CircleGeometry, MeshStandardMaterial>;
  place: (part: frameTypes.Part) => void;
}

/** The studio a part is shown in (the showcase, and the stills of the shop's tiles): the room's reflections, a warm key light with its shadow, a cool rim, the floor disc. */
export function studio(antialias: boolean, still = false): Studio {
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

/** The gate on a new part's programs. */
function partPrograms({ renderer, scene }: Studio, camera: PerspectiveCamera): ProgramGate {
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

/** A mounted viewer. */
interface Rig {
  host: HTMLElement;
  set: Studio;
  camera: PerspectiveCamera;
  state: ViewState;
  programs: ProgramGate;
  // drawn on demand (docs/render/load.md): a still part draws no frame; a new part, size or setting, a baked tile or a camera move draws one
  demand: DrawGate;
}

function showPart({ set, state, programs, demand }: Rig, o: threeTypes.Object3D | null): void {
  state.swap(set.scene, o);
  programs.reset();
  set.place(state);
  state.refit();
  state.view = state.goal();
  demand.ask();
}

function layOut({ host, camera, state, demand }: Rig): void {
  state.layout(camera, host);
  demand.ask();
}

function resize(rig: Rig): void {
  rig.set.renderer.setSize(Math.max(1, rig.host.clientWidth), Math.max(1, rig.host.clientHeight), false);
  layOut(rig); // (a new size clears the canvas: the layout asks for a frame)
}

/** Follow the graphics settings (`app/graphics.ts`): the pixels drawn, the brightness, the shadows and the texture filtering. Returns the stop. */
function followSettings(rig: Rig): () => void {
  const { renderer, scene, key } = rig.set;
  return effect(() => {
    const g = effective.value;
    renderer.setPixelRatio(pixelRatio(g.scale));
    renderer.toneMappingExposure = 1.6 * g.brightness;
    renderer.shadowMap.enabled = g.shadows > 0;
    const px = SHADOW_PX[g.shadows] ?? 1024;
    if (key.shadow.mapSize.x !== px) {
      key.shadow.mapSize.set(px, px);
      key.shadow.map?.dispose();
      key.shadow.map = null;
    }
    if (g.filtering !== anisotropy()) {
      refilter(scene, g.filtering);
    }
    resize(rig);
  });
}

/** The dev handle on the viewer (`window.__viewer`). */
function exposeViewer({ camera, state }: Rig): void {
  Object.assign(globalThis, {
    __viewer: {
      goal: () => state.goal(),
      view: () => state.view,
      camera,
      size: () => state.size,
      centre: () => state.centre,
    },
  });
}

function disposeViewer({ set: { renderer, scene, pmrem, floor }, state }: Rig): void {
  state.release();
  floor.geometry.dispose();
  floor.material.alphaMap?.dispose();
  floor.material.dispose();
  disposeRenderContext({ scene, pmrem, renderer });
}

function viewerOf(rig: Rig, dispose: () => void): Viewer {
  const { state } = rig;
  return {
    setObject: (o) => {
      showPart(rig, o);
    },
    reset: () => {
      state.reset();
    },
    resize: () => {
      resize(rig);
    },
    setInsets: (i) => {
      state.ins = i;
      layOut(rig);
    },
    setAutoTurn: (on) => {
      state.auto = on;
    },
    dispose,
  };
}

export function mountViewer(host: HTMLElement): Viewer {
  const set = studio(effective.peek().msaa > 0),
    camera = new PerspectiveCamera(FOV, 1, 1, 100_000),
    { renderer, scene, pmrem } = set,
    el = renderer.domElement;
  set.floor.visible = false; // flat studio (SPEC 5.8): no floor disc, no glow, the stage shows its flat colour
  renderer.setPixelRatio(pixelRatio(effective.peek().scale));
  el.style.cssText = 'width:100%;height:100%;display:block'; // (the pad takes the fingers: `attachPad`)
  host.appendChild(el);
  const state = new ViewState(),
    demand = new DrawGate(),
    programs = partPrograms(set, camera),
    rig: Rig = { host, set, camera, state, programs, demand },
    stopSettings = followSettings(rig),
    pad = attachPad(el, viewGestures({ el, camera, state }));
  if (import.meta.env.DEV) {
    exposeViewer(rig);
  }
  // a restored context lost the studio's environment map: made again, then a frame
  el.addEventListener('webglcontextrestored', () => {
    restoreStudioEnv(scene, pmrem);
    programs.reset();
    demand.ask();
  });
  resize(rig);
  const stopFrames = runFrames({ renderer, scene, camera, state, programs, demand });
  return viewerOf(rig, () => {
    stopFrames();
    stopSettings();
    pad.dispose();
    disposeViewer(rig);
  });
}
