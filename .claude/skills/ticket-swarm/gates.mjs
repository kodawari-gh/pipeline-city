// The checks of a merged round: the repo gates the runner runs, and the reviewer.
import { existsSync } from 'node:fs';
import path from 'node:path';
import { SELF } from './agents.mjs';
import { softOrHardFail, tierName } from './ladder.mjs';
import { sh, git } from './proc.mjs';
import { reviewParts, partTask, mergeReviews } from './review.mjs';
import { REVIEW_SCHEMA } from './schemas.mjs';
import { SwarmWorktrees } from './worktrees.mjs';

const FAILED_TEST = /^\s*(?:✖|×|not ok\b|FAIL\b)/u;

/**
 * The failed tests of a gate's output, then its end, without a test runner's progress-dot lines.
 * A long run prints its failures far above the summary, so the end alone does not name them.
 */
export function gateTail(out) {
  const lines = out.split('\n').filter((line) => !/^[·.x*-]{20,}\s*$/u.test(line));
  const blocks = [];
  for (const [i, line] of lines.entries()) {
    if (FAILED_TEST.test(line)) {
      blocks.push(lines.slice(i, i + 12).join('\n'));
    }
  }
  const failed = blocks.join('\n…\n').slice(0, 2000);
  const end = lines
    .join('\n')
    .trim()
    .slice(failed ? -800 : -2500);
  return failed ? `Failed tests:\n${failed}\n…\nEnd of the output:\n${end}` : end;
}

// The merged source is the contract: only the tester adapts to a name or shape. Else both rename to match each other, and swap places each round.
const GATE_SIDE = {
  tester:
    'Fix test files only. The exported names and shapes of the merged source are final: make the tests use them. Never ask for a rename.',
  coder:
    'Fix source and docs only. Keep every exported name and shape the merged source has; add, never rename or remove. A test that disagrees on a name is the tester to fix.',
};

export class SwarmGates extends SwarmWorktrees {
  /** Run `swarm.checks` in worktree `p`, in order. Returns the first failure, or null when all pass. */
  async runChecks(n, p) {
    for (const cmd of this.sw.checks ?? []) {
      const failed = await this.runCheck(n, p, cmd);
      if (failed) {
        return failed;
      }
    }
    return null;
  }

  /** Run one gate command. Returns its failure, or null when it passes. */
  async runCheck(n, p, cmd) {
    const shared = this.sw.locked.some((l) => cmd.startsWith(l));
    // `swarm.rerun` gates time out when parallel tickets load the machine: one ticket at a time runs them.
    const heavy = !shared && (this.sw.rerun ?? []).includes(cmd);
    let lockName = heavy ? 'gates' : '';
    if (shared) {
      lockName = 'browser';
    }
    // A hung check is killed at `checkTimeoutMin`; under a lock the limit starts when the lock is taken.
    const limit = this.sw.checkTimeoutMin;
    const line = lockName ? `node "${SELF}" lock --name ${lockName} --timeout ${limit} -- ${cmd}` : cmd;
    const t0 = Date.now();
    const opts = { cwd: p, shell: true, timeoutMs: (lockName ? this.sw.agentTimeoutMin : limit) * 60e3 };
    let r = await sh(line, [], opts);
    if (r.code !== 0 && heavy) {
      // Agents still load the machine: rerun once before a round is spent.
      this.emit(`#${n} check failed, rerun: ${cmd}`);
      r = await sh(line, [], opts);
    }
    const ms = Date.now() - t0;
    const secs = Math.round(ms / 1000);
    this.history.recordGate(this.state.tickets[n], { cmd, ok: r.code === 0, ms }); // a catch-up has no ticket
    this.save();
    if (r.code !== 0) {
      this.emit(`#${n} check failed (${secs}s): ${cmd}`);
      const killed = r.timedOut ? `\nKilled: it ran over ${opts.timeoutMs / 60e3} min.` : '';
      return { cmd, tail: gateTail(`${r.out}${r.err}${killed}`) };
    }
    this.emit(`#${n} check ok (${secs}s): ${cmd}`);
    return null;
  }

  /** A repo gate failed: count a FAIL round and send the output to every worker, each for its own files. */
  gateFail(n, tier, failed) {
    const T = this.t(n);
    T.rows.push(
      `| #${n} | ${T.rounds} | ${tierName(tier)} | FAIL | runner check failed: ${failed.cmd.replaceAll('|', '/')} |`,
    );
    const roles = this.gateRoles(n, failed);
    T.lastGate = { cmd: failed.cmd, roles };
    T.findings = roles.map((role) => ({
      role,
      file: '(repo gate)',
      problem: `"${failed.cmd}" failed after the round merge. ${GATE_SIDE[role] ?? ''} Output tail:\n${failed.tail}`,
    }));
    this.history.recordFindings(T, T.findings);
    // A gate failure is mostly a coder/tester mismatch, not a weak model.
    softOrHardFail(T, true, this.sw.gateFailsPerTier);
    this.history.closeRound(T, 'soft');
    T.failRounds = (T.failRounds ?? 0) + 1;
    T.unfinished = false;
    this.save();
  }

  /**
   * The workers that rerun after a gate failure. Route by the files the output names: when every one is a test
   * file, only the tester reruns. Else the coder adapts its names to the tests' last ones while the tester
   * adapts to the coder's, round after round. When the same gate failed again after only one worker reran, the
   * cause is on the other side too (a test can fail on a source bug): every worker reruns.
   */
  gateRoles(n, failed) {
    const workers = this.roles(n).filter((r) => r !== 'merge');
    const last = this.t(n).lastGate;
    if (last?.cmd === failed.cmd && last.roles.length === 1) {
      return workers;
    }
    const wt = this.wt(n, this.intRole(n));
    const paths = (failed.tail.match(/[\w.-]+(?:[/\\][\w.-]+)+\.\w+/gu) ?? []).filter((f) =>
      existsSync(path.join(wt, f)),
    );
    const owners = new Set(paths.map((f) => (this.testRe.test(f.replaceAll('\\', '/')) ? 'tester' : 'coder')));
    const only = owners.size === 1 ? [...owners][0] : null;
    return only && workers.includes(only) ? [only] : workers;
  }

  /** Review the integration branch: a diff over `swarm.reviewMaxLines` gets one reviewer per part, 3 at a time. */
  async review({ n, issue, cwd, tier }) {
    const parts = reviewParts(
      git(cwd, 'diff', '--numstat', '--no-renames', `${this.baseOf(n)}...HEAD`),
      this.sw.reviewMaxLines,
    );
    const total = Math.max(parts.length, 1);
    if (total > 1) {
      this.emit(`#${n} review split into ${total} parts`);
    }
    const reviews = [];
    for (let i = 0; i < total; i += 3) {
      const indexes = Array.from({ length: Math.min(3, total - i) }, (_, k) => i + k);
      const batch = indexes.map(async (index) => {
        const extra = this.reviewTask(n) + partTask(parts, index);
        const prompt = this.facts({ n, issue, role: 'reviewer', tier, extra });
        const part = total > 1 ? index + 1 : 0; // parallel reviewers write one stream file each
        return this.agent({ role: 'swarm-reviewer', n, cwd, tier, prompt, schema: REVIEW_SCHEMA, part });
      });
      // Every part ends before a failure stops the ticket: no reviewer outlives its worktree.
      const settled = await Promise.allSettled(batch);
      const bad = settled.find((r) => r.status === 'rejected');
      if (bad) {
        throw bad.reason;
      }
      reviews.push(...settled.map((r) => r.value));
    }
    return mergeReviews(reviews);
  }

  reviewTask(n) {
    const gates = this.gatesList();
    const ran = gates
      ? `The runner ran these repo gates on this HEAD and they passed; do not rerun them: ${gates}. Run only the ticket's other checks.\n`
      : '';
    const tag = this.t(n).noTests
      ? 'The ticket says Tests: none. Tag every finding coder.'
      : 'Tag each finding with the role whose branch must fix it: tester for test files, coder for everything else.';
    return `Review: git diff ${this.baseOf(n)}...HEAD in your worktree. Do not edit, stage or commit.\n${ran}${tag}\n`;
  }
}
