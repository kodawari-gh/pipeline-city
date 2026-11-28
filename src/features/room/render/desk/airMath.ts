// Small sums of the airflow lens (`airflow.ts`): points, paths and the air's colour.
import type * as layout from '@/features/board/render/layout/layout';
import type { Pt } from './airTypes';

export const mid = (r: layout.Rect): Pt => [r.x + r.w / 2, r.y + r.h / 2];
const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
export const deg = (t: number): string => `${Math.round(t)}°C`;
export const dist = (a: Pt, b: Pt): number => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** The first `max` world units of a path. */
export function clipPath(pts: Pt[], max: number): Pt[] {
  const out: Pt[] = pts.slice(0, 1);
  let run = 0;
  for (const [k, b] of pts.slice(1).entries()) {
    const a = pts[k] ?? b,
      d = dist(a, b);
    if (run + d >= max) {
      const f = d > 0 ? (max - run) / d : 0;
      out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
      return out;
    }
    out.push(b);
    run += d;
  }
  return out;
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const hex = (n: number): string => Math.round(n).toString(16).padStart(2, '0');
const COOL: [number, number, number] = [0x6f, 0xd6, 0xff],
  WARM: [number, number, number] = [0xff, 0xb8, 0x4a],
  HOT: [number, number, number] = [0xff, 0x45, 0x38];
/** Air colour by heat: blue, amber, red. */
export function airColor(h: number): string {
  const t = clamp01(h),
    [a, b, f] = t < 0.5 ? ([COOL, WARM, t * 2] as const) : ([WARM, HOT, (t - 0.5) * 2] as const);
  return `#${hex(lerp(a[0], b[0], f))}${hex(lerp(a[1], b[1], f))}${hex(lerp(a[2], b[2], f))}`;
}
