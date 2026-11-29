// Undo, redo and swaps: the history is the Build session's (`sim/buildhistory.ts`); the stage plays what a command returns.
import { isOutStep } from '@/features/board/sim/buildsession';
import type { BuildSession } from './types';
import type { Outcome } from '@/features/board/sim/buildscript';
import { QUICK, steelCase } from './tuning';
import { StageNet } from './net';

type Way = Parameters<BuildSession['next']>[0];

export abstract class StageHistory extends StageNet {
  get canUndo(): boolean {
    return this.session?.canUndo ?? false;
  }
  get canRedo(): boolean {
    return this.session?.canRedo ?? false;
  }
  /** How many times the machine was swapped for another (a preset, a saved build, Undo of one): the UI tells a swap it just made from a later one by it. */
  get swaps(): number {
    return this.session?.swaps ?? 0;
  }
  /** Is the last step of the history a swap? Then Undo brings back the machine that was on the stage before. */
  get lastWasSwap(): boolean {
    return this.session?.lastWasSwap ?? false;
  }
  async undo(): Promise<void> {
    await this.replay('undo');
  }
  async redo(): Promise<void> {
    await this.replay('redo');
  }

  /** Undo or Redo: a part plays as a job; a swap, and an OS, router or plan change, happen at once. Ignored while a job plays. */
  protected async replay(way: Way): Promise<void> {
    const { session } = this,
      next = session?.next(way);
    if (session === null || next === undefined || this.status.peek().busy) {
      return;
    }
    if (next === 'swap') {
      const wasSteel = steelCase();
      this.showSwap(session[way](this.shown.peek()), wasSteel);
    } else if (next === 'net') {
      const { refusal } = session[way](this.shown.peek());
      this.changed();
      if (refusal !== null) {
        this.refuse(refusal);
      }
    } else {
      // (Undo of a fit, and Redo of a removal, take the part out first)
      const takesOut = (next === 'fit') === (way === 'undo');
      await this.job(async () => this.replayParts(session, way, takesOut));
    }
    this.bump();
  }

  /**
   * The session does the whole Undo or Redo of a part on the game first: one job for the part (a removal when `takesOut`), and one fit for each part
   * that comes back after it. The stage then plays them in turn, each as `remove` or `fit` plays it.
   */
  protected async replayParts(session: BuildSession, way: Way, takesOut: boolean): Promise<void> {
    const { jobs } = session[way](this.shown.peek());
    if (jobs.some((j) => j.script.length > 0)) {
      this.changed();
    }
    this.replaying = true;
    try {
      await this.replayJobs(jobs, takesOut);
    } finally {
      this.replaying = false;
      // (a last job the game refused has no step to play: the stage goes to the game)
      if (this.playing !== null) {
        this.playing = null;
        this.panelRev++;
        this.snaps.drop();
      }
    }
  }

  /** The jobs of an Undo or Redo, one after the other, each as `remove` plays it (`removal`: the first one only) or as `fit` does. */
  protected async replayJobs([job, ...rest]: Outcome[], removal: boolean): Promise<void> {
    if (job === undefined || this.dead) {
      return;
    }
    const [after] = rest,
      outs = job.script.filter(isOutStep).length,
      // (a refused removal is not played)
      plays = job.script.length > 0 && !(removal && job.refusal !== null);
    if (plays) {
      await this.playScript(job, outs > 2 ? QUICK : 1);
    }
    if (this.dead) {
      return;
    }
    // (the game stands at the end of the last job already: until the next one plays, the stage shows the machine as this one leaves it)
    if (after !== undefined) {
      this.playing = { ...after.before, over: new Map() };
      this.snaps.drop();
    }
    await this.endReplayed(job, removal, outs);
    if (after !== undefined) {
      this.putDown();
      this.reeled.clear();
      this.rebuild();
    }
    await this.replayJobs(rest, false);
  }

  /** What follows a job of an Undo or Redo: its refusal or the steps it took, and the cables a fit leaves loose. */
  protected async endReplayed(job: Outcome, removal: boolean, outs: number): Promise<void> {
    if (job.refusal !== null) {
      this.refuse(job.refusal);
    } else if (removal) {
      this.noteDone(outs);
    }
    if (!removal) {
      await this.runLoose();
    }
  }

  /** The session put another game in the place of its own: show it. What was picked, lit or scored belonged to the machine that left (`wasSteel`: its side panel). */
  protected showSwap({ script: [step] }: Outcome, wasSteel: boolean): void {
    if (step === undefined) {
      return;
    }
    const shown = step.shown ?? 'machine';
    this.clearRefusal();
    this.shown.value = shown; // (before the build: it draws the machine as it is now)
    this.newGame(); // (the scores of the old machine become the ones to compare with: `benchChanged`)
    this.panelOut.clear(); // (the machine that comes has its leads in their headers)
    this.panelRev++;
    this.select(null);
    this.glow(null);
    this.status.value = { busy: false, step: '', log: [step.line ?? ''], rev: this.status.peek().rev };
    this.rebuild();
    // (a steel panel opens for the new machine, there is nothing to see shut; a glass one is left to the zoom, as it was; with no case there is no panel)
    if (shown === 'nothing') {
      this.wantOpen = false;
    } else if (steelCase()) {
      this.wantOpen = true;
    } else if (wasSteel) {
      this.wantOpen = false;
    }
  }
}
