// Putting a part or a cable back where it was, as a step of a Build session's script plays it (`playScript`).
import { devNode } from '@/features/board/sim/removal';
import { getSpec } from '@/features/board/sim/specs';
import type { ScriptStep } from '@/features/board/sim/buildscript';
import type { Held } from './types';
import { CABLE_QUICK } from './tuning';
import { motionOf, refit } from './parts';
import { StageGestures } from './gestures';

export abstract class StagePutBack extends StageGestures {
  /** The part kept built for this old id (a step's id change), taken off the list; null when it is not built. */
  protected takeHeld(id: string): Held | null {
    for (const [key, kept] of this.held) {
      if (kept.id === id) {
        this.held.delete(key);
        return kept;
      }
    }
    return null;
  }

  /** A cable that came with its part runs out of its hole to its socket and is pushed in; the plug of one that lies loose is carried. */
  protected async playCableIn(s: ScriptStep): Promise<void> {
    const id = s.node.slice(6);
    this.note(`Plug in ${this.snapshot.cables.find((c) => c.id === id)?.name ?? id}`);
    if (this.reeled.has(id)) {
      this.setStep('Run the cable to its socket');
      if (await this.runOut(id, true)) {
        this.reach(s);
        this.bump();
        return;
      }
      if (this.dead) {
        return;
      }
    }
    this.setStep('Push the plug home');
    if (await this.hand.plugIn(id, this.pace > 1 ? CABLE_QUICK : 1)) {
      this.reach(s);
      this.bump();
      return;
    }
    if (this.dead) {
      return;
    }
    this.reach(s);
    this.rebuild();
    await this.play(s.node, 'cable', 'in');
  }

  /** A part goes back alone: the object kept for its old id stands again under the new one, or it is built again, then it is seated. */
  protected async playPutBackPart(s: ScriptStep, name: string): Promise<void> {
    const [change] = s.ids;
    if (change === undefined) {
      return;
    }
    const [from, to] = change;
    this.note(`Put back ${name}`);
    const kind = motionOf(getSpec(s.spec ?? '')?.kind ?? '', s.slot ?? '', this.board),
      kept = this.takeHeld(from);
    if (kept) {
      // the part that came out is still built: it goes back where it was, under the id the game gave it
      refit(kept, to);
      this.bump();
    } else {
      this.rebuild();
    }
    await this.seat(devNode(to), kind);
  }
}
