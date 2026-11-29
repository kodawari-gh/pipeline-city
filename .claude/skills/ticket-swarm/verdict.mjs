// The reviewer's verdict on a merged round: its log row, the findings and the ladder step.
import { setStatus } from '../update-gh-board/board.mjs';
import { markRepeat } from './findings.mjs';
import { softOrHardFail, tierName } from './ladder.mjs';
import { SwarmOptimize } from './optimizer-run.mjs';
import { git } from './proc.mjs';
import { clip } from './text.mjs';

export class SwarmVerdict extends SwarmOptimize {
  /** Review the merged round and log its row. */
  async reviewMerge({ n, issue, tier }, merge) {
    const T = this.t(n);
    const head = git(merge, 'rev-parse', 'HEAD');
    T.reviewHead = head;
    this.setStep(n, 'review'); // saves the state
    setStatus(this.cfg, n, 'In review');
    const rv = await this.review({ n, issue, cwd: merge, tier });
    delete T.reviewHead;
    if (git(merge, 'rev-parse', 'HEAD') !== head || git(merge, 'status', '--porcelain', '--untracked-files=no')) {
      this.emit(`#${n} reviewer changed the worktree; reset`);
      git(merge, 'reset', '--hard', head);
    }
    const note =
      rv.verdict === 'PASS'
        ? clip(rv.commands.join('; '), 200)
        : clip(rv.findings.map((f) => `${f.file}: ${f.problem}`).join('; '), 300);
    T.rows.push(
      `| #${n} | ${T.rounds} | ${tierName(tier)} | ${rv.verdict} | ${note.replaceAll('|', '/').replaceAll(/\r?\n/gu, ' ')} |`,
    );
    this.emit(`#${n} reviewer ${rv.verdict}${rv.verdict === 'FAIL' ? `: ${rv.findings.length} finding(s)` : ''}`);
    return rv;
  }

  reviewFail(n, rv) {
    const T = this.t(n);
    setStatus(this.cfg, n, 'In progress');
    const prev = new Set(T.findings.map((f) => `${f.file}|${f.problem}`));
    T.findings = rv.findings.map((f) => markRepeat(f, prev));
    this.history.recordFindings(T, T.findings);
    T.failRounds = (T.failRounds ?? 0) + 1;
    T.unfinished = Boolean(rv.unfinished);
    // Work left undone because of the size goes to the optimizer before the ladder takes a step.
    if (T.unfinished && this.cfg.swarm?.optimizer && !T.triggered?.includes('size')) {
      this.history.closeRound(T, 'fail');
      this.save();
      return;
    }
    // Small, new findings need no stronger model: they count as a soft failure, like a gate failure.
    const soft = T.findings.every((f) => f.size === 'small' && !f.repeat);
    softOrHardFail(T, soft, this.sw.gateFailsPerTier);
    this.history.closeRound(T, soft ? 'soft' : 'fail');
    this.save();
  }
}
