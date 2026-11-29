// What a Build session (`buildsession.ts`) is without its scripts: the game it owns, the history, the signals a UI follows, and the commands that change
// the machine at once.
import type { Game } from '@/worker/game/game';
import { BuildHistory } from './buildhistory';
import { stateOf } from './buildscript';
import { SessionSignals } from './buildsignals';
import type { takeOut } from './buildmoves';

type SessionState = Parameters<SessionSignals['show']>[0];
type Way = Parameters<BuildHistory['next']>[0];
type HistoryStep = NonNullable<ReturnType<BuildHistory['next']>>;
type ScriptStep = ReturnType<typeof takeOut>['script'][number];

/** The game's answer to a cable the player moved: done, or why not. */
export interface CableOutcome {
  ok: boolean;
  reason?: string;
}

export abstract class SessionBase {
  protected current: Game;
  protected readonly steps = new BuildHistory();
  protected readonly view: SessionSignals;

  constructor(game: Game) {
    this.current = game;
    this.view = new SessionSignals(() => this.current, this.steps);
  }

  /** The game of the session: a swap, and the Undo or Redo of one, puts another here. */
  get game(): Game {
    return this.current;
  }
  /** What a UI follows (`buildsignals.ts`): read-only, and each changes only when the session's state does. */
  get signals(): SessionSignals['read'] {
    return this.view.read;
  }
  /** The state of a job's step that a player of the script shows now, in place of the game's, or null once it shows the game again. */
  show(state: SessionState): void {
    this.view.show(state);
  }
  /** A rule's no for the player. It stands until `clearRefusal`. */
  refuse(text: string): void {
    this.view.refuse(text);
  }
  clearRefusal(): void {
    this.view.clearRefusal();
  }
  get canUndo(): boolean {
    return this.steps.canUndo;
  }
  get canRedo(): boolean {
    return this.steps.canRedo;
  }
  /** How many times the machine was swapped for another (a swap, and the Undo or Redo of one): a UI tells a swap it just made from a later one by it. */
  get swaps(): number {
    return this.steps.swaps;
  }
  /** Is the last step of the history a swap? Then Undo brings back the machine that was on the stage before. */
  get lastWasSwap(): boolean {
    return this.steps.lastWasSwap;
  }
  /** The kind of the step Undo (or Redo) takes next: a part plays as a job, a swap and an OS, router or plan change happen at once. */
  next(way: Way): HistoryStep['t'] | undefined {
    return this.steps.next(way)?.t;
  }

  /** The power button of the machine: the game's answer (on to off is a hard power-off). */
  powerButton(): ReturnType<Game['powerButton']> {
    let r!: ReturnType<Game['powerButton']>;
    this.view.ran(() => {
      r = this.game.powerButton();
    });
    this.view.done(r.ok);
    return r;
  }

  /** Run the machine `ticks` base ticks. */
  advance(ticks: number): void {
    if (ticks > 0) {
      this.view.ran(() => {
        for (let i = 0; i < ticks; i++) {
          this.game.advanceBaseTick();
        }
      });
    }
  }

  /** The OS follows its drive (`Game.keepOs`). The part and case commands do it themselves. True when the OS changed. */
  keepOs(): boolean {
    const changed = this.followOs();
    this.view.done(changed);
    return changed;
  }

  private followOs(): boolean {
    const was = this.game.os;
    this.game.keepOs();
    return this.game.os !== was;
  }

  /** The end of a command that ran a script: the OS follows its drive, and the last step shows the game as the command leaves it. */
  protected follow(script: ScriptStep[]): void {
    const last = script.at(-1);
    if (last !== undefined && this.followOs()) {
      Object.assign(last, stateOf(this.game));
    }
  }

  /** One change from the OS sheet's disk page: the game's own method. The refusal text (`what: reason`), or null when it was done. */
  osDo(what: string, change: (g: Game) => { ok: boolean; reason?: string }): string | null {
    const r = change(this.game);
    this.view.done(r.ok);
    return r.ok ? null : `${what}: ${r.reason}`;
  }

  /** The player plugs a cable in (outside a job): the game's answer. */
  connectCable(id: string, port?: string): CableOutcome {
    const r = this.game.connectCable(id, port);
    this.view.done(r.ok);
    return r;
  }

  /** The player pulls a cable out (outside a job): the game's answer. */
  disconnectCable(id: string): CableOutcome {
    const r = this.game.disconnectCable(id);
    this.view.done(r.ok);
    return r;
  }
}
