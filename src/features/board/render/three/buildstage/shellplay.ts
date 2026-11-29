// The `shell-in` step of a Build session's script (a new case or board): the machine lifts away as one piece and the new one comes down.
import { caseHolds } from '@/features/board/sim/board';
import { BOARD_TIERS, CASE_TIERS } from '@/features/board/sim/specs';
import type { ScriptStep } from '@/features/board/sim/buildscript';
import { motionFor, poseAt } from '../buildmotion';
import type { ShellFit, ShellJob } from './types';
import { steelCase, sure } from './tuning';
import { StageFitBack } from './fitback';

export abstract class StageShellPlay extends StageFitBack {
  /**
   * The `shell-in` step: the board, and the case when it changes, lift off as the machine stands before the step; the machine is built as the step leaves
   * it, and the new ones come down. A refused item says why, and what stood comes back down.
   */
  protected async playShell(s: ScriptStep, fit: ShellFit): Promise<void> {
    const { itemId, refusal } = fit,
      isCase = itemId.startsWith('case'),
      tier = Number(itemId.slice(-1));
    const job: ShellJob = {
      item: itemId,
      isCase,
      tier,
      bare: this.bare.peek(),
      none: this.shown.peek() === 'nothing',
      // the case comes off when it is the new part, and when the new board is too big for it (the sandbox lets the case follow the board: `Game.install`)
      newCase: isCase || !caseHolds(this.board, tier),
      glass: !steelCase(),
    };
    await this.liftShell(job);
    if (this.dead) {
      return;
    }
    if (refusal !== null) {
      this.refuse(refusal);
    }
    this.reach(s);
    this.showShell(job, refusal === null);
    this.rebuildAll();
    if (refusal === null) {
      await this.lowerShell(job);
    }
  }

  /** The front-panel leads go back into their hole, then the board lifts out and (for a new case) the case goes away. */
  protected async liftShell(job: ShellJob): Promise<void> {
    // the case's front-panel leads come off the board's headers and go back into their hole: the board lifts out bare
    if (!job.bare) {
      await this.unplugPanel();
    }
    // a glass panel shuts now: the board lifts out behind it. A steel one shows nothing shut, so it stands open for the board and shuts for the case
    if (!job.none) {
      await this.door(!job.glass);
    }
    // the board first (on a case swap too: the case cannot lift off with it inside), then the case
    if (!job.bare) {
      this.note('Undo the board screws and lift the board out');
      await this.playAll(this.machine.boardRoots(), 'board', 'out');
    }
    if (job.newCase && !job.none) {
      if (!job.glass) {
        await this.door(false, true);
      } // (the case lifts with its panel: it must stand shut)
      this.note('Take the old case away');
      await this.playAll(this.machine.caseRoots, 'case', 'out');
    }
  }

  /** What stands on the stage once the game took the new case or board (`ok`); a refused one leaves it as it was. */
  protected showShell(job: ShellJob, ok: boolean): void {
    // (a case on an empty stage is a bare case now; a board in the case makes it a machine that stands as any other)
    if (ok && !job.isCase) {
      this.shown.value = 'machine';
    } else if (ok && job.none) {
      this.shown.value = 'case';
    }
    // (a board that goes in brings the case's leads: they wait out of sight in their hole until it is down)
    if (ok && this.shown.peek() === 'machine') {
      this.holdPanel();
    }
  }

  /** The new case comes down (the board held over it), then the board is lowered onto its standoffs and its front-panel leads go in. */
  protected async lowerShell(job: ShellJob): Promise<void> {
    const board = this.machine.boardRoots(),
      far = poseAt(motionFor('board'), 0, 'in').offset,
      seen = board.map((o) => o.visible);
    if (job.newCase) {
      // the new case comes down first, the board still held over it (out of sight: it fades in on its own way down)
      for (const o of board) {
        o.position.set(o.position.x + far[0], o.position.y + far[1], o.position.z + far[2]);
        o.visible = false;
      }
      this.note(`Set the ${sure(CASE_TIERS[this.board.caseTier]).name} down`);
      await this.playAll(this.machine.caseRoots, 'case', 'in');
    }
    // (a steel panel opens for the board to go in, and for the parts that follow it; the board waits out of sight meanwhile)
    if (steelCase()) {
      await this.door(true);
    }
    if (job.newCase) {
      for (const [i, o] of board.entries()) {
        o.position.set(o.position.x - far[0], o.position.y - far[1], o.position.z - far[2]);
        o.visible = seen[i] === true;
      }
    }
    // (a case set down bare has no board to lower)
    if (!this.bare.peek()) {
      this.note(`Lower the ${job.isCase ? 'board' : `${sure(BOARD_TIERS[job.tier]).name} board`} onto its standoffs`);
      await this.playAll(board, 'board', 'in');
      // the case's front-panel leads run out of their hole to the board's headers and go in
      await this.plugPanel();
    }
  }
}
