// Draw on demand (docs/render/load.md): a still view draws no frame. The loop still runs each tick, so clocks, eases and timers keep
// their rate; only the GPU draw waits. A WebGL canvas keeps its last picture until the next draw into it (a resize clears it: ask).
export { ViewWatch } from './viewwatch';

/** A view that moves less than this many device pixels anywhere on screen since the last draw looks the same. */
export const STILL_PX = 0.5;
/** Scene changes that come in a row (baked tiles) draw as one frame each this many ms, when nothing else draws (`DrawGate.want`, `more`). */
export const BATCH_MS = 200;

let changes = 0;
/** Something changed a scene out of any frame's own work (a baked tile, a model that loaded): every gate draws its next tick. */
export function sceneChanged(): void {
  changes++;
}

/**
 * The "needs a frame" signal: a one-shot ask (a change), a busy source (an animation that plays), a time-limited keep, or a `sceneChanged`
 * since the last tick.
 */
export class DrawGate {
  private asked = true;
  private was = false;
  private until = -Infinity;
  private seen = changes;
  private drew = -Infinity;
  /** The last drawn tick had a change (an ask or a `sceneChanged`), not only a busy source or a keep. */
  forced = false;

  /** Something changed: draw the next tick. */
  ask(): void {
    this.asked = true;
  }

  /** Keep drawing until `now + ms` (after input, or for a fade with no other source). */
  keep(now: number, ms: number): void {
    this.until = Math.max(this.until, now + ms);
  }

  /**
   * Draw this tick? `busy` says an animation plays now. One more frame follows the last busy tick, so the end pose shows. `more` says that
   * more scene changes are on their way (a bake queue with jobs): with no other reason, the changes wait and draw as one frame each
   * `BATCH_MS`. The last one (`more` false) draws at once.
   */
  want(now: number, busy = false, more = false): boolean {
    const changed = this.seen !== changes,
      hard = this.asked || busy || this.was || now < this.until;
    if (!hard && !changed) {
      return false;
    }
    if (!hard && more && now - this.drew < BATCH_MS) {
      return false; // (the change stays unseen: a later tick draws it)
    }
    this.forced = this.asked || changed;
    this.seen = changes;
    this.asked = false;
    this.was = busy;
    this.drew = now;
    return true;
  }
}

/**
 * The seconds from `last` to `now` (both ms), clamped to [0, cap]. A frame's timestamp can be earlier than a `performance.now()` stored as
 * `last`, so a negative step is no step.
 */
export function frameDt(now: number, last: number, cap = 0.1): number {
  return Math.min(cap, Math.max(0, (now - last) / 1000));
}
