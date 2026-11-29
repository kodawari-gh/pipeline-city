// The motion of a plug held, slid in, pulled out or run along its cable (plughand3d.ts): pure functions of time and screen distance.

/** Screen distances (px) from the point in front of the socket: the plug squares up from FAR_PX in, and snaps inside SNAP_PX. */
export const SNAP_PX = 70,
  FAR_PX = 260;
/** Pointer travel (px) that pops a seated plug free. */
export const POP_PX = 90;
/** Seconds: the slide in (at the least), the click. */
const INSERT_S = 0.18;
export const CLICK_S = 0.05;

/** One step of a critically damped spring toward `to.goal` at `to.w` per second, exact for any dt: the new value and velocity. */
export function springStep(
  from: { x: number; v: number },
  to: { goal: number; w: number },
  dt: number,
): [number, number] {
  const { goal, w } = to,
    e = from.x - goal,
    k = from.v + w * e,
    d = Math.exp(-w * dt);
  return [goal + (e + k * dt) * d, (from.v - w * k * dt) * d];
}

/** How long a plug takes to slide in over `engage` units: longer for a long run (a mains plug fed through the desk). */
export const insertTime = (engage: number): number => Math.min(0.4, INSERT_S * Math.max(1, engage / 300));

/** Seconds a cable of this length (the mean of its strands') takes to run out of its hole to its end, or to be taken back: a longer one is a longer run. */
export const reelTime = (len: number): number => Math.min(1.8, 0.5 + len / 2600);

/**
 * How far along its run a cable is `t` seconds in (0 to 1). A run takes `run` seconds, eased at both ends, up to the share `pre` of the way; a push-in (`push` more
 * seconds, 0 for none) then takes the plug the rest of the way, speeding into the latch as `insertOffset` does. `pre` 1 and no push: the run alone.
 */
export function reelShare(t: number, { run, push, pre }: { run: number; push: number; pre: number }): number {
  if (t < run || push <= 0) {
    const u = Math.min(1, Math.max(0, t / run));
    return pre * u * u * (3 - 2 * u);
  }
  const u = Math.min(1, (t - run) / push);
  return pre + (1 - pre) * u * u;
}

/** How far out of its socket a plug sliding in is at `t` (its engage's share, 1 to 0, speeding into the latch), then the click's nudge past 0. */
export function insertOffset(t: number, dur = INSERT_S): number {
  if (t < dur) {
    const u = t / dur;
    return 1 - u * u;
  }
  return -0.06 * Math.sin(Math.PI * Math.min(1, (t - dur) / CLICK_S));
}

/** A seated plug pulled `travel` px: how far it has come out (its engage's share: slowly, against the latch) and whether it has popped free. */
export function pullOffset(travel: number): { out: number; popped: boolean } {
  const u = Math.min(1, Math.max(0, travel) / POP_PX);
  return { out: 0.55 * u * u, popped: travel >= POP_PX };
}

/** How square to its socket a held plug turns: 0 farther than FAR_PX on screen, 1 inside SNAP_PX. */
export function snapWeight(px: number): number {
  const u = Math.min(1, Math.max(0, (FAR_PX - px) / (FAR_PX - SNAP_PX)));
  return u * u * (3 - 2 * u);
}
