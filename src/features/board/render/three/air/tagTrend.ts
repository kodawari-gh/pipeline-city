// Whether the temperature a tag follows climbs or falls.

/** A temperature that moves faster than this (C per second, smoothed) gets an arrow. */
const TREND_C_PER_S = 0.03;

export type Arrow = '' | 'up' | 'down';

export interface Trend {
  temp: number;
  t: number;
  slope: number;
}

/** Smooth the slope with the newest change. A held value keeps the old trend. */
export function step(old: Trend | undefined, temp: number, now: number): Trend {
  if (!old) {
    return { temp, t: now, slope: 0 };
  }
  if (temp === old.temp || now <= old.t) {
    return old;
  }
  const rate = (temp - old.temp) / (now - old.t);
  return { temp, t: now, slope: old.slope * 0.8 + rate * 0.2 };
}

export function arrowOf(slope: number): Arrow {
  if (slope > TREND_C_PER_S) {
    return 'up';
  }
  return slope < -TREND_C_PER_S ? 'down' : '';
}
