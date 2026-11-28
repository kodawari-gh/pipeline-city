// The tutorial's types and its starting state (see tutorial.ts).

import type { Dragging } from '@/app/interaction';
import type { Snapshot } from '@/worker/game/game';
import type { Progress } from '@/worker/game/save';

interface ReplayBase {
  completed: number;
  owned: number;
}
export interface TutorialState {
  welcomed: boolean;
  skipped: boolean;
  finished: boolean;
  /** Set when replaying: flags are sticky, so steps are judged from live state and deltas against this baseline. */
  replay: ReplayBase | null;
  /** The OS lesson is part of this viewer's tutorial (set when a new-style tutorial finishes, replays, or the offer is taken). */
  osLesson: boolean;
  /** The "Next lesson: the OS" offer was answered (taken or dismissed). */
  offered: boolean;
  /** Explain-only steps the player has read and answered with Got it. */
  acks: string[];
}

export const INITIAL_TUTORIAL: TutorialState = {
  welcomed: false,
  skipped: false,
  finished: false,
  replay: null,
  osLesson: false,
  offered: false,
  acks: [],
};

export type StepId =
  | 'welcome'
  | 'cpu'
  | 'cooler'
  | 'fan'
  | 'ram'
  | 'psu'
  | 'monitor'
  | 'cables'
  | 'wall'
  | 'plugKey'
  | 'watch'
  | 'money'
  | 'reputation'
  | 'level'
  | 'cycle'
  | 'spend'
  | 'fit'
  | 'reachLevel3'
  | 'buyDrive'
  | 'drive'
  | 'buyRam'
  | 'fitRam'
  | 'buyOs'
  | 'os'
  | 'bootOs'
  | 'osIngest'
  | 'osPaid'
  | 'reachLevel4'
  | 'buyIsp'
  | 'buyRouter'
  | 'placeRouter'
  | 'buyCase'
  | 'fitCase'
  | 'buyBoard'
  | 'fitBoard'
  | 'plugLan'
  | 'linkUp'
  | 'firstNetJob'
  | 'done';

export type Chapter = 'Build' | 'First jobs' | 'The OS' | 'The network';

export interface StepDef {
  id: StepId;
  chapter: Chapter | null;
  title: string;
  /** What the step is about, in plain words, ending with what to do. Typed out by the dialogue box in pages. */
  text: string;
  /** An explain-only step: it ends when the player presses Got it (`TutorialState.acks`), or when the player is already past it. */
  ack?: boolean;
  /** Progress flag that completes the step, if it has one. */
  flag: keyof Progress | null;
  /** Live completion test for steps without a flag (see `isDone`). */
  done?: (s: Snapshot, p: Progress) => boolean;
  /** World ids to pulse (renderer highlight). `drag` is what the player is dragging right now (a key: light the port instead). */
  targets: (s: Snapshot, drag?: Dragging | null) => string[];
  /** A waiting step shows a meter (the level bar's progress) instead of leaving the player wondering how long it takes. */
  meter?: (s: Snapshot) => { pct: number; label: string };
}
