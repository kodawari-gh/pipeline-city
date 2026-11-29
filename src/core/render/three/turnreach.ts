// How far a turn of the orbit camera may go in a room (docs/render/interact.md "Camera"). Pure maths: the room's say comes in as `fit`.
import { distanceOf, eyeOf } from './camera';
import type * as cameraTypes from './camera';

/**
 * How much a turn may change the view before the room has stopped it. The height of the view may change by this share (the eye next to a wall or a piece of
 * furniture has run out of room to back off: `keepInside` would shrink the view into it); and one step of the turn may move the eye this much more than the
 * plain orbit would, in shares of its distance (the line of sight comes to a piece's edge: `keepInside` would put the eye in front of it, or on its far side, at once).
 */
const TURN_SLACK = 0.2,
  TURN_JUMP = 4,
  TURN_JUMP_PLAIN = 0.004;

interface Angles {
  yaw: number;
  pitch: number;
}

/** A turn of the view `base` from the angles `from`: `fit` is the room's say on a view, `calm` whether one step of the turn passes. */
interface Turn {
  base: cameraTypes.OrbitView;
  from: Angles;
  fit: (v: cameraTypes.OrbitView) => cameraTypes.OrbitView;
  calm: (a: cameraTypes.OrbitView, b: cameraTypes.OrbitView, arc: number) => boolean;
}

/** The angles a turn reaches on the straight way to `end`: `end` itself (the same object) if every step passes. */
function turnAlong({ base, from, fit, calm }: Turn, end: Angles): Angles {
  const at = (t: number) => ({
    yaw: from.yaw + (end.yaw - from.yaw) * t,
    pitch: from.pitch + (end.pitch - from.pitch) * t,
  });
  const span = Math.hypot(end.yaw - from.yaw, end.pitch - from.pitch),
    N = Math.max(6, Math.ceil(span / 0.02));
  let lo = 0,
    seen = fit({ ...base, ...from }),
    hi = 1;
  for (let i = 1; i <= N; i++) {
    const c = fit({ ...base, ...at(i / N) });
    if (!calm(seen, c, span / N)) {
      hi = i / N;
      break;
    }
    lo = i / N;
    seen = c;
  }
  if (hi === 1 && lo === 1) {
    return end;
  }
  for (let i = 0; i < 8; i++) {
    const t = (lo + hi) / 2,
      c = fit({ ...base, ...at(t) });
    if (calm(seen, c, span * (t - lo))) {
      lo = t;
      seen = c;
    } else {
      hi = t;
    }
  }
  return at(lo);
}

/**
 * The angles a turn reaches. The view `base` turns about its target from the angles `from` toward the angles `to` (both inside the limits); `fit` is
 * the room's say on a view (`keepInside`). The turn goes all the way if the room leaves the view at about the height `ref` all along the step, and the
 * eye moves as a plain orbit moves it (a few times the arc, no jump); else it stops where it last did (found by stepping along it, then halving): a wall
 * or a piece of furniture stops a turn, it never shrinks the view into it or throws the eye to the far side of it. The step is short (a pointer event),
 * and each stops at the end of the one before, so the view never snaps back. Stopped, it slides: the yaw alone, or the pitch alone, whichever goes farther
 * (as a pan slides along a wall).
 */
export function turnReach(
  base: cameraTypes.OrbitView,
  { from, to }: { from: Angles; to: Angles },
  { fit, ref = fit(base).height }: { fit: (v: cameraTypes.OrbitView) => cameraTypes.OrbitView; ref?: number },
): Angles {
  const calm = (a: cameraTypes.OrbitView, b: cameraTypes.OrbitView, arc: number): boolean => {
    if (b.height < ref * (1 - TURN_SLACK) || b.height > ref * (1 + TURN_SLACK)) {
      return false;
    }
    const p = eyeOf(a),
      q = eyeOf(b);
    return Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) <= distanceOf(a) * (TURN_JUMP * arc + TURN_JUMP_PLAIN);
  };
  const turn = { base, from, fit, calm };
  const along = (end: Angles): Angles => turnAlong(turn, end);
  const whole = along(to);
  if (whole === to) {
    return to;
  }
  const run = (a: Angles) => Math.hypot(a.yaw - from.yaw, a.pitch - from.pitch);
  const yawOnly = along({ yaw: to.yaw, pitch: from.pitch }),
    pitchOnly = along({ yaw: from.yaw, pitch: to.pitch });
  const best = run(pitchOnly) > run(yawOnly) ? pitchOnly : yawOnly;
  return run(best) > run(whole) ? best : whole;
}
