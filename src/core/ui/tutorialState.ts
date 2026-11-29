// The guided tutorial, per viewer. Its progress comes from the snapshot's `progress` flags; skip, finish, replay and acks live
// here and are also written into every save (`saveHooks`). `state.ts` re-exports it.

import { signal } from '@preact/signals';
import { saveHooks } from '../../app/store';
import * as tutorialUi from '../../features/tutorial/ui/tutorial';
import type { Snapshot } from '../../worker/protocol';
import { readStore, writeStore } from './viewerStore';

const TUTORIAL_KEY = 'pipeline-city.tutorial';

function loadTutorial(): tutorialUi.TutorialState {
  try {
    return tutorialUi.resumeState(JSON.parse(readStore(TUTORIAL_KEY) ?? 'null'));
  } catch {
    return tutorialUi.INITIAL_TUTORIAL;
  }
}
export const tutorial = signal<tutorialUi.TutorialState>(loadTutorial());

/** Whether a tutorial step is up for this game (an effect that calls this follows the tutorial's state). */
export function tutorialStepActive(s: Snapshot): boolean {
  return Boolean(tutorialUi.currentStep(s, tutorial.value));
}

function setTutorial(next: tutorialUi.TutorialState): void {
  tutorial.value = next;
  writeStore(TUTORIAL_KEY, JSON.stringify(next));
}
// The tutorial state travels inside every save, so a loaded save resumes it (also on another browser or after another game).
saveHooks.attach = (save) => ({ ...save, tutorial: tutorial.peek() });
saveHooks.restore = (save) => {
  setTutorial(tutorialUi.tutorialForSave(save.tutorial, save.progress));
};

/** A new campaign asks whether the player wants the tutorial: yes starts it from the welcome card, no hides it (the menu replays it). */
export const resetTutorial = (wanted: boolean): void => {
  setTutorial(wanted ? { ...tutorialUi.INITIAL_TUTORIAL } : { ...tutorialUi.INITIAL_TUTORIAL, skipped: true });
};
export const startTutorial = (): void => {
  setTutorial({ ...tutorial.value, welcomed: true });
};
export const skipTutorial = (): void => {
  setTutorial({ ...tutorial.value, skipped: true });
};
/** Got it on an explain-only step. */
export const ackStep = (id: string): void => {
  setTutorial({ ...tutorial.value, acks: [...tutorial.value.acks, id] });
};
/** The last card's Got it: the OS lesson is part of this viewer's tutorial from now on. */
export const finishTutorial = (): void => {
  setTutorial({ ...tutorial.value, finished: true, osLesson: true });
};
/** Start again from the welcome card. Flags are judged from live state against a baseline taken now. */
export function replayTutorial(s: Snapshot | null): void {
  setTutorial({
    welcomed: false,
    skipped: false,
    finished: false,
    osLesson: true,
    offered: true,
    acks: [],
    replay: s ? { completed: s.completed, owned: s.devices.length + s.inventory.length } : null,
  });
}
/** "Next lesson: the OS" card: take the lesson. The finished steps are already done, so it starts at the drive. */
export const takeOsLesson = (): void => {
  setTutorial({ ...tutorial.value, welcomed: true, finished: false, osLesson: true, offered: true });
};
/** The same card, dismissed: it does not come back. */
export const declineOsLesson = (): void => {
  setTutorial({ ...tutorial.value, finished: true, osLesson: false, offered: true });
};
