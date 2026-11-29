// One swarm ticket: work rounds, the round merge, the gates and the review.
import { getIssue, setStatus } from '../update-gh-board/board.mjs';
import { branchName } from './base.mjs';
import { StopError } from './errors.mjs';
import { routed, findingsNote } from './findings.mjs';
import { EFFORTS, MODELS, ladderTier, tierName } from './ladder.mjs';
import { settleWorkers, git, gitOk, cleanWorktree } from './proc.mjs';
import { WORK_SCHEMA } from './schemas.mjs';
import { OptimizeSignalError } from './signal.mjs';
import { SwarmVerdict } from './verdict.mjs';

/** The step name of a work round that runs `roles`; null when it runs none. */
function workStep(roles) {
  const names = ['coder', 'tester'].filter((r) => roles.includes(r)).map((r) => (r === 'coder' ? 'code' : 'test'));
  return names.join('+') || null;
}

function workerLine(p, out) {
  const dirty = git(p, 'status', '--porcelain', '--untracked-files=no');
  const unmet = out.unmet.length > 0 ? ` | unmet: ${out.unmet.length}` : '';
  const warning = dirty ? ' | WARNING: uncommitted changes dropped' : '';
  return `${git(p, 'rev-parse', '--short', 'HEAD')}: ${out.summary.split(/\r?\n/u)[0].slice(0, 160)}${unmet}${warning}`;
}

export class SwarmTicket extends SwarmVerdict {
  /** Mark the ticket running, move it to In progress and make its worktrees. Returns the issue. */
  async startTicket(n) {
    const T = this.t(n);
    const issue = getIssue(this.cfg, n);
    T.cut = T.phase === 'resume';
    T.phase = 'running';
    T.noTests = /^Tests:\s*none\b/imu.test(issue.body ?? '');
    this.save();
    setStatus(this.cfg, n, 'In progress');
    this.ensureBase(n);
    await this.ensureWorktrees(n);
    return issue;
  }

  /**
   * True when the last round passed review and a stop then cut the landing (a failed log commit or squash).
   * No role work came after the PASS, so the ticket lands with no new round.
   */
  passedBeforeStop(n, merge, workers) {
    const T = this.t(n);
    return (
      T.cut &&
      /\| PASS \|/u.test(T.rows.at(-1) ?? '') &&
      workers.every((r) => gitOk(merge, 'merge-base', '--is-ancestor', branchName(n, r), 'HEAD'))
    );
  }

  /** Run ticket `n`: its rounds until it lands or is split, or the landing of a split ticket. */
  async runTicket(n) {
    if (this.t(n).split) {
      return this.finishSplit(n);
    }
    this.ticketRuns.add(n);
    try {
      return await this.runRounds(n);
    } finally {
      this.ticketRuns.delete(n);
    }
  }

  async runRounds(n) {
    const T = this.t(n);
    const issue = await this.startTicket(n);
    // A rerun first finishes an optimizer answer that the tracker did not take.
    if (T.answer && this.applyPending(n)) {
      return;
    }
    const planned = issue.item?.planned;
    const workers = this.roles(n).filter((r) => r !== 'merge');
    if (T.noTests) {
      this.emit(`#${n} Tests: none, no tester`);
    }
    if (T.askSplit && (await this.splitAsked({ n, issue, tier: ladderTier(T, planned) }, workers))) {
      return;
    }
    let relaunch = routed(T, workers);
    if (this.passedBeforeStop(n, this.wt(n, this.intRole(n)), workers)) {
      this.emit(`#${n} passed review before the stop: landing`);
      return this.land(n, issue, ladderTier(T, planned));
    }
    // A pause cut the workers of this round before a restart: the round goes on, it is not a new one.
    let held = T.cut && T.rounds > 0 && T.heldRound === T.rounds ? 'pause' : null;
    let pending = this.reopen(n, workers) && !held;
    for (;;) {
      const tier = ladderTier(T, planned);
      if (!tier) {
        throw new StopError('ladder exhausted', 'exhausted');
      }
      relaunch = await this.startRound(n, { tier, relaunch, held, pending });
      this.history.openRound(T, tier);
      this.save();
      const round = { n, issue, tier };
      const outcome = await this.playRound(round, relaunch, workers);
      if (outcome === 'passed') {
        await this.pauseGate();
        return this.land(n, issue, tier);
      }
      if (await this.checkpoint(round, workers)) {
        return;
      }
      // A timeout cut the round: it goes on where it was.
      held = outcome === 'work' ? 'timeout' : null;
      pending = outcome === 'merge';
      relaunch = routed(T, workers);
    }
  }

  /** Count a new round, unless a cut one goes on. Returns the roles that run in it. */
  async startRound(n, { tier, relaunch, held, pending }) {
    const T = this.t(n);
    if (pending) {
      this.emit(`#${n} round ${T.rounds} resumes at the round merge`);
      return [];
    }
    if (held) {
      const left = relaunch.filter((r) => !T.roundDone?.includes(r));
      this.emit(`#${n} round ${T.rounds} resumes after the ${held}: ${left.join(' + ') || 'round merge'}`);
      return left;
    }
    await this.pauseGate();
    T.rounds++;
    this.save();
    this.emit(`#${n} round ${T.rounds} ${tierName(tier)}: ${relaunch.join(' + ')}`);
    return relaunch;
  }

  /**
   * Play one round. Returns 'passed' or 'failed', or the stage a timeout cut for the optimizer: 'work' (the
   * workers) or 'merge' (the round merge, gates and review).
   */
  async playRound(round, relaunch, workers) {
    const { n } = round;
    const T = this.t(n);
    let stage = 'work';
    try {
      await this.workRound(round, relaunch);
      T.cut = false;
      delete T.roundDone;
      delete T.heldRound;
      delete T.timedOutWork;
      stage = 'merge';
      await this.holdBefore(n, 'gateHead');
      await this.roundMerge(round, workers);
      return (await this.roundPasses(round)) ? 'passed' : 'failed';
    } catch (error) {
      if (!(error instanceof OptimizeSignalError)) {
        throw error;
      }
      T.cut = false;
      T.timedOutWork = stage === 'work';
      this.save();
      return stage;
    }
  }

  /**
   * Between two rounds, when no agent of the ticket runs: start the optimizer when a trigger fires. True when
   * it split the ticket.
   */
  async checkpoint(round, workers, hit = this.dueTrigger(round.n)) {
    if (!hit) {
      return false;
    }
    // The integration branch takes the finished work first: it is the base of sub-tickets.
    await this.history.keepStage(this.t(round.n), async () => this.roundMerge(round, workers));
    return this.optimize(round, hit);
  }

  /** The optimizer run that the owner asked for. An exhausted ladder has no tier: the top one then stands for it. */
  async splitAsked(round, workers) {
    const tier = round.tier ?? { model: MODELS.at(-1), effort: EFFORTS.at(-1) };
    const hit = { trigger: 'owner', reason: 'the owner asked for a split' };
    return this.checkpoint({ ...round, tier }, workers, hit);
  }

  /**
   * Hold a step on the integration branch while the run is paused. `mark` keeps its head in the state, so a
   * restart resumes at the round merge and loses no round.
   */
  async holdBefore(n, mark) {
    this.t(n)[mark] = git(this.wt(n, this.intRole(n)), 'rev-parse', 'HEAD');
    this.save();
    await this.pauseGate();
  }

  /** Run the round's workers side by side. */
  async workRound(round, relaunch) {
    const { n } = round;
    const timedOut = this.t(n).timedOutWork
      ? 'An earlier run timed out. Its work is committed on the branches (git log): check it, finish it, and commit after each small step.\n'
      : '';
    const note = timedOut + findingsNote(this.t(n), relaunch);
    const tip = git(this.wt(n, this.intRole(n)), 'rev-parse', 'HEAD');
    const blockers = [];
    this.setStep(n, workStep(relaunch));
    const jobs = relaunch.map(async (role) => this.runWorker(round, { role, tip, note, blockers }));
    await settleWorkers(jobs, blockers);
  }

  async runWorker({ n, issue, tier }, { role, tip, note, blockers }) {
    const p = this.wt(n, role);
    const keptText = this.prepare(n, p, tip);
    await this.relinkDeps(n, p);
    const prompt = this.facts({ n, issue, role, tier, extra: keptText + note });
    const out = await this.agent({ role: `swarm-${role}`, n, cwd: p, tier, prompt, schema: WORK_SCHEMA });
    if (out.blocker && role === 'tester') {
      // A failing test is the coder's work, not a stop: the reviewer sends it back as a finding.
      this.emit(`#${n} tester note: ${out.blocker.slice(0, 200)}`);
    } else if (out.blocker) {
      blockers.push(`${role} blocker: ${out.blocker}`);
      return;
    }
    const T = this.t(n);
    T.roundDone = [...(T.roundDone ?? []), role];
    this.save();
    this.emit(`#${n} ${role} ${workerLine(p, out)}`);
  }

  /** Round merge: base first (keeps the review honest), then coder, then tester. */
  async roundMerge({ n, issue, tier }, workers) {
    const int = this.intRole(n);
    const merge = this.wt(n, int);
    this.setStep(n, 'merge');
    cleanWorktree(merge);
    await this.mergeBranch({ n, tier, issue, ref: this.baseOf(n), side: 'base' });
    // Merge every role branch the integration branch does not hold yet (covers commits from an earlier, interrupted run).
    for (const role of workers.filter((r) => r !== int)) {
      if (!gitOk(merge, 'merge-base', '--is-ancestor', branchName(n, role), 'HEAD')) {
        await this.mergeBranch({ n, tier, issue, ref: branchName(n, role), side: role });
      }
    }
    await this.relinkDeps(n, merge);
  }

  /** Gates, then review. True on a PASS; else the ticket holds the findings for the next round. */
  async roundPasses(round) {
    const { n, tier } = round;
    const T = this.t(n);
    const merge = this.wt(n, this.intRole(n));
    // Repo gates run here, by the runner: a failure goes back to the workers without a reviewer run.
    this.history.resetGates(T);
    T.gateHead = git(merge, 'rev-parse', 'HEAD');
    this.setStep(n, 'gates'); // saves the state
    await this.pauseGate();
    const failed = await this.runChecks(n, merge);
    delete T.gateHead;
    if (failed) {
      this.gateFail(n, tier, failed);
      return false;
    }
    const rv = await this.reviewMerge(round, merge);
    if (rv.verdict === 'PASS') {
      T.commands = [...(this.sw.checks ?? []).map((c) => `${c}: ok (runner)`), ...rv.commands];
      this.history.recordFindings(T, rv.findings);
      this.history.closeRound(T, 'pass');
      this.save();
      return true;
    }
    this.reviewFail(n, rv);
    return false;
  }
}
