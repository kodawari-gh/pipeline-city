/** A rolling window of the last frame intervals (`stats.ts` re-exports it). */

const WINDOW = 120;

/** The last `WINDOW` frame intervals (ms). */
export class FrameWindow {
  private readonly ms: number[] = [];

  push(ms: number): void {
    this.ms.push(ms);
    if (this.ms.length > WINDOW) {
      this.ms.shift();
    }
  }

  avg(): number {
    const n = this.ms.length;
    if (!n) {
      return 0;
    }
    return this.ms.reduce((a, b) => a + b, 0) / n;
  }

  /** Nearest rank: the value at sorted[ceil(0.95 n) - 1]. 0 when empty. */
  p95(): number {
    const n = this.ms.length;
    if (!n) {
      return 0;
    }
    const sorted = this.ms.toSorted((a, b) => a - b);
    return sorted[Math.ceil(0.95 * n) - 1] ?? 0;
  }

  fps(): number {
    const a = this.avg();
    return a > 0 ? 1000 / a : 0;
  }
}
