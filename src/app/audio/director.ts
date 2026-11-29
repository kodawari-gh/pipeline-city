// The director: each new snapshot becomes cues. It sets the key from the level and plays one cue per new log note that has one.
// It also plays the state rules (a change between two snapshots, SPEC §3.2) and, through `onUi`, the clock and holds.
// It also drives the ambience (ambience.ts): the room loop (`onScene`, `onUnlock`), the hum (each snapshot) and the pause dip (`onUi`).
// It talks to the sound only through `CueSink` and the ambience calls, so a test drives it with a fake (engine.ts is the real sink).
// The state is in `directorState.ts`, the snapshot in `directorSnapshot.ts`, the clock and holds in `directorUi.ts`.
import type * as tokens from './mixTokens';
import * as ambienceLoops from './ambience';
import * as musicTrack from './music';
import * as musicNotes from './musicNotes';
import * as directorState from './directorState';
import * as snapshots from './directorSnapshot';
import { onUi } from './directorUi';
import type * as stressModel from './stress';
import type { StudioMachine } from './studio';
import type { GameEvent, KeyActivity, LinkState, Phase } from '../../worker/game/types';

export { NOTE_GAP_S } from './directorSnapshot';

export interface CueSink {
  /** `perBeat`: a note cue; at most that many start in one beat of the music grid (the speed's event density), the rest merge. */
  playCue: (id: tokens.CueId, opts?: { delayS?: number; quantise?: 'beat'; perBeat?: number }) => void;
  setKeyPc: (pc: number) => void;
}

/** The screens the room loop cares about: the room scene is the main menu and the game (not the studios). `boot`: the boot screen covers the page (no room loop). */
export type Scene = 'boot' | 'menu' | 'game' | 'build' | 'gallery';

/** What holds the clock while it is stopped by a popup or the menu. A Hold plays no pause or resume cue. */
type Hold = 'levelUp' | 'tutorial' | 'menu';

/** What the UI tells the director: the clock's speed (0 = stopped), the hold on it, and whether the sim crashed. */
export interface UiInput {
  speed: number;
  hold: Hold | null;
  crashed: boolean;
  /** The level of the open level-up popup, or null. A new value plays the stinger (once per level). */
  levelUp?: number | null | undefined;
}

export interface DirectorSnap {
  log: GameEvent[];
  level: { level: number };
  /** Sandbox games move the key but play no level-up stinger. */
  sandbox?: boolean | undefined;
  /** Queued swaps (a snapshot always has it; optional so a fixture may omit it). */
  pendingSwaps?: readonly unknown[] | undefined;
  /** The fields below feed the state rules. A fixture may omit them: then no state rule plays. */
  baseTick?: number | undefined;
  phase?: Phase | undefined;
  net?: { state: LinkState; transfers?: readonly unknown[] };
  power?: { tripped: boolean; totalW?: number; budgetW?: number };
  /** The last power-on ended in a POST error (phase 'error', a soft failure: no stinger). */
  postFailed?: boolean | undefined;
  plugged?: unknown;
  keyActivity?: KeyActivity | undefined;
  /** The machine's power and devices: the hum (a fixture may omit them: then no hum plays). */
  powered?: boolean | undefined;
  devices?: readonly ambienceLoops.FanDevice[] | undefined;
  /** The board's VRM (the stress and its cue-board terms; `board.vrm` is read when `vrm` is absent) and the power bill (the bed's low-pass while unpaid). */
  vrm?: stressModel.StressSnap['vrm'] | undefined;
  board?: stressModel.StressSnap['board'] | undefined;
  /** `cut`: the wall is cut for an unpaid bill (a hard failure, SPEC §6.3). */
  bill?: { unpaid?: number; cut?: boolean } | null;
}

export interface Director {
  onSnapshot: (s: DirectorSnap) => void;
  /** The clock, the hold and the crash, each time one of them may have changed. */
  onUi: (u: UiInput) => void;
  /**
   * The tab hid (true) or came back (false). The music ignores state while hidden and sets it at once on return (ticket #63).
   * `droppedMusic` (on hide): the engine dropped queued music calls, so the music sends its calls again on return.
   */
  onHidden: (hidden: boolean, droppedMusic?: boolean) => void;
  /** No game (snapshot null), load or new game: the next snapshot starts fresh and plays nothing. */
  reset: () => void;
}

/** The room loop's two inputs: the screen, and the first gesture (nothing plays before it). */
export interface RoomInput {
  onScene: (scene: Scene) => void;
  onUnlock: () => void;
  /** The studio's machine (ticket #66): null when no studio machine shows. Only Build my PC has one. */
  onStudio: (m: StudioMachine | null) => void;
}

const ignore = (): void => {
  // A silent sink does nothing.
};

/** A sink without the ambience calls (a cue-only fixture) is never asked for them: the ambience stays silent. */
const silentAmbience: ambienceLoops.AmbienceSink = {
  startLoop: ignore,
  stopLoop: ignore,
  setHum: ignore,
  duckHum: ignore,
};
const hasAmbience = (s: object): s is ambienceLoops.AmbienceSink =>
  ['startLoop', 'stopLoop', 'setHum', 'duckHum'].every((k) => k in s);

/** A sink without the music calls (a cue-only fixture) is never asked for them: the music stays silent. */
const silentMusic: musicTrack.MusicSink = {
  startMusic: ignore,
  stopMusic: ignore,
  setMusicGain: ignore,
  preloadMusic: ignore,
  decodeKey: ignore,
  releaseKey: ignore,
};
const hasMusic = (s: object): s is musicTrack.MusicSink =>
  ['startMusic', 'stopMusic', 'setMusicGain', 'preloadMusic', 'decodeKey', 'releaseKey'].every((k) => k in s);

/** A sink without the note calls (a cue-only fixture) gets no music notes. */
const hasNotes = (s: object): s is musicNotes.MusicNoteSink => ['playNote', 'stopNote'].every((k) => k in s);

/**
 * An event's music notes (ticket #65), each `beat` beats after `at` (seconds). A note that takes a ninth voice steals the oldest.
 * The file is the scale degree's MIDI note in the key `pc` (the level's key); the note is never rate-shifted.
 */
const notePlayer =
  ({ sink, noteSink, noteVoices, clock }: directorState.DirectorState): snapshots.PlayNotes =>
  (spec, at, pc) => {
    for (const step of spec.steps) {
      const delayS = at + step.beat * musicTrack.BEAT_S;
      const id = musicNotes.noteId(step.family, musicNotes.noteMidi(pc, step.reg, step.degree));
      // A cue-only sink plays the note as its cue (the engine's VoicePool caps the music bus).
      if (noteSink === null) {
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a note id is no cue token: only a fixture's cue-only sink takes it, the engine plays notes
        sink.playCue(id as tokens.CueId, { delayS });
        continue;
      }
      const { token, stolen } = noteVoices.admit(clock(), clock() + delayS, musicNotes.NOTE_DUR_S[step.family]);
      for (const t of stolen) {
        noteSink.stopNote(t);
      }
      noteSink.playNote(id, {
        token,
        delayS,
        gainDb: musicNotes.noteGainDb(step),
        duckClass: spec.duck,
      });
    }
  };

/** The director's calls on its state. */
function inputs(st: directorState.DirectorState): Director & RoomInput {
  const playNotes = notePlayer(st);
  return {
    onSnapshot(s) {
      snapshots.onSnapshot(st, s, playNotes);
    },
    onScene(next) {
      directorState.enterScene(st, next);
    },
    onStudio(m) {
      directorState.setStudio(st, m);
    },
    onUnlock() {
      st.ambience.onUnlock();
      st.music.onUnlock();
    },
    onHidden(h, dropped) {
      st.music.onHidden(h, dropped === true);
    },
    onUi(u) {
      onUi(st, u);
    },
    reset() {
      directorState.resetState(st);
    },
  };
}

/**
 * `clock` (seconds) times the note voices for the cap. The engine's sink does not need it; a test passes a fake.
 */
export function createDirector(
  sink: CueSink &
    Partial<ambienceLoops.AmbienceSink> &
    Partial<musicTrack.MusicSink> &
    Partial<musicNotes.MusicNoteSink>,
  clock: () => number = () => performance.now() / 1000,
): Director & RoomInput {
  const out: directorState.Outputs = {
    sink,
    ambience: ambienceLoops.createAmbience(hasAmbience(sink) ? sink : silentAmbience),
    music: musicTrack.createMusic(hasMusic(sink) ? sink : silentMusic),
    noteSink: hasNotes(sink) ? sink : null,
  };
  return inputs(directorState.newState(out, clock));
}
