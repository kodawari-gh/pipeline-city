// What `tools/bench3d.mjs` prints: the table of the scenarios, the hottest functions, and the comparison with an older run.
import { readFileSync } from 'node:fs';
import { TOP } from './bench3d-config.mjs';
import { round, total } from './bench3d-sum.mjs';

/** @typedef {import('./bench3d-sum.mjs').Result} Result */
/** @typedef {{ fps: number; p99: number; max: number }} Figures */

/** The columns after the scenario's name, with their widths. @type {[string, number][]} */
const COLUMNS = [
  ['FPS', 7],
  ['p50', 7],
  ['p95', 7],
  ['p99', 7],
  ['max', 7],
  ['>33', 5],
  ['>100', 5],
  ['long', 7],
  ['rb', 3],
  ['scn', 5],
  ['shd', 5],
  ['calls', 7],
  ['ktri', 7],
  ['cpu', 7],
  ['gpu', 7],
];

export const head = () => 'scenario'.padEnd(20) + COLUMNS.map(([title, width]) => title.padStart(width)).join('');

/** One line of the table. @param {string} name @param {Result} r */
export function row(name, r) {
  const gpu = total(Object.values(r.gpu));
  const times = [r.fps, r.p50, r.p95, r.p99, Math.round(r.max), r.over33, r.over100, r.longMs];
  const draws = [r.rebuilds, r.scenes, r.shadows, r.calls, r.ktris];
  const values = [...times, ...draws, round(r.cpu['post.render'] ?? 0), round(gpu)];
  return name.padEnd(20) + values.map((v, i) => String(v).padStart(COLUMNS[i]?.[1] ?? 0)).join('');
}

/** Prints the hottest functions of a scenario, without the frame loop's own names. @param {Result} r */
export function printHot(r) {
  if (!r.profile || TOP === 0 || Number.isNaN(TOP)) {
    return;
  }
  const loop = /^(?:frame|anonymous|\(anonymous\)|render|tick|f|run|e|i) /u;
  for (const [k, v] of r.profile.total.filter(([key]) => !loop.test(key)).slice(0, TOP)) {
    console.log(`      ${String(v).padStart(6)} ms  ${k}`);
  }
}

/** @returns {value is { scenarios: Record<string, Figures> }} @param {unknown} value */
const isReport = (value) =>
  typeof value === 'object' && value !== null && 'scenarios' in value && typeof value.scenarios === 'object';

const cell = (/** @type {number} */ a, /** @type {number} */ b) => `${a} > ${b}`.padStart(16);

/** Prints this run against the report at `path`. @param {string} path @param {Record<string, Result>} scenarios */
export function compare(path, scenarios) {
  /** @type {unknown} */
  const old = JSON.parse(readFileSync(path, 'utf8'));
  if (!isReport(old)) {
    throw new Error(`${path} is not a report`);
  }
  const titles = `${'scenario'.padEnd(20)}${'FPS'.padStart(16)}${'p99'.padStart(16)}${'max'.padStart(16)}`;
  console.log(`\nagainst ${path}\n${titles}`);
  for (const [k, r] of Object.entries(scenarios)) {
    const o = old.scenarios[k];
    if (o) {
      console.log(k.padEnd(20) + cell(o.fps, r.fps) + cell(o.p99, r.p99) + cell(Math.round(o.max), Math.round(r.max)));
    }
  }
}
