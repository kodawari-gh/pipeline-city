// Swapping the case's shell or the board: the Build session does the swap, and the stage plays it (the whole machine lifts away: `playShell`).
import { playCue } from '@/app/audio/engine';
import { StageHistory } from './history';

export abstract class StageShell extends StageHistory {
  /**
   * A new board or case: the session takes every part in its way out, swaps it and puts them back (what no longer fits stays in the bin); the stage plays that.
   * A bare case has no board and no part to lift: a new case is set down, and a board is lowered into it (the machine then stands as any other). With no
   * case on the stage (`nothing`) the first case is brought in, with nothing to take away. Each is a step Undo takes back, to the bare case or the empty
   * stage it left (a machine's own new case or board ends the history).
   */
  protected async fitShell(itemId: string): Promise<void> {
    const isCase = itemId.startsWith('case'),
      tier = Number(itemId.slice(-1)),
      shown = this.shown.peek(),
      bare = shown !== 'machine',
      none = shown === 'nothing',
      session = this.buildSession;
    // (what the game holds for a bare case or an empty stage is only held aside: a board of its tier, or a case of its tier on an empty stage, is not "already fitted")
    const held = isCase ? none && tier === this.board.caseTier : bare && tier === this.board.tier;
    // (asked of the session before anything moves: a case it refuses is not lifted off for nothing, and a refusal keeps the history)
    const why = session.shellRefusal(itemId, shown, held);
    if (why !== null && why !== '') {
      this.refuse(why);
      return;
    }
    // (the bare case or the empty stage as it stands is a step to come back to)
    if (bare) {
      await session.bareStep(shown);
    } else {
      session.forget(); // (a new case or board is not a step to undo: the history ends here)
    }
    if (this.dead) {
      return;
    }
    playCue('install');
    const job = session.fitShell(itemId, held, shown);
    this.changed();
    this.shellFit = { itemId, refusal: job.refusal };
    try {
      await this.playScript(job, 1);
    } finally {
      this.shellFit = null;
    }
  }
}
