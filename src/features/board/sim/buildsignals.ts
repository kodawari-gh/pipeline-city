// What a UI reads of a Build session (`buildsession.ts`): read-only signals that change only when the session's state changes.
import { batch, computed, signal } from '@preact/signals-core';
import type * as signals from '@preact/signals-core';
import type { Game } from '@/worker/game/game';
import type { Snapshot } from '@/worker/protocol';
import type { BuildHistory } from './buildhistory';
import type { SessionState } from './buildscript';

type Board = SessionState['board'];

/** The history as a UI reads it (`BuildSession.canUndo` and its neighbours). */
export type HistoryState = Readonly<Pick<BuildHistory, 'canUndo' | 'canRedo' | 'swaps' | 'lastWasSwap'>>;

/** A rule's no, in words for the player. `n` counts the refusals, so the same words twice are two refusals. */
export interface Refusal {
  text: string;
  n: number;
}

export interface BuildSignals {
  /** The parts in the machine. */
  readonly parts: signals.ReadonlySignal<Board['devices']>;
  /** The cables of the machine, as its snapshot has them. */
  readonly cables: signals.ReadonlySignal<Snapshot['cables']>;
  /** The machine's board. Its fields change in place: follow `revision`. */
  readonly board: signals.ReadonlySignal<Board>;
  /** The machine's snapshot. It changes with every tick: a reader that need not follow the run reads it with `peek`. */
  readonly snapshot: signals.ReadonlySignal<Snapshot>;
  readonly history: signals.ReadonlySignal<HistoryState>;
  /** The refusal that stands, or null. How long it stands is the caller's (`refuse`, `clearRefusal`). */
  readonly refusal: signals.ReadonlySignal<Refusal | null>;
  /** Counts up with each edit of the machine. */
  readonly revision: signals.ReadonlySignal<number>;
}

const burntOf = (b: Board): string =>
  `${b.burnt === true ? 'b' : ''}${b.devices
    .filter((d) => d.burnt === true)
    .map((d) => d.id)
    .join(',')}`;

/** The writing side of the signals: the session tells it what happened. */
export class SessionSignals {
  private readonly edits = signal(0);
  private readonly runs = signal(0);
  private readonly held = signal<SessionState | null>(null);
  private readonly refused = signal<Refusal | null>(null);
  private readonly past: signals.Signal<HistoryState>;
  private refusals = 0;
  readonly read: BuildSignals;

  constructor(
    private readonly game: () => Game,
    private readonly steps: BuildHistory,
  ) {
    this.past = signal(this.historyNow());
    const snapshot = computed(() => {
      // (the game is no signal: the counts say when to ask it again)
      void this.edits.value;
      void this.runs.value;
      return this.held.value?.snapshot ?? this.game().snapshot();
    });
    const board = computed(() => {
      void this.edits.value;
      return this.held.value?.board ?? this.game().board;
    });
    this.read = {
      snapshot,
      board,
      parts: computed(() => {
        void this.edits.value;
        return [...(this.held.value?.board ?? this.game().board).devices];
      }),
      cables: computed(() => {
        void this.edits.value;
        void this.held.value;
        return snapshot.peek().cables;
      }),
      history: this.past,
      refusal: this.refused,
      revision: this.edits,
    };
  }

  private historyNow(): HistoryState {
    const { canUndo, canRedo, swaps, lastWasSwap } = this.steps;
    return { canUndo, canRedo, swaps, lastWasSwap };
  }

  /** The end of a command: `edited` when it changed the machine. The history is published when it differs. */
  done(edited: boolean): void {
    batch(() => {
      if (edited) {
        this.edits.value = this.edits.peek() + 1;
      }
      const was = this.past.peek(),
        now = this.historyNow();
      if (
        was.canUndo !== now.canUndo ||
        was.canRedo !== now.canRedo ||
        was.swaps !== now.swaps ||
        was.lastWasSwap !== now.lastWasSwap
      ) {
        this.past.value = now;
      }
    });
  }

  /** The machine ran (a tick, the power button): a new snapshot, and an edit when something burnt. */
  ran(act: () => void): void {
    const before = burntOf(this.game().board);
    try {
      act();
    } finally {
      batch(() => {
        this.runs.value = this.runs.peek() + 1;
        this.done(burntOf(this.game().board) !== before);
      });
    }
  }

  show(state: SessionState | null): void {
    this.held.value = state;
  }

  refuse(text: string): void {
    this.refused.value = { text, n: ++this.refusals };
  }

  clearRefusal(): void {
    if (this.refused.peek() !== null) {
      this.refused.value = null;
    }
  }
}
