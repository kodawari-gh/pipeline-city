// Shared by tools/bench-boot.mjs. Pure: the numbers of each visit (tools/bench-boot-visit.mjs) in, the boot table and its lists out (docs/render/load.md
// "Boot, 2026-11-18"). It also gives out what a visit needs, so the bench imports one module.
import { LONG_MS, SLOW_MS, SPAN, middle } from './bench-boot-visit.mjs';

export { DRAW_STAGE, LONG_MS, SLOW_MS, SPAN, describeVisit, middle, problems } from './bench-boot-visit.mjs';

/** @typedef {import('./bench-boot-visit.mjs').Visit} Visit */
/** @typedef {import('./bench-boot-visit.mjs').Stage} Stage */
/** @typedef {import('./bench-boot-visit.mjs').Program} Program */
/** @typedef {{ label: string, get: (d: Visit) => number | null, note?: (d: Visit) => string, count?: boolean }} Row */
/** @typedef {Map<string, { at: number, took: number | null }>} StageTimes */

/**
 * A time: under 100 ms in ms, under 1 s with two decimals, then one decimal. `-` for no time.
 * @param {number | null | undefined} ms
 */
export function sec(ms) {
  if (ms === null || ms === undefined) {
    return '-';
  }
  if (ms < 100) {
    return `${Math.round(ms)} ms`;
  }
  return `${(ms / 1000).toFixed(ms < 1000 ? 2 : 1)} s`;
}

/**
 * The rows of the table: a label, how to read the number from a visit, and how to show it (`note`: what follows the number, from the visit).
 * @type {Row[]}
 */
const ROWS = [
  { label: 'First paint', get: (d) => d.firstPaint },
  { label: 'The menu shows over the screen', get: (d) => d.menu },
  { label: 'Boot done', get: (d) => d.bootDone },
  { label: `${SPAN[0]} to ${SPAN[1]}`, get: (d) => d.span },
  {
    label: `Slow driver calls (getProgramInfoLog over ${SLOW_MS} ms), total`,
    get: (d) => d.slowMs,
    note: (d) => ` (${d.slowCalls} calls)`,
  },
  { label: 'Programs linked', get: (d) => d.programs, count: true },
  { label: 'Programs linked at or after the first draw', get: (d) => d.late?.length ?? null, count: true },
  {
    label: 'Longest main-thread task',
    get: (d) => d.longest?.ms ?? null,
    note: (d) => ` (${d.longest?.stage ?? 'before the first stage'})`,
  },
  { label: `Main-thread tasks over ${LONG_MS} ms`, get: (d) => d.long.length, count: true },
];

/**
 * One cell: the middle visit's number, and the lowest and highest when the visits differ.
 * @param {Visit[]} visits
 * @param {Row} row
 */
function cell(visits, row) {
  const mid = middle(visits, row.get);
  if (mid === null) {
    return '-';
  }
  /** @param {number | null} v */
  const show = (v) => (row.count === true ? String(v) : sec(v));
  const all = visits.map((d) => row.get(d)).filter((v) => v !== null);
  const lo = Math.min(...all),
    hi = Math.max(...all);
  return `${show(row.get(mid))}${row.note?.(mid) ?? ''}${lo === hi ? '' : ` [${show(lo)} to ${show(hi)}]`}`;
}

/**
 * Cells in columns, as a Markdown table padded for the terminal. The first row is the head.
 * @param {string[][]} rows
 */
export function grid(rows) {
  const [head = [], ...body] = rows;
  const width = head.map((_, c) => Math.max(...rows.map((r) => r[c]?.length ?? 0)));
  /** @param {string[]} r */
  const line = (r) => `| ${r.map((x, c) => x.padEnd(width[c] ?? 0)).join(' | ')} |`;
  return [line(head), `|${width.map((w) => '-'.repeat(w + 2)).join('|')}|`, ...body.map((r) => line(r))].join('\n');
}

/**
 * The table of both kinds of visit: `cold` and `warm` are lists of `describeVisit` results, one per run.
 * @param {Visit[]} cold
 * @param {Visit[]} warm
 */
export function table(cold, warm) {
  return grid([['', 'Cold', 'Warm'], ...ROWS.map((row) => [row.label, cell(cold, row), cell(warm, row)])]);
}

/**
 * Each stage's middle start and middle time over the visits, by its label.
 * @param {Visit[]} visits
 * @returns {StageTimes}
 */
function stageTimes(visits) {
  /** @type {Map<string, Stage[]>} */
  const by = new Map();
  for (const d of visits) {
    for (const s of d.stages) {
      const seen = by.get(s.label) ?? [];
      seen.push(s);
      by.set(s.label, seen);
    }
  }
  return new Map(
    [...by].map(([label, list]) => [
      label,
      { at: middle(list, (s) => s.at)?.at ?? 0, took: middle(list, (s) => s.took)?.took ?? null },
    ]),
  );
}

/**
 * The start and the time of a stage as two cells.
 * @param {StageTimes} times
 * @param {string} label
 */
function stageCells(times, label) {
  const s = times.get(label);
  return s === undefined ? ['-', '-'] : [sec(s.at), sec(s.took)];
}

/**
 * Each stage with the middle start and the middle time it took, over the visits; in order of start.
 * @param {Visit[]} cold
 * @param {Visit[]} warm
 */
export function stageTable(cold, warm) {
  const a = stageTimes(cold),
    b = stageTimes(warm);
  /** @param {string} label */
  const startOf = (label) => a.get(label)?.at ?? b.get(label)?.at ?? 0;
  const labels = [...new Set([...a.keys(), ...b.keys()])].toSorted((x, y) => startOf(x) - startOf(y));
  return grid([
    ['Stage', 'Cold start', 'took', 'Warm start', 'took'],
    ...labels.map((l) => [l, stageCells(a, l), stageCells(b, l)].flat()),
  ]);
}

/**
 * The programs of a visit that linked at or after the first draw, as text.
 * @param {string} name
 * @param {Program[] | null} late
 */
function lateText(name, late) {
  if (late === null) {
    return `${name}: programs at or after the first draw: not known.`;
  }
  if (late.length === 0) {
    return `${name}: no program linked at or after the first draw.`;
  }
  const rows = late.map((p) => `  ${sec(p.at).padStart(7)}  ${p.name}  ${p.defs}`);
  return `${name}: programs at or after the first draw (${late.length}):\n${rows.join('\n')}`;
}

/**
 * The lists of the visit in the middle of its kind: the programs after the first draw with their defines, the slow driver calls, the long tasks.
 * @param {string} name
 * @param {Visit[]} visits
 */
export function lists(name, visits) {
  const d = middle(visits, (v) => v.bootDone);
  if (d === null) {
    return `${name}: no visit finished.`;
  }
  const out = [lateText(name, d.late)];
  if (d.slow.length > 0) {
    out.push(
      `${name}: slow driver calls (start, wait, stage):\n${d.slow.map((s) => `  ${sec(s.at).padStart(7)}  ${sec(s.ms).padStart(6)}  ${s.stage ?? '-'}`).join('\n')}`,
    );
  }
  if (d.long.length > 0) {
    out.push(
      `${name}: main-thread tasks over ${LONG_MS} ms (start, length, the stage showing at its end):\n${d.long.map((t) => `  ${sec(t.at).padStart(7)}  ${sec(t.ms).padStart(6)}  ${t.stage ?? '-'}`).join('\n')}`,
    );
  }
  return out.join('\n\n');
}
