// The director's state, and the moves its inputs share: the key, the level-up stinger, the studio. `director.ts` owns the director.
import * as tokens from './mixTokens';
import { keyName, keyPcForLevel } from './keys';
import { createNoteTracker } from './events';
import type * as ambienceLoops from './ambience';
import * as musicTrack from './music';
import * as musicNotes from './musicNotes';
import type { CueSink, Scene, UiInput } from './director';
import type { StudioMachine } from './studio';
import type { SeenState } from './stateRules';

/** The key a studio plays in (level 1, F), whatever game is loaded (ticket #66). */
const STUDIO_KEY_PC = keyPcForLevel(1);
/** A studio with no machine on show: the hum stays off. */
const NO_MACHINE: StudioMachine = { powered: false, devices: [] };

/** What the director sends its calls to: the cue sink, and the ambience, music and note sides built on it. */
export interface Outputs {
  readonly sink: CueSink & Partial<musicTrack.MusicSink>;
  readonly ambience: ReturnType<typeof ambienceLoops.createAmbience>;
  readonly music: musicTrack.Music;
  /** Null for a sink without the note calls. */
  readonly noteSink: musicNotes.MusicNoteSink | null;
}

export interface DirectorState extends Outputs {
  /** Seconds: times the note voices for the cap. */
  readonly clock: () => number;
  readonly notes: ReturnType<typeof createNoteTracker>;
  readonly noteVoices: ReturnType<typeof musicNotes.createNoteVoices>;
  keyPc: number | null;
  /** Queued swaps in the last snapshot; null before the first one (after a reset). */
  prevPending: number | null;
  /** The last snapshot's state; null before the first one (after a reset): that snapshot plays no state rule. */
  prevState: SeenState | null;
  /** The last UI input. Kept across a reset: the clock does not stop when the game does. */
  prevUi: UiInput | null;
  /** The last speed-0 edge was a hold (not a Pause): lifting the hold plays no resume. */
  pausedByHold: boolean;
  /** The event notes per beat the speed allows (`perBeat` of each note cue). */
  eventCap: number;
  /** The level the last snapshot showed; null before the first one (after a reset). */
  level: number | null;
  /** The screen the director last heard (`onScene`); a studio plays its own key and hum. */
  scene: Scene;
  /** The studio's machine as the studio sets it (Build my PC; null: none on show). */
  studioMachine: StudioMachine | null;
  /** The key the game plays (its level's), kept so leaving a studio gets it back. */
  gameKeyPc: number | null;
  /** The level whose stinger has played, or was passed over as silent. One level, one stinger (the note or the popup). */
  stingerLevel: number | null;
  sandbox: boolean;
}

export const newState = (out: Outputs, clock: () => number): DirectorState => ({
  ...out,
  clock,
  notes: createNoteTracker(),
  noteVoices: musicNotes.createNoteVoices(),
  keyPc: null,
  prevPending: null,
  prevState: null,
  prevUi: null,
  pausedByHold: false,
  eventCap: musicTrack.EVENT_NOTES_PER_BEAT * musicTrack.NEUTRAL_SPEED.density,
  level: null,
  scene: 'boot',
  studioMachine: null,
  gameKeyPc: null,
  stingerLevel: null,
  sandbox: false,
});

const isStudio = (scene: Scene): boolean => scene === 'build' || scene === 'gallery';

/** Sets the key once per change. The sink picks each cue's file from the key it holds. */
export function setKey(st: DirectorState, pc: number): void {
  if (pc === st.keyPc) {
    return;
  }
  st.keyPc = pc;
  st.sink.setKeyPc(pc);
}

/** The key of a snapshot: a studio keeps its own key (F) while it shows; the game's key waits for the menu or the game. */
export const shownKey = (st: DirectorState, gameKeyPc: number): number =>
  isStudio(st.scene) ? STUDIO_KEY_PC : gameKeyPc;

/**
 * The level-up stinger for `lvl`, on the music's next beat. Sandbox and a level already marked play nothing.
 * The popup can open before the snapshot of its level: the stinger takes its own level's key first.
 */
export function stinger(st: DirectorState, lvl: number): void {
  if (lvl === st.stingerLevel) {
    return;
  }
  st.stingerLevel = lvl;
  if (st.sandbox) {
    return;
  }
  setKey(st, keyPcForLevel(lvl));
  st.sink.playCue('level_up', tokens.MIX.levelUp.quantise === 'beat' ? { quantise: 'beat' } : {});
  // The level-up chord (ticket #64) is the first step's key, on the same beat, 6 dB under the SFX. Several levels: one chord.
  const first = Math.min(lvl, (st.level ?? lvl - 1) + 1);
  st.sink.playStinger?.(`music_levelup_${keyName(keyPcForLevel(first))}`, 'beat', tokens.MIX.music.levelupWithSfxDb);
}

/** The ambience's studio source: the build's machine (off until it is set), the gallery's none (off), else none (the game's). */
function syncStudio(st: DirectorState): void {
  if (st.scene === 'gallery') {
    st.ambience.onStudio(NO_MACHINE);
    return;
  }
  st.ambience.onStudio(st.scene === 'build' ? (st.studioMachine ?? NO_MACHINE) : null);
}

export function setStudio(st: DirectorState, m: StudioMachine | null): void {
  st.studioMachine = m;
  syncStudio(st);
}

export function enterScene(st: DirectorState, next: Scene): void {
  const wasStudio = isStudio(st.scene);
  const studio = isStudio(next);
  st.scene = next;
  st.ambience.onRoom(next === 'menu' || next === 'game');
  st.music.onScene(next);
  syncStudio(st);
  // Into a studio: its key (F). Out of one: the game's key back (kept from the last snapshot).
  if (studio && !wasStudio) {
    setKey(st, STUDIO_KEY_PC);
    st.music.onKey(STUDIO_KEY_PC, false);
  } else if (!studio && wasStudio && st.gameKeyPc !== null) {
    setKey(st, st.gameKeyPc);
    st.music.onKey(st.gameKeyPc, false);
  }
}

/** No game: the next snapshot starts fresh and plays nothing. */
export function resetState(st: DirectorState): void {
  st.notes.reset();
  st.ambience.onSnapshot(null);
  st.keyPc = null;
  st.gameKeyPc = null;
  st.prevPending = null;
  st.prevState = null;
  st.level = null;
  st.stingerLevel = null;
}
