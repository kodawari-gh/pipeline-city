// The showcase viewer's frame loop (`viewer.ts`), drawn on demand (docs/render/load.md).
import type * as threeTypes from 'three';
import { effective, FrameGate } from '@/app/graphics';
import type * as linkTypes from './linkwait';
import { STILL_PX, ViewWatch, frameDt } from './ondemand';
import type * as demandTypes from './ondemand';
import { aim } from './viewframe';
import type * as stateTypes from './viewstate';

/** What the loop draws. */
interface Loop {
  renderer: threeTypes.WebGLRenderer;
  scene: threeTypes.Scene;
  camera: threeTypes.PerspectiveCamera;
  state: stateTypes.ViewState;
  programs: linkTypes.ProgramGate;
  demand: demandTypes.DrawGate;
}

/** One tick: the view eases, the part does its work, and a frame is drawn if the picture moved. */
function drawFrame(loop: Loop, moved: ViewWatch, { now, dt }: { now: number; dt: number }): void {
  const { renderer, scene, camera, state, demand } = loop;
  state.tick(dt);
  const W = renderer.domElement.width,
    H = renderer.domElement.height;
  aim(camera, { view: state.view, aspect: W / Math.max(1, H) }, state);
  for (const h of state.hooks) {
    h.frame?.(camera, H);
  }
  // (the turntable and an eased drag move the picture; at rest it stands)
  if (!demand.want(now, moved.shift(camera, W, H, camera.near, camera.far) >= STILL_PX)) {
    return;
  }
  // (the programs of a new part first: the ticks until they have linked draw nothing and ask again, the page alive)
  if (!loop.programs.ready()) {
    demand.ask();
    return;
  }
  renderer.render(scene, camera);
  moved.mark(camera, W, H);
}

/** Run the loop at the settings' frame rate. Returns its stop. */
export function runFrames(loop: Loop): () => void {
  const gate = new FrameGate(),
    moved = new ViewWatch();
  let last = performance.now(),
    raf = 0,
    dead = false;
  const frame = (now: number): void => {
    if (dead) {
      return;
    }
    raf = requestAnimationFrame(frame);
    if (!gate.ready(now, effective.peek().fps)) {
      return;
    }
    const dt = frameDt(now, last);
    last = now;
    drawFrame(loop, moved, { now, dt });
  };
  raf = requestAnimationFrame(frame);
  return () => {
    dead = true;
    cancelAnimationFrame(raf);
  };
}
