// The stage's sandbox game and its machine: the Build session that owns the game, the snapshot drawn (or the state a playing script stands at), the board,
// the cables, a session command.
import { signal } from '@preact/signals';
import type { Cables } from '@/features/board/sim/cables';
import { BuildSession } from '@/features/board/sim/buildsession';
import type { SessionState } from '@/features/board/sim/buildscript';
import type { Machine3D } from '../machine3d';
import { OFF, runState, sameRun } from '@/features/board/sim/buildrun';
import { studioMachine } from '@/app/audio/studio';
import { SnapCache } from './parts';
import type { Board, Game, RunState, Snapshot } from './types';
import { StageScores } from './scores';

export abstract class StageGame extends StageScores {
  // ------------------------------------------------------------------ the running machine
  /** What the machine is doing (`runState`): off, or on in this phase. It changes with the phase, not with every tick. */
  readonly state = signal<RunState>(OFF);
  /** Ticks owed: time that passed at the machine's speed and has not been run yet. */
  protected owed = 0;
  /** Counts up with every change to the game: what memoizes on the machine as it stands (`alerts`) keys on it, as a running game gives a new snapshot every tick. */
  protected editRev = 0;

  protected readonly snaps = new SnapCache();
  /**
   * While a script plays (`playScript`), the machine as the step that plays leaves it: the game holds the end of the job already. `over`: the plugs
   * the hand moved in this step, as the hand reads them (`handSnapshot`); the step's own state takes their place when it ends.
   */
  protected get playing(): (SessionState & { over: Map<string, boolean> }) | null {
    return this.played;
  }
  protected set playing(p: (SessionState & { over: Map<string, boolean> }) | null) {
    this.played = p;
    // (the UI reads the same state from the session's signals)
    this.session?.show(p);
  }
  private played: (SessionState & { over: Map<string, boolean> }) | null = null;
  /** The Build session (`sim/buildsession.ts`): it owns the sandbox game, and the stage changes it only through a session command. */
  protected session: BuildSession | null = null;
  /** The session's game; null once the stage is closed. A new game starts a new session. */
  protected override get _game(): Game | null {
    return this.session?.game ?? null;
  }
  protected override set _game(g: Game | null) {
    this.session = g ? new BuildSession(g) : null;
  }
  /**
   * The sandbox game, owned by the Build session (`sim/buildsession.ts`). The stage never edits it: it calls a session command, then `changed` (or puts a
   * new game here, which starts a new session): it keeps its snapshot until then.
   */
  override get game(): Game {
    return this.alive(this._game);
  }
  override set game(g: Game) {
    this.session = new BuildSession(g);
    this.newGame();
  }
  protected get buildSession(): BuildSession {
    return this.alive(this.session);
  }
  /** What the UI reads of the machine: the session's signals. */
  get signals(): BuildSession['signals'] {
    return this.buildSession.signals;
  }
  /** Another game stands on the stage: nothing kept of the one before holds. */
  protected newGame(): void {
    this.owed = 0;
    this.editRev++;
    this.snaps.drop();
    this.syncRun();
    this.benchChanged();
  }
  protected get machine(): Machine3D {
    return this.alive(this._machine);
  }
  /**
   * A closed stage lets go of its machine and its game (PERF12): the UI's last render can keep a closure that holds the stage until the next
   * open. A job that wakes after the close (a timer) stops here, and `job` drops the error.
   */
  protected alive<T extends object>(x: T | null): T {
    if (this.dead || x === null) {
      throw new Error('Build my PC is closed');
    }
    return x;
  }
  /** The machine as it stands: one snapshot per change of the game, not one per frame. */
  get snapshot(): Snapshot {
    return this.playing?.snapshot ?? this.snaps.of(this.game);
  }
  get board(): Board {
    return this.playing?.board ?? this.game.board;
  }
  get cables(): Cables {
    return this.playing?.cables ?? this.game.cables;
  }
  /** What a session command answered, once the stage has dropped what it kept of the game before (`changed`). */
  protected command<T>(answer: T): T {
    this.changed();
    return answer;
  }

  /** A session command changed the game: the kept snapshot goes, and what was worked out for the machine as it stood. */
  protected changed(): void {
    this.snaps.drop();
    this.editRev++;
    this.benchChanged();
    this.demand.ask();
    // (a cord pulled from a running machine, or a change that stops it: the chip follows at once, not at the next tick)
    if (this._game && this._game.powered !== this.state.peek().on) {
      this.syncRun();
    }
  }

  /** What the chip says: the game's power and phase, set when they change (a tick, a power button, a cord pulled). */
  protected syncRun(): void {
    if (!this._game) {
      return;
    }
    const s = this.snapshot,
      next = runState(s.powered, s.phase, s.phaseReason);
    if (!sameRun(this.state.peek(), next)) {
      this.state.value = next;
    }
    // (the hum follows this machine: its power and fans, each tick)
    studioMachine.value = { powered: s.powered, devices: s.devices ?? [] };
  }
}
