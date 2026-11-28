// The frame loop's limit: `loopLimit` gives it and `FrameGate` holds the loop to it.

/** Holds a frame loop to `fps`. It skips frames of the screen's own rate and keeps the remainder, so a limit of 60 on a 144 Hz screen is 60 and not 48. */
export class FrameGate {
  private last = -Infinity;

  /** May this frame draw? The millisecond of slack keeps a limit equal to the screen's rate from dropping every other frame to timer jitter. */
  ready(now: number, fps: number): boolean {
    if (!fps) {
      this.last = now;
      return true;
    }
    const step = 1000 / fps,
      gone = now - this.last;
    if (gone < step - 1) {
      return false;
    }
    // (a frame inside the slack owes its share of a step to the next one)
    this.last = this.nextLast(now, gone, step);
    return true;
  }

  private nextLast(now: number, gone: number, step: number): number {
    if (!Number.isFinite(gone)) {
      return now;
    }
    return gone < step ? this.last + step : now - ((gone - step) % step);
  }
}

/** The frame limit while the page has lost the focus. */
const AWAY_FPS = 30;

/**
 * The frame loop's limit, from the player's own `fps`: lowered to 30 only while the page has lost the focus, so the GPU and its fans rest. Time
 * without input lowers nothing (owner decision): a player who watches the city run keeps the full rate. A frame with nothing new is skipped elsewhere.
 */
export function loopLimit(fps: number, focused: boolean): number {
  if (focused) {
    return fps;
  }
  return fps && fps < AWAY_FPS ? fps : AWAY_FPS;
}
