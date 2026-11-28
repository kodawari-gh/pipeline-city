// The showcase viewer's pointers (`pad.ts`), read as on the board and in Build my PC (docs/render/interact.md "Camera"): a drag pans, a right or
// shift drag and two fingers' swipe turn, the wheel and a pinch zoom toward the surface under them, a double click or tap starts over. The part's
// box holds the pan; the turn has no end.
import { Vector3 } from 'three';
import type * as threeTypes from 'three';
import { clamp } from '../live/consts';
import { zoomAbout } from './camera';
import { turnOf } from './gesture';
import type * as gestureTypes from './gesture';
import type * as padTypes from './pad';
import { pickPoint } from './pick';
import { FOV } from './viewframe';
import type * as stateTypes from './viewstate';

/** The turn and zoom limits: all the way round, from just under the floor to straight above; in close enough to read a chip's marking. */
const VIEW_LIMITS = { pitchMin: -0.1, pitchMax: 1.5, zoomMin: 0.06, zoomMax: 2.5 };
const TAN = 2 * Math.tan((FOV * Math.PI) / 360);
const RIGHT = new Vector3(),
  UP = new Vector3(),
  AHEAD = new Vector3(),
  FROM = new Vector3();

/** What the pointers move: the viewer's canvas, camera and view. */
interface Rig {
  el: HTMLElement;
  camera: threeTypes.PerspectiveCamera;
  state: stateTypes.ViewState;
}

/** The part's surface under a client point; on the empty stage, the point of the target's plane there. */
function surfaceAt({ el, camera, state }: Rig, q: gestureTypes.Pt): Vector3 {
  const r = el.getBoundingClientRect(),
    x = q.x - r.left,
    y = q.y - r.top;
  camera.updateMatrixWorld();
  const hit = state.obj
    ? pickPoint([state.obj], camera, {
        nx: (x / Math.max(1, r.width)) * 2 - 1,
        ny: 1 - (y / Math.max(1, r.height)) * 2,
      })
    : null;
  if (hit) {
    return hit.clone();
  }
  const { view, stage } = state,
    k = view.height / Math.max(1, stage.h);
  RIGHT.setFromMatrixColumn(camera.matrixWorld, 0);
  UP.setFromMatrixColumn(camera.matrixWorld, 1);
  return new Vector3(view.x, view.y, view.z)
    .addScaledVector(RIGHT, (x - stage.midX) * k)
    .addScaledVector(UP, (stage.midY - y) * k);
}

/** Pan so the content follows the pointer at the depth of the surface `grip` that the drag holds. */
function panBy({ camera, state }: Rig, grip: Vector3 | null, { dx, dy }: { dx: number; dy: number }): void {
  camera.getWorldDirection(AHEAD);
  const k =
    ((grip ? Math.max(1e-6, FROM.copy(grip).sub(camera.position).dot(AHEAD)) : state.view.height / TAN) * TAN) /
    Math.max(1, state.stage.h);
  RIGHT.setFromMatrixColumn(camera.matrixWorld, 0);
  UP.setFromMatrixColumn(camera.matrixWorld, 1);
  state.pan.addScaledVector(RIGHT, -dx * k).addScaledVector(UP, dy * k);
  state.holdPan();
}

/** Zoom by `k` toward the point `at`. */
function zoomBy({ state }: Rig, at: Vector3, k: number): void {
  const lim = { min: state.base * VIEW_LIMITS.zoomMin, max: state.base * VIEW_LIMITS.zoomMax };
  const z = zoomAbout(state.goal(), at, { k, lim });
  state.pan.set(z.x - state.centre.x, z.y - state.centre.y, z.z - state.centre.z);
  state.holdPan();
  state.zoom = z.height / state.base;
}

export function viewGestures(rig: Rig): padTypes.PadHost {
  const { state } = rig;
  // the surface a drag or a pinch holds (found as it starts: the part follows the pointers there, and a pinch zooms about it)
  let grip: Vector3 | null = null;
  // (any touch holds the turntable still for a moment: `idle`)
  const touch = (): void => {
    state.idle = 0;
  };
  return {
    press: () => {
      touch();
      return null;
    },
    begin: (kind, q) => {
      touch();
      grip = kind === 'turn' ? null : surfaceAt(rig, q);
    },
    pan: (dx, dy) => {
      touch();
      panBy(rig, grip, { dx, dy });
    },
    turn: (dx, dy) => {
      touch();
      const t = turnOf(dx, dy, state.stage.h);
      state.yaw += t.yaw;
      state.pitch = clamp(state.pitch + t.pitch, VIEW_LIMITS.pitchMin, VIEW_LIMITS.pitchMax);
    },
    zoom: (k, q) => {
      touch();
      zoomBy(rig, grip ?? surfaceAt(rig, q), k);
    },
    twist: (rad) => {
      touch();
      state.yaw += rad;
    },
    end: () => {
      grip = null;
    },
    focus: () => {
      state.reset();
    },
  };
}
