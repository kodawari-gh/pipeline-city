// The table `tools/bench-modes.mjs` prints, and the row of each window it writes to the JSON file.
import { BUDGET } from './bench-modes-config.mjs';

/** @typedef {import('./bench-modes-probe.mjs').Sample} Sample */
/** @typedef {Awaited<ReturnType<typeof import('./bench-modes-memory.mjs').memory>>} PageMemory */
/** @typedef {{ preset: string; mode: string; view: string }} Label */
/** @typedef {ReturnType<typeof rowOf>} Row */

const pct = (/** @type {number[]} */ a, /** @type {number} */ k) =>
  a[Math.min(a.length - 1, Math.floor(a.length * k))] ?? 0;
const r1 = (/** @type {number} */ v) => Math.round(v * 10) / 10;
const r2 = (/** @type {number} */ v) => Math.round(v * 100) / 100;
const mb = (/** @type {number} */ b) => (b / 1_048_576).toFixed(1);
const total = (/** @type {number[]} */ values) => {
  let sum = 0;
  for (const v of values) {
    sum += v;
  }
  return sum;
};
const meanOf = (/** @type {number[]} */ values) => total(values) / Math.max(1, values.length);

// the frames that drew: their rate, their intervals and the GPU ms each (all the GPU work of the window over the drawn frames)
function drawnOf(/** @type {Sample} */ s) {
  const d = s.drawn.toSorted((a, b) => a - b);
  const mean = meanOf(d);
  const g = s.gpu.toSorted((a, b) => a - b);
  return {
    over16: r1((100 * d.filter((x) => x > BUDGET).length) / Math.max(1, d.length)),
    drawnMean: r1(mean),
    drawn: s.nd,
    drawnFps: r1(d.length > 0 ? 1000 / mean : 0),
    drawnP50: r1(pct(d, 0.5)),
    drawnP95: r1(pct(d, 0.95)),
    drawnMax: r1(d.at(-1) ?? 0),
    gpuMs: s.timer ? r2(total(g) / Math.max(1, s.nd)) : null,
    gpuP95: s.timer ? r2(pct(g, 0.95)) : null,
  };
}

/** The row of one window. @param {Label} label @param {Sample} s */
export function rowOf(label, s) {
  const f = s.frames.toSorted((a, b) => a - b);
  const mean = meanOf(f);
  const n = Math.max(1, f.length);
  return {
    ...label,
    fps: r1(f.length > 0 ? 1000 / mean : 0),
    p50: r1(pct(f, 0.5)),
    p95: r1(pct(f, 0.95)),
    max: r1(f.at(-1) ?? 0),
    longMs: Math.round(s.long),
    calls: Math.round(s.calls / n),
    ktris: Math.round(s.tris / n / 1000),
    pixels: s.pixels,
    shown: s.shown,
    contexts: s.contexts,
    by: s.by.map((b) => ({
      px: `${b.w}x${b.h}`,
      calls: Math.round(b.calls / n),
      ktris: Math.round(b.tris / n / 1000),
      drawn: b.drawn,
    })),
    ...drawnOf(s),
  };
}

/** The table's column titles. */
export function head() {
  const left = ['mode'.padEnd(9), 'preset'.padEnd(8), 'view'.padEnd(8)];
  const right = ['FPS', 'p50', 'p95', 'max', 'dFPS', 'dp50', 'dp95', 'gpu', 'long', 'calls', 'ktri'];
  return `${[...left, ...right.map((t) => t.padStart(7))].join('')}  px/contexts`;
}

const cells = (/** @type {(number | string)[]} */ values) => values.map((v) => String(v).padStart(7)).join('');

/** One row of the table. @param {Row} row */
export function line(row) {
  const times = cells([row.fps, row.p50, row.p95, row.max, row.drawnFps]);
  const over = ` >16:${row.over16}%`.padStart(10);
  const rest = cells([row.drawnP50, row.drawnP95, row.gpuMs ?? 'n/a', row.longMs, row.calls, row.ktris]);
  const px = `${(total(row.pixels) / 1e6).toFixed(2)}Mpx/${row.contexts}ctx`;
  const by = row.by.map((b) => `[${b.px} ${b.calls}c ${b.ktris}kt ${b.drawn}d]`).join(' ');
  return `${row.mode.padEnd(9)}${row.preset.padEnd(8)}${row.view.padEnd(8)}${times}${over}${rest}  ${px}  ${by}`;
}

/** A screen's memory in one line. @param {Omit<Label, 'view'>} screen @param {PageMemory} mem */
export function memoryLine({ mode, preset }, mem) {
  const sizes = `textures ~${mb(mem.tex)} MB (${mem.texN}); buffers ~${mb(mem.buf)} MB (${mem.bufN})`;
  const driver = `driver ${mem.driver.tex} textures, ${mem.driver.geo} geometries, ${mem.scenes} scenes`;
  return `memory ${mode} (${preset}): JS heap ${mb(mem.heap)} MB; ${sizes}; ${driver}`;
}
