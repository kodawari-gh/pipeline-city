// The curve through a motion's keys (buildmotion.ts).
import type { Motion } from './types';

/**
 * One motion's channels (x, y, z, turn, slide) as a monotone cubic through its keys (Fritsch–Carlson, the end slopes 0): a part that goes on the same
 * way from one key to the next keeps its speed through the key instead of stopping at it (a cooler eased off its paste flows into the lift). A channel
 * that stops or turns back at a key stops there (a slide out of a rear opening, then a lift), and nothing overshoots its keys. One key alone is the
 * old smoothstep.
 */
interface Curve {
  t: number[];
  v: number[][];
  d: number[][];
}
const CHANNELS = 5,
  curves = new WeakMap<Motion, Curve>();
const item = (a: readonly number[], i: number): number => a[i] ?? 0;

/** The slope of one channel `y` at each key time `t`. */
function slopes(t: readonly number[], y: readonly number[]): number[] {
  const s = Array.from({ length: t.length }, () => 0);
  for (let i = 1; i < t.length - 1; i++) {
    const h0 = item(t, i) - item(t, i - 1),
      h1 = item(t, i + 1) - item(t, i);
    if (h0 <= 0 || h1 <= 0) {
      continue;
    }
    const d0 = (item(y, i) - item(y, i - 1)) / h0,
      d1 = (item(y, i + 1) - item(y, i)) / h1;
    // (the weighted harmonic mean of the two secants: zero where the channel stops or turns back, never steep enough to overshoot)
    if (d0 * d1 > 0) {
      s[i] = (3 * (h0 + h1)) / ((2 * h1 + h0) / d0 + (h1 + 2 * h0) / d1);
    }
  }
  return s;
}

export function curveOf(m: Motion): Curve {
  const had = curves.get(m);
  if (had) {
    return had;
  }
  const t = [0];
  let end = 0;
  for (const key of m.keys) {
    end += key.sec;
    t.push(end);
  }
  const rows = m.keys.map((key) => [key.at[0], key.at[1], key.at[2], key.turn ?? 0, key.slide ?? 0]);
  const v = Array.from({ length: CHANNELS }, (_, j) => [0, ...rows.map((row) => item(row, j))]);
  const d = v.map((y) => slopes(t, y));
  const c = { t, v, d };
  curves.set(m, c);
  return c;
}

/** A cubic Hermite segment from y0 (slope m0) to y1 (slope m1) over `h` seconds, at `u` (0..1) of the way. */
export function hermite(
  { y0, y1, m0, m1 }: { y0: number; y1: number; m0: number; m1: number },
  h: number,
  u: number,
): number {
  const u2 = u * u,
    u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * y0 + (u3 - 2 * u2 + u) * h * m0 + (3 * u2 - 2 * u3) * y1 + (u3 - u2) * h * m1;
}
