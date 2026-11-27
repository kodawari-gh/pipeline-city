// The figures of one measured window of `tools/bench3d.mjs`.

/**
 * @typedef {ReturnType<typeof sum> & { profile?: ReturnType<typeof import('./bench3d-profile.mjs').hottest>;
 *   hover?: string; outline?: boolean }} Result
 */

const pct = (/** @type {number[]} */ sorted, /** @type {number} */ k) =>
  sorted.length > 0 ? (sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * k))] ?? 0) : 0;

export const round = (/** @type {number} */ v, /** @type {number} */ d = 1) => Math.round(v * 10 ** d) / 10 ** d;

export const total = (/** @type {number[]} */ values) => {
  let all = 0;
  for (const v of values) {
    all += v;
  }
  return all;
};

/** The ms of each part for one frame, the largest first. */
const per = (/** @type {Record<string, number>} */ map, /** @type {number} */ n) =>
  Object.fromEntries(
    Object.entries(map)
      .map(/** @returns {[string, number]} */ ([k, v]) => [k, round(v / Math.max(1, n), 2)])
      .toSorted((a, b) => b[1] - a[1]),
  );

/** The report of a window that took `ms`. @param {import('./bench3d-probe.mjs').Recording} r @param {number} ms */
export function sum(r, ms) {
  const f = r.frames.toSorted((a, b) => a - b);
  const mean = total(f) / Math.max(1, f.length);
  const n = r.drawn > 0 ? r.drawn : f.length;
  return {
    ms: Math.round(ms),
    frames: f.length,
    fps: round(f.length > 0 ? 1000 / mean : 0),
    p50: round(pct(f, 0.5)),
    p95: round(pct(f, 0.95)),
    p99: round(pct(f, 0.99)),
    max: round(f.at(-1) ?? 0),
    over33: f.filter((x) => x > 33.4).length,
    over100: f.filter((x) => x > 100).length,
    longMs: total(r.long),
    longMax: Math.max(0, ...r.long),
    rebuilds: r.rebuilds,
    scenes: round(r.scenes / n, 2),
    shadows: round(r.shadows / n, 2),
    calls: Math.round(r.calls / n),
    ktris: Math.round(r.tris / n / 1000),
    programs: r.programs,
    cpu: per(r.cpu, n),
    gpu: per(r.gpu, n),
  };
}
