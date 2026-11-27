// Fitting a part from the bin: the Build session does the whole fit on the game (it picks the socket), and the stage plays its script.
import { netKindOf } from '@/features/board/sim/buildnet';
import { isOutStep } from '@/features/board/sim/buildsession';
import { QUICK } from './tuning';
import { StageShell } from './shell';

export abstract class StageFit extends StageShell {
  /** Fit a catalogue part (its id; the shelf is unlimited, there is no inventory here). `drop`: the socket it was dropped on
   *  (`slotAt`). The session does the whole fit on the game first (`BuildSession.fit`, which picks the socket); the stage then plays its script. */
  override async fit(item: string, drop?: string): Promise<void> {
    await this.job(async () => this.fitItem(item, drop));
  }

  /** The job of `fit`: a case or a board (`fitShell`), an OS, a router or a plan (`fitNet`), or a part (`fitSteps`). */
  protected async fitItem(itemId: string, drop?: string): Promise<void> {
    if (/^(?:case|board)\d$/u.test(itemId)) {
      return this.fitShell(itemId);
    }
    const kind = netKindOf(itemId);
    if (kind !== null) {
      this.fitNet(itemId, kind);
      return;
    }
    await this.fitSteps(itemId, drop);
  }

  protected async fitSteps(item: string, drop: string | undefined): Promise<void> {
    const { session } = this;
    if (session === null) {
      return;
    }
    const job = session.fit(item, drop, this.shown.peek());
    // (a refused fit moved nothing and has no step: the kept snapshot and the scores stand)
    if (job.script.length > 0) {
      this.changed();
      await this.playScript(job, job.script.filter(isOutStep).length > 2 ? QUICK : 1);
    }
    if (job.refusal !== null) {
      this.refuse(job.refusal);
    }
    // (a cable taken back into its hole that no step ran out, as the video cable, lies where it falls)
    await this.runLoose();
  }
}
