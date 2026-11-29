// A mounted showcase viewer (`viewer.ts` makes its studio): the canvas on its host, the camera, the player's gestures and the frames.
import { PerspectiveCamera } from 'three';
import type * as threeTypes from 'three';
import { effective, pixelRatio } from '@/app/graphics';
import { DrawGate } from './ondemand';
import { attachPad } from './paddom';
import { FOV } from './viewframe';
import type * as frameTypes from './viewframe';
import { viewGestures } from './viewgestures';
import { runFrames } from './viewloop';
import { partPrograms } from './viewprograms';
import { followSettings } from './viewsettings';
import { ViewState } from './viewstate';
import type * as stateTypes from './viewstate';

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

/** A part's studio: its renderer, scene and lights. */
export interface Studio {
  renderer: threeTypes.WebGLRenderer;
  scene: threeTypes.Scene;
  pmrem: threeTypes.PMREMGenerator;
  key: threeTypes.DirectionalLight;
  floor: threeTypes.Mesh<threeTypes.CircleGeometry, threeTypes.MeshStandardMaterial>;
  place: (part: frameTypes.Part) => void;
}

/** What a studio does for its viewer when its context comes back, and at the end. */
export interface StudioLife {
  restore: () => void;
  dispose: () => void;
}

/** A mounted viewer. */
interface Rig {
  host: HTMLElement;
  set: Studio;
  camera: PerspectiveCamera;
  state: ViewState;
  programs: ReturnType<typeof partPrograms>;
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

/** Put `set` on `host` and run it until the viewer is disposed. */
export function mountRig(host: HTMLElement, set: Studio, life: StudioLife): Viewer {
  const camera = new PerspectiveCamera(FOV, 1, 1, 100_000),
    { renderer, scene } = set,
    el = renderer.domElement;
  set.floor.visible = false; // flat studio (SPEC 5.8): no floor disc, no glow, the stage shows its flat colour
  renderer.setPixelRatio(pixelRatio(effective.peek().scale));
  el.style.cssText = 'width:100%;height:100%;display:block'; // (the pad takes the fingers: `attachPad`)
  host.append(el);
  const state = new ViewState(),
    demand = new DrawGate(),
    programs = partPrograms(set, camera),
    rig: Rig = { host, set, camera, state, programs, demand },
    stopSettings = followSettings(set, () => {
      resize(rig);
    }),
    pad = attachPad(el, viewGestures({ el, camera, state }));
  if (import.meta.env.DEV) {
    exposeViewer(rig);
  }
  // a restored context lost the studio's environment map: made again, then a frame
  el.addEventListener('webglcontextrestored', () => {
    life.restore();
    programs.reset();
    demand.ask();
  });
  resize(rig);
  const stopFrames = runFrames({ renderer, scene, camera, state, programs, demand });
  return viewerOf(rig, () => {
    stopFrames();
    stopSettings();
    pad.dispose();
    state.release();
    life.dispose();
  });
}
