// The script player: a Build session command did the whole job on the game first (`sim/buildsession.ts`); the stage plays its script, one step after the
// other, each on the machine as the step before left it.
import { HOSES, SIDE } from '@/features/board/sim/removal';
import type { Outcome, ScriptStep } from '@/features/board/sim/buildscript';
import { inTurn } from './tuning';
import { StageShellPlay } from './shellplay';

/** The new part's step and the put-back steps right behind it: they play as one (`playPartIn`). None when the script fits no part. */
function partInGroup(script: ScriptStep[]): ScriptStep[] {
  const from = script.findIndex((s) => s.kind === 'part-in'),
    end = script.findIndex((s, i) => i > from && s.kind !== 'put-back');
  return from === -1 ? [] : script.slice(from, end === -1 ? script.length : end);
}

export abstract class StageScript extends StageShellPlay {
  /**
   * Play a session's script: each step's motion on the machine as it stood before the step, then the step's state takes its place. The hand moves plugs
   * on the step's state (`handMoved`), never on the game. Parts that come out stay built and hidden; a part that goes back is shown again under its new id
   * (the step's `ids`). `quick`: the pace of the steps that are not the target.
   */
  protected async playScript(job: Outcome, quick: number): Promise<void> {
    this.playing = { ...job.before, over: new Map() };
    this.snaps.drop();
    try {
      await this.playSteps(job, quick);
    } finally {
      this.pace = 1;
      this.playing = null;
      this.panelRev++;
      this.snaps.drop();
    }
  }

  /** The steps in turn (a new part with the parts behind it, as one), then what the job refused. */
  protected async playSteps(job: Outcome, quick: number): Promise<void> {
    const group = partInGroup(job.script);
    let others = quick;
    await inTurn(job.script.values(), async (s) => {
      if (this.dead) {
        return false;
      }
      if (s === group[0]) {
        await this.playPartIn(job, group);
        // (the hoses and the cables after the new part go at full pace)
        others = 1;
      } else if (!group.includes(s)) {
        this.pace = s.target ? 1 : others;
        await this.playStep(s);
      }
      return true;
    });
    if (this.dead) {
      return;
    }
    for (const r of job.refusals) {
      this.refuse(r);
    }
  }

  /** One step: its refusals, its motion, then its state (a step that moves a part or a cable reaches its state itself, at the right moment). */
  protected async playStep(s: ScriptStep): Promise<void> {
    for (const r of s.refusals) {
      this.refuse(r);
    }
    if (await this.playOwnStep(s)) {
      return;
    }
    await this.playPlainStep(s);
    this.reach(s);
  }

  /** The steps that reach their state themselves; false for any other. */
  protected async playOwnStep(s: ScriptStep): Promise<boolean> {
    switch (s.kind) {
      case 'cable-out': {
        await this.playCableOut(s);
        return true;
      }
      case 'cable-in': {
        await this.playCableIn(s);
        return true;
      }
      case 'part-out': {
        await this.playPartOut(s);
        return true;
      }
      case 'put-back': {
        await this.playPutBack(s);
        return true;
      }
      case 'shell-in': {
        if (this.shellFit !== null) {
          await this.playShell(s, this.shellFit);
        }
        return true;
      }
      // (a new part is played with the parts behind it, by `playPartIn`; a swap has no motion: `showSwap`)
      case 'swap':
      case 'part-in': {
        return true;
      }
      // (the motion of these is `playPlainStep`; the step's state comes after it)
      case 'door-open':
      case 'hoses-out':
      case 'hoses-on':
      case 'cable-run': {
        return false;
      }
      default: {
        return false;
      }
    }
  }

  /** The motion of a step that moves no part: the side panel, the loop's hoses, a cable laid out. */
  protected async playPlainStep(s: ScriptStep): Promise<void> {
    if (s.kind === 'door-open') {
      await this.door(true);
      this.note(this.labelOf(SIDE, 'Take out'));
    } else if (s.kind === 'hoses-out') {
      this.note(this.labelOf(HOSES, 'Take out'));
      await this.door(true);
      await this.playHoses('out');
    } else if (s.kind === 'hoses-on' && this.hosesOff) {
      this.note(this.labelOf(HOSES, 'Put back'));
      await this.playHoses('in');
    } else if (s.kind === 'cable-run' && this.reeled.has(s.node.slice(6))) {
      // (a cable the new part brought and no step plugged in: it runs out of its hole and lies loose)
      this.setStep('Lay the cable out');
      await this.runOut(s.node.slice(6), false);
    }
  }
}
