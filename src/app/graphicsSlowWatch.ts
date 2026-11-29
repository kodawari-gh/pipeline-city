// The auto-adjust watch that lowers the picture while the frames stay slow.
import { HITCH_S, SETTLE_MS, SLOW_FPS, SLOW_SHARE } from './graphicsWatchRules';

const SLOW_FOR_S = 2.5;

/** Watches the frame times for auto-adjust: frames slower than 30 FPS for 2.5 s, after a settling time (the first bakes are slow on any GPU). */
export class SlowWatch {
  private since = -Infinity;
  private slow = 0;

  /** Start over: the picture has changed, so the first frames say nothing. */
  reset(now: number): void {
    this.since = now;
    this.slow = 0;
  }

  /** A frame that took `real` seconds. True: the frames have stayed slow, the picture should get cheaper. */
  tick(real: number, now: number, fps: number): boolean {
    if (now - this.since < SETTLE_MS) {
      return false;
    }
    const floor = fps ? Math.min(SLOW_FPS, fps * SLOW_SHARE) : SLOW_FPS;
    // a lone hitch (a shader compile, a bake) counts as at most HITCH_S: only slow frames in a row lower the picture
    this.slow = Math.max(0, this.slow + (real > 1 / floor ? Math.min(real, HITCH_S) : -real * 2));
    if (this.slow <= SLOW_FOR_S) {
      return false;
    }
    this.slow = 0;
    return true;
  }
}
