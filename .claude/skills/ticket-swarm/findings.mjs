// What a FAIL round hands to the next one: who works, and the findings in their prompts.

/** The worker that fixes finding `f`: its role, or the first worker when that role does not run. */
const fixer = (f, workers) => (workers.includes(f.role) ? f.role : workers[0]);

/** The roles that work the next round: those the findings name, else every worker. */
export function routed(T, workers) {
  const r = [...new Set(T.findings.map((f) => fixer(f, workers)))];
  return r.length > 0 ? r : workers;
}

function findingLine(f, i) {
  const at = f.line ? `:${f.line}` : '';
  const acceptance = f.acceptance ? ` (acceptance: ${f.acceptance})` : '';
  const repeat = f.repeat ? ' [REPEATED: add a test that proves the fix]' : '';
  return `${i + 1}. ${f.file}${at} ${f.problem}${acceptance}${repeat}`;
}

/** The prompt text with the findings of the roles in `relaunch`, of the ticket's `workers`. */
export function findingsNote(T, relaunch, workers) {
  if (T.findings.length === 0) {
    return '';
  }
  const lines = T.findings.filter((f) => relaunch.includes(fixer(f, workers))).map((f, i) => findingLine(f, i));
  return `Reviewer findings to fix on your branch:\n${lines.join('\n')}\n`;
}

/** The finding, marked as `repeat` when the last round already had it. */
export function markRepeat(f, prev) {
  return { ...f, repeat: prev.has(`${f.file}|${f.problem}`) };
}
