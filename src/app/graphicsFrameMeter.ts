// The frame rate and the size of the picture, as the running renderer measures them.
import { signal } from '@preact/signals';

/** The frame rate and the size of the picture, measured by the running renderer about twice a second. */
export const frameStats = signal({ fps: 0, ms: 0, w: 0, h: 0 });

/** Counts the frames that are drawn into `frameStats`. */
export class FrameMeter {
  private n = 0;
  private t0 = -1;

  tick(now: number, w: number, h: number): void {
    if (this.t0 < 0) {
      this.t0 = now;
      return;
    }
    this.n++;
    const span = now - this.t0;
    if (span < 500) {
      return;
    }
    frameStats.value = { fps: (this.n * 1000) / span, ms: span / this.n, w, h };
    this.n = 0;
    this.t0 = now;
  }
}
