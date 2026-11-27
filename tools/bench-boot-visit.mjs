// One visit of the boot bench (tools/bench-boot-report.mjs makes the table from it). Pure: the raw capture of one visit in, its numbers out.
// A capture holds times in ms from the start of the page: `marks` (firstPaint, bootMenu, menuMounted, bootDone, bootFail), `stages` [[ms, label]] (what the boot
// screen said), `long` [[start, ms]] (main-thread tasks over 50 ms), `links` [[ms, name, defines]] (each `linkProgram`) and `slow` [[ms, ms]] (the `getProgramInfoLog` calls that waited).

/** The stage that shows when the first picture draws (`drawn`, board3d.ts): a program that links from there on was not in the batch (rule 11). */
export const DRAW_STAGE = 'Lighting the room';
/** The span in which the city and the room build (BOOT-05 wants it under 1.5 s cold). */
export const SPAN = ['Building the world', 'Assembling the machine'];
/** A `getProgramInfoLog` call slower than this waited for a link. */
export const SLOW_MS = 4;
/** A main-thread task of this length or more is listed. */
export const LONG_MS = 100;

/**
 * One visit as the page records it. A part the visit never reached is absent.
 * @typedef {object} Capture
 * @property {{ firstPaint?: number, bootMenu?: number | null, menuMounted?: number | null, bootDone?: number, bootFail?: number }} [marks]
 * @property {[number, string][]} [stages]
 * @property {[number, number][]} [long]
 * @property {[number, string, string][]} [links]
 * @property {[number, number][]} [slow]
 */
/** @typedef {{ label: string, at: number, took: number | null }} Stage */
/** @typedef {{ at: number, name: string, defs: string }} Program */
/** @typedef {{ at: number, ms: number, stage: string | null }} Task */
/**
 * The numbers of one visit (`describeVisit`).
 * @typedef {object} Visit
 * @property {number | null} firstPaint
 * @property {number | null} menu
 * @property {number | null} bootDone
 * @property {boolean} failed
 * @property {number | null} span
 * @property {number} slowCalls
 * @property {number} slowMs
 * @property {number} programs
 * @property {Program[] | null} late
 * @property {Task | null} longest
 * @property {Task[]} long
 * @property {Task[]} slow
 * @property {Stage[]} stages
 */

/** @param {number[]} a */
const sum = (a) => a.reduce((x, y) => x + y, 0);

/**
 * The middle element by `key` (the lower one when the count is even, so it is a run that happened); null when no element has a key.
 * @template T
 * @param {readonly T[]} items
 * @param {(item: T) => number | null | undefined} [key] by default the element itself, when it is a number
 */
export function middle(items, key = (x) => (typeof x === 'number' ? x : null)) {
  const have = items
    .flatMap((item) => {
      const k = key(item);
      return k === null || k === undefined ? [] : [{ item, k }];
    })
    .toSorted((a, b) => a.k - b.k);
  return have[(have.length - 1) >> 1]?.item ?? null;
}

/**
 * The stages in the order they first showed, each with the time to the next one.
 * @param {[number, string][]} shown
 */
function stagesOf(shown) {
  /** @type {Map<string, Stage>} */
  const first = new Map();
  for (const [at, label] of shown) {
    if (!first.has(label)) {
      first.set(label, { label, at, took: null });
    }
  }
  const stages = [...first.values()];
  for (const [i, stage] of stages.entries()) {
    const next = stages[i + 1];
    if (next !== undefined) {
      stage.took = next.at - stage.at;
    }
  }
  return stages;
}

/**
 * The longest task (the first of them when two are as long).
 * @param {[number, number][]} long
 */
function longestOf(long) {
  /** @type {[number, number] | null} */
  let top = null;
  for (const l of long) {
    if (top === null || l[1] > top[1]) {
      top = l;
    }
  }
  return top;
}

/**
 * One visit's raw capture as the numbers of the table. A number is null when the visit never got there.
 * @param {Capture} raw
 * @returns {Visit}
 */
export function describeVisit(raw) {
  const { marks = {}, long = [], links = [], slow = [] } = raw;
  const stages = stagesOf(raw.stages ?? []);
  /** @param {string | undefined} label */
  const start = (label) => stages.find((s) => s.label === label)?.at ?? null;
  /**
   * The stage the screen showed at time `t`.
   * @param {number} t
   */
  const stageAt = (t) => stages.findLast((s) => s.at <= t)?.label ?? null;
  const draw = start(DRAW_STAGE),
    from = start(SPAN[0]),
    to = start(SPAN[1]);
  const menu = [marks.bootMenu, marks.menuMounted].filter((t) => t !== undefined && t !== null);
  const top = longestOf(long);
  return {
    firstPaint: marks.firstPaint ?? null,
    menu: menu.length > 0 ? Math.max(...menu) : null,
    bootDone: marks.bootDone ?? null,
    failed: marks.bootFail !== undefined,
    span: from !== null && to !== null ? to - from : null,
    slowCalls: slow.length,
    slowMs: sum(slow.map((s) => s[1])),
    programs: links.length,
    /** The programs that linked at or after the first draw; null when the boot never showed `DRAW_STAGE`. */
    late: draw === null ? null : links.filter((l) => l[0] >= draw).map(([at, name, defs]) => ({ at, name, defs })),
    longest: top === null ? null : { ms: top[1], at: top[0], stage: stageAt(top[0] + top[1]) },
    long: long.filter((l) => l[1] >= LONG_MS).map(([at, ms]) => ({ at, ms, stage: stageAt(at + ms) })),
    slow: slow.map(([at, ms]) => ({ at, ms, stage: stageAt(at) })),
    stages,
  };
}

/**
 * What is wrong with a visit as a measurement (an empty list: it is good). A table made from a visit that fails any of these would mislead.
 * @param {Visit} d
 */
export function problems(d) {
  const out = [];
  if (d.failed) {
    out.push('the boot screen failed (no WebGL, or the 3D world threw)');
  } else if (d.bootDone === null) {
    out.push('the boot did not finish');
  }
  if (d.menu === null) {
    out.push('the menu never showed');
  }
  if (d.late === null) {
    out.push(
      `the boot never showed the stage "${DRAW_STAGE}": the programs after the first draw are not known (a stage was renamed?)`,
    );
  }
  if (d.span === null) {
    out.push(`the boot never showed "${SPAN[0]}" and "${SPAN[1]}": their span is not known (a stage was renamed?)`);
  }
  return out;
}
