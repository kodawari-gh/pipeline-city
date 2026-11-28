// What the UI's clock, holds and crash play (SPEC §3.2). `director.ts` owns the director.
import * as musicTrack from './music';
import * as directorState from './directorState';
import type { UiInput } from './director';

type State = directorState.DirectorState;

/** A speed change: pause and resume (not for a hold), else speed up or down. */
function speedCue(st: State, before: UiInput, u: UiInput): void {
  if (u.speed === before.speed) {
    return;
  }
  if (u.speed === 0) {
    st.pausedByHold = u.hold !== null;
    if (!st.pausedByHold) {
      st.sink.playCue('pause');
    }
    return;
  }
  if (before.speed === 0) {
    if (!st.pausedByHold && u.hold === null) {
      st.sink.playCue('resume');
    }
    return;
  }
  st.sink.playCue(u.speed > before.speed ? 'speed_up' : 'speed_down');
}

/** The cues of one change of the UI input. */
function changeCues(st: State, before: UiInput, u: UiInput): void {
  // The level-up popup opens: its stinger, unless a note of that level already played it. Before any snapshot (after a reset) nothing plays.
  const popup = u.levelUp ?? null;
  if (popup !== null && popup !== before.levelUp && st.level !== null) {
    directorState.stinger(st, popup);
  }
  // A sim crash plays the error cue; the stop it causes plays `pause` through the speed rule below.
  if (u.crashed && !before.crashed) {
    st.sink.playCue('ui_error');
  }
  // A hold starts: the in-game menu plays its panel cue. The level-up and tutorial popups play nothing.
  if (u.hold === 'menu' && before.hold !== 'menu') {
    st.sink.playCue('ui_panel_open');
  }
  speedCue(st, before, u);
}

export function onUi(st: State, u: UiInput): void {
  st.ambience.onSpeed(u.speed);
  st.music.onSpeed(u.speed);
  st.music.onStopped(u.speed === 0);
  st.eventCap = musicTrack.EVENT_NOTES_PER_BEAT * musicTrack.speedMix(u.speed).density;
  const before = st.prevUi;
  st.prevUi = u;
  if (before) {
    changeCues(st, before, u);
  }
}
