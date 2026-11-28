// The auto-adjust watch that picks a performance tier: one window of frames, one decision.
import { HITCH_S, SETTLE_MS, SLOW_FPS, SLOW_SHARE } from './graphicsWatchRules';

const TIER_WINDOW_S = 4,
  TIER_WORK_SHARE = 0.35,
  TIER_HOLD = 0.9;

/** A drawn frame of `real` seconds (its own `rawDt`) whose callback took `workMs`, at `now` (ms). */
export interface TierFrame {
  real: number;
  workMs: number;
  now: number;
}

/**
 * Reads one window (4 s of frame time) of drawn frames after the settle time and makes one decision, then stops.
 * Down: the rate over each drawn frame's own time (`rawDt`, at most 0.15 s each, so a lone hitch counts little) is under 30 fps or under 0.8 x the limit.
 * An idle tick between two drawn frames adds nothing there: a screen that draws only on change (the title) on a fast device is not slow.
 * Up: that rate and the wall rate (drawn frames over the unclamped gaps between them, idle ticks and stalls included) both hold 0.9 x the limit,
 * and the mean frame work (CPU ms in the frame callback) is under 35% of the frame budget. The wall rate only blocks up, it never gives down.
 */
export class TierWatch {
  private since = -Infinity;
  private prev = -1;
  private wall = 0; // seconds between the counted drawn frames, unclamped (blocks up only)
  private time = 0; // each counted frame's own rawDt, at most HITCH_S (down, and the window)
  private work = 0;
  private n = 0;
  private done = false;

  reset(now: number): void {
    this.since = now;
    this.prev = -1;
    this.wall = 0;
    this.time = 0;
    this.work = 0;
    this.n = 0;
  }

  /** Counts a drawn frame, with the loop held to `fps`. Returns the one decision, once. */
  tick({ real, workMs, now }: TierFrame, fps: number): 'down' | 'up' | null {
    if (this.done || now - this.since < SETTLE_MS) {
      return null;
    }
    if (this.prev < 0) {
      this.prev = now;
      return null;
    }
    this.wall += (now - this.prev) / 1000;
    this.prev = now;
    this.time += Math.min(real, HITCH_S);
    this.work += workMs;
    this.n++;
    if (this.time < TIER_WINDOW_S) {
      return null;
    }
    this.done = true;
    const limit = fps || 60,
      rate = this.n / this.time,
      budget = 1000 / limit;
    if (rate < Math.min(SLOW_FPS, limit * SLOW_SHARE)) {
      return 'down';
    }
    if (
      rate >= limit * TIER_HOLD &&
      this.n / this.wall >= limit * TIER_HOLD &&
      this.work / this.n < budget * TIER_WORK_SHARE
    ) {
      return 'up';
    }
    return null;
  }
}
