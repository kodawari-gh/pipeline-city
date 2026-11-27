// The jobs `tools/animcheck.mjs` plays, and what each one must leave behind.
import {
  binIds,
  clearRefusal,
  clearStage,
  doorClearAt,
  fanMounts,
  freshDiff,
  isIn,
  partOfKind,
  partsLike,
  runJob,
  standBuild,
} from './animcheck-page.mjs';

/**
 * @typedef {object} Run one run of the tool
 * @property {import('playwright-core').Page} page
 * @property {(line: string) => void} log
 * @property {string[]} kinds the part kinds of the build phase
 * @property {string[]} phases
 * @property {number} jobs the jobs checked so far
 * @property {string[]} problems one line for each job or combo that failed
 */
/** @typedef {import('./animcheck-page.mjs').Result} Result */
/** @typedef {import('./animcheck-page.mjs').Op} Op */
/** @typedef {{ combo: string; expectOpen?: boolean }} At where a job runs, and whether it must leave the side panel open */

/** The build level of a machine of each tier. */
const LEVELS = [0, 0.3, 0.65, 1];
/** @type {[number, number][]} */
const SWAPS = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 2],
  [2, 1],
  [1, 0],
  [0, 3],
  [3, 0],
];

/** The cases of these tiers have a steel panel: it is left open after a job. @param {number} tier */
const steel = (tier) => tier <= 1;

/**
 * What the side panel did that it must not.
 * @param {Result} r
 * @param {number} wait how far the panel has to swing before the work starts
 * @param {boolean} expectOpen
 */
function panelIssues(r, wait, expectOpen) {
  const issues = [];
  // (a job that opens the panel first: its first step is the panel; the next step is work, and the panel must be clear by then)
  if (r.steps.length > 1 && /Undo the side panel/iu.test(r.steps[0]?.s ?? '')) {
    // the first step that is not the side panel's: the panel has to have swung clear by then
    const work = r.steps.slice(1).find((s) => !/side panel/iu.test(s.s));
    if (work && work.door !== null && work.door < wait - 0.06) {
      issues.push(`work started with the panel at ${work.door} (clear at ${wait.toFixed(2)})`);
    }
  }
  if (expectOpen && !(r.final.open && r.final.t === 1)) {
    issues.push(`steel panel is not left open (open ${String(r.final.open)}, t ${String(r.final.t)})`);
  }
  return issues;
}

/**
 * The words for what a job left wrong.
 * @param {Run} run
 * @param {Result} r
 * @param {boolean} expectOpen
 */
async function issuesOf(run, r, expectOpen) {
  const issues = [];
  if (!r.done) {
    issues.push('job never ended');
  }
  if (r.error !== null && r.error !== '') {
    issues.push(`threw: ${r.error}`);
  }
  const stale = await run.page.evaluate(freshDiff);
  if (stale.length > 0) {
    issues.push(`after the job and after a fresh build differ: ${stale.join('; ')}`);
  }
  const wait = await run.page.evaluate(doorClearAt);
  return [...issues, ...panelIssues(r, wait, expectOpen)];
}

/** ': ' and the refusal, after these words. Empty: the stage refused nothing. @param {string | null} refusal @param {string} words */
const refused = (refusal, words) => (refusal === null || refusal === '' ? '' : `${words}${refusal}`);

/**
 * Runs one job, checks what it left and logs its line.
 * @param {Run} run
 * @param {At} at
 * @param {{ label: string; op: Op }} job
 */
async function play(run, { combo, expectOpen = false }, job) {
  const r = await run.page.evaluate(runJob, job);
  // (before the check: it builds the machine again)
  const went = job.op.do === 'fit' && (await run.page.evaluate(isIn, job.op.item));
  const issues = await issuesOf(run, r, expectOpen);
  const tag = issues.length > 0 ? 'FAIL' : 'ok  ';
  const door = `${r.final.open ? 'open' : 'shut'}(${String(r.final.t)})`;
  const notes = refused(r.refusal, '  refused: ') + issues.map((i) => `\n       ${i}`).join('');
  run.log(
    `${tag} ${combo} ${r.label.padEnd(26)} ${String(r.ms).padStart(6)} ms  steps ${r.steps.length}  door ${door}${notes}`,
  );
  if (issues.length > 0) {
    run.problems.push(`${combo} ${r.label}: ${issues.join(' | ')}`);
  }
  run.jobs += 1;
  return { ...r, went };
}

/** `play`, then forgets the refusal. @param {Run} run @param {At} at @param {{ label: string; op: Op }} job */
async function go(run, at, job) {
  const r = await play(run, at, job);
  await run.page.evaluate(clearRefusal);
  return r;
}

/**
 * Takes a part out, then puts it back with Undo.
 * @param {Run} run
 * @param {At} at
 * @param {{ name: string; id: number | string }} part
 */
async function outAndBack(run, at, { name, id }) {
  await go(run, at, { label: `remove ${name}`, op: { do: 'remove', id } });
  await go(run, at, { label: `undo ${name}`, op: { do: 'undo' } });
}

/** The parts, one kind at a time, the cheapest that goes in. @param {Run} run @param {At} at */
async function buildPhase(run, at) {
  /** @type {Record<string, string>} */
  const placed = {};
  for (const kind of run.kinds) {
    const ids = await run.page.evaluate(binIds, kind);
    for (const id of ids.slice(0, 4)) {
      const r = await go(run, at, { label: `fit ${id}`, op: { do: 'fit', item: id } });
      // (a note after a fit is the stage's caution: the machine behaves as it would. The part is refused only when it did not go in)
      if (r.went) {
        placed[kind] = id;
        break;
      }
      run.log(`     (${id} did not go in${refused(r.refusal, ': ')})`);
    }
  }
  run.log(`     placed ${JSON.stringify(placed)}`);
}

/** Each part comes out, and with the `undo` phase goes back. @param {Run} run @param {At} at */
async function removePhase(run, at) {
  for (const kind of ['ram', 'cooler', 'cpu', 'storage', 'gpu', 'psu', 'fan']) {
    const part = await run.page.evaluate(partOfKind, kind);
    if (part !== null) {
      await play(run, at, { label: `remove ${part.spec}`, op: { do: 'remove', id: part.id } });
      if (run.phases.includes('undo')) {
        await play(run, at, { label: 'undo', op: { do: 'undo' } });
      }
    }
  }
}

/** A tower heatsink with a fan on each end, then a fan on every mount of the case: each goes in, comes out and goes back. @param {Run} run @param {At} at */
async function airFans(run, at) {
  const cpus = await run.page.evaluate(partsLike, 'cpu');
  if (cpus.length === 0) {
    run.log('     (no CPU: the fans block needs one for the heatsink)');
  }
  await go(run, at, { label: 'fit cooler1', op: { do: 'fit', item: 'cooler1' } });
  for (const k of [0, 1]) {
    const slot = `cooler0.fan${k}`;
    await go(run, at, { label: `fit fan120@${slot}`, op: { do: 'fit', item: 'fan120', slot } });
  }
  const mounts = await run.page.evaluate(fanMounts);
  for (const m of mounts) {
    const item = `fan${m.size}`;
    await go(run, at, { label: `fit ${item}@${m.id}`, op: { do: 'fit', item, slot: m.id } });
  }
  const fans = await run.page.evaluate(partsLike, 'fan');
  for (const f of fans) {
    await outAndBack(run, at, { name: `fan@${f.slot}`, id: f.id });
  }
}

/** The monitor, then a liquid loop with a radiator on the front. @param {Run} run @param {At} at */
async function monitorAndLoop(run, at) {
  // the monitor stands at a yaw of its own: a motion must not straighten it
  await go(run, at, { label: 'fit display1', op: { do: 'fit', item: 'display1' } });
  const [monitor] = await run.page.evaluate(partsLike, 'display');
  if (monitor) {
    await outAndBack(run, at, { name: 'display', id: monitor.id });
  }
  // the loop: its radiator takes a whole side of the case, the fans on that side stay (the radiator and its fans come out as one piece)
  await go(run, at, { label: 'fit cooler2', op: { do: 'fit', item: 'cooler2' } });
  await go(run, at, { label: 'fit rad1@rad-front', op: { do: 'fit', item: 'rad1', slot: 'rad-front' } });
  const [radiator] = await run.page.evaluate(partsLike, 'rad');
  if (radiator) {
    await outAndBack(run, at, { name: 'radiator', id: radiator.id });
  }
}

/** The job that fits a shell (a case or a board). @param {string} item @returns {{ label: string; op: Op }} */
const shell = (item) => ({ label: `fit ${item}`, op: { do: 'fit', item } });

/** One case tier with one board tier: from an empty stage, the shells, then the phases. @param {Run} run @param {[number, number]} combo */
export async function playCombo(run, [c, b]) {
  const combo = `case${c}/board${b}`;
  run.log(`\n=== ${combo}`);
  await run.page.evaluate(clearStage);
  await play(run, { combo, expectOpen: steel(c) }, shell(`case${c}`));
  const eff = Math.max(b, c);
  const at = { combo, expectOpen: steel(eff) };
  const r = await play(run, at, shell(`board${b}`));
  if (r.caseTier !== eff) {
    const m = `${combo}: case tier is ${r.caseTier}, expected ${eff}`;
    run.log(`FAIL ${m}`);
    run.problems.push(m);
  }
  if (run.phases.includes('build')) {
    await buildPhase(run, at);
    if (run.phases.includes('remove')) {
      await removePhase(run, at);
    }
  }
  if (run.phases.includes('fans')) {
    await airFans(run, at);
    await monitorAndLoop(run, at);
  }
}

/** Shells swapped on a machine that stands: every case tier and board tier, up and down. @param {Run} run */
export async function playSwaps(run) {
  run.log('\n=== swaps on a built machine');
  const combo = 'swap';
  for (const [from, to] of SWAPS) {
    await run.page.evaluate(standBuild, LEVELS[from] ?? 0);
    await play(
      run,
      { combo, expectOpen: steel(to) },
      { label: `case${from}->case${to}`, op: { do: 'fit', item: `case${to}` } },
    );
    await play(
      run,
      { combo, expectOpen: steel(Math.max(to, from)) },
      { label: `board->${to} (case${from}->${to})`, op: { do: 'fit', item: `board${to}` } },
    );
    for (let i = 0; i < 2; i += 1) {
      await play(run, { combo }, { label: 'undo', op: { do: 'undo' } });
    }
  }
}
