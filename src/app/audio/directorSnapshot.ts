// What a snapshot plays: the key, the ambience and music inputs, the cues of its new notes, the stinger and the state rules.
import { keyPcForLevel } from './keys';
import { cueForNote } from './events';
import type * as musicTrack from './music';
import * as musicNotes from './musicNotes';
import * as stressModel from './stress';
import * as directorState from './directorState';
import { hardFault, seenState, stateCues } from './stateRules';
import type { DirectorSnap } from './director';
import type { GameEvent } from '../../worker/game/types';

type State = directorState.DirectorState;
/** Plays the music note of an event, `at` seconds from now, in the key `pc` (`director.ts`). */
export type PlayNotes = (spec: musicNotes.NoteSpec, at: number, pc: number) => void;

/** Seconds between the cues of one snapshot: the notes of one tick play in log order, 40 ms apart. */
export const NOTE_GAP_S = 0.04;

/**
 * The music's data and stress inputs from one snapshot (ticket #62). Flowing: the link is up or saturated, a transfer runs or
 * a job key ingests (`keyActivity` 'ingesting', or the plugged key's stage). A down link with a transfer or an ingest still flows.
 */
function musicFeed(s: DirectorSnap): musicTrack.MusicFeed {
  const link = s.net?.state;
  const up = link === 'link-up' || link === 'saturated';
  const transfers = (s.net?.transfers?.length ?? 0) > 0;
  const { plugged } = s;
  const ingest =
    s.keyActivity === 'ingesting' ||
    (typeof plugged === 'object' && plugged !== null && (plugged as { stage?: unknown }).stage === 'ingesting');
  return {
    flowing: up || transfers || ingest,
    saturated: link === 'saturated',
    stress: stressModel.stressAmount(s),
    debt: (s.bill?.unpaid ?? 0) > 0,
  };
}

/** The key, the hum and the music's inputs. `fresh`: the snapshot's new notes. */
function feedSound(st: State, s: DirectorSnap, fresh: readonly GameEvent[]): void {
  st.gameKeyPc = keyPcForLevel(s.level.level);
  const key = directorState.shownKey(st, st.gameKeyPc);
  directorState.setKey(st, key);
  st.ambience.onSnapshot({ powered: s.powered === true, devices: s.devices ?? [] });
  // The phase first: a key change on the same snapshot then starts the layers of the new phase.
  st.music.onPhase(s.phase);
  // A level-up note walks the key one fifth per beat; a load, a new game or a sandbox level is one crossfade.
  st.music.onKey(key, s.sandbox !== true && fresh.some((e) => e.kind === 'level'));
  st.music.onFeed(musicFeed(s));
  st.sandbox = s.sandbox === true;
}

/** The cues played for one snapshot: how many, and the note kinds that played one. */
interface Played {
  count: number;
  families: Set<string>;
}

interface LogPass {
  /** A queued swap finished in this snapshot. */
  swapDone: boolean;
  playNotes: PlayNotes;
}

/** The cue of each new note, 40 ms apart, with its music note. */
function playLog(st: State, fresh: readonly GameEvent[], { swapDone, playNotes }: LogPass): Played {
  const played: Played = { count: 0, families: new Set() };
  let swapCued = false;
  for (const e of fresh) {
    let id = cueForNote(e);
    if (id === 'install' && swapDone) {
      id = swapCued ? null : 'swap_done';
      swapCued = true;
    }
    const at = played.count * NOTE_GAP_S;
    if (id) {
      // A state rule of the same family is skipped (one fault, not two).
      played.families.add(e.kind);
      st.sink.playCue(id, { delayS: at, perBeat: st.eventCap });
      played.count++;
    }
    // The event's music note plays with its cue (not in place of it), in the level's key. No key yet: none.
    const spec = musicNotes.noteSpecFor(e);
    if (spec && st.keyPc !== null) {
      playNotes(spec, at, st.keyPc);
    }
  }
  return played;
}

/**
 * A level note plays the stinger once, for the level now shown (several levels in one tick: one stinger).
 * A level change with no note (a load, a new game, a sandbox level) moves the key and plays nothing.
 */
function levelStinger(st: State, lvl: number, noted: boolean): void {
  if (noted) {
    directorState.stinger(st, lvl);
  } else {
    st.stingerLevel = lvl;
  }
  st.level = lvl;
}

/** The state rules against the last snapshot. A save loaded (the tick went back) is one snapshot of silence, like the notes. */
function playStateRules(st: State, s: DirectorSnap, played: Played): void {
  const before = st.prevState;
  const now = seenState(s, before);
  st.prevState = now;
  const loaded = before?.baseTick !== undefined && now.baseTick !== undefined && now.baseTick < before.baseTick;
  if (!before || loaded) {
    return;
  }
  let i = played.count;
  for (const id of stateCues(before, now, played.families)) {
    st.sink.playCue(id, { delayS: i++ * NOTE_GAP_S });
  }
  // The music's fault stinger is its own sound: a note of the same fault does not skip it.
  if (hardFault(before, now)) {
    st.music.onFault();
  }
}

export function onSnapshot(st: State, s: DirectorSnap, playNotes: PlayNotes): void {
  const fresh = st.notes.fresh(s.log);
  feedSound(st, s, fresh);
  // A swap finished when the queue shrank. Its `install` notes play one `swap_done` (SPEC §3.2, "Swap done").
  const pending = s.pendingSwaps?.length ?? 0;
  const swapDone = st.prevPending !== null && pending < st.prevPending;
  st.prevPending = pending;
  const played = playLog(st, fresh, { swapDone, playNotes });
  const noted = fresh.some((e) => e.kind === 'level');
  levelStinger(st, s.level.level, noted);
  playStateRules(st, s, played);
}
