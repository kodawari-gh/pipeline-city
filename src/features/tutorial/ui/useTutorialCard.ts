import { useRef } from 'preact/hooks';
import { dragging } from '@/app/interaction';
import { snapshot } from '@/app/store';
import { levelUp, tutorial } from '@/core/ui/state';
import { currentStep, offerNextLesson, stepCount, stepProblem } from './tutorial';
import { useHighlight, usePopupPause, usePraise, useStagedHud, useTip } from './useCardEffects';
import { useGuidance } from './useGuidance';
import type { RefObject } from 'preact';
import type { StepDef } from './tutorialTypes';
import type { Snapshot } from '@/worker/game/game';

/** What the tutorial shows now: nothing, the next-lesson offer, or the card of a step. */
export type TutorialView =
  | { kind: 'none' }
  | { kind: 'offer'; svgRef: RefObject<SVGSVGElement | null> }
  | {
      kind: 'step';
      svgRef: RefObject<SVGSVGElement | null>;
      cardRef: RefObject<HTMLElement | null>;
      step: StepDef;
      snapshot: Snapshot;
      /** The chapter and the step number, or the end of the lesson. */
      label: string;
      /** Why the step cannot go on, or an empty line. */
      problem: string;
      tip: boolean;
      praise: string | null;
      offscreen: boolean;
      showMe: () => void;
    };

const HIDDEN: TutorialView = { kind: 'none' };

/** The words of the card that come from the step: its label and its problem line. */
function stepWords(s: Snapshot, step: StepDef): { label: string; problem: string } {
  const { n, total, chapter } = stepCount(step);
  return {
    label: chapter === null ? 'Workshop open' : `${chapter} ${n}/${total}`,
    problem: (step.id === 'done' ? null : stepProblem(s, step)) ?? '',
  };
}

/** Reads the signals the card depends on. */
function readCard() {
  const s = snapshot.value;
  const st = tutorial.value;
  const step = s ? currentStep(s, st) : null;
  const drag = dragging.value;
  // A level-up popup is read first: the tutorial waits behind it (and types its text afresh afterwards).
  const holdForLevelUp = Boolean(levelUp.value);
  const targets = step && s && !holdForLevelUp ? step.targets(s, drag) : [];
  const offer = s !== null && !step && offerNextLesson(s, st);
  return { s, step, drag, holdForLevelUp, targets, offer, welcome: step?.id === 'welcome' };
}

/** The state and the side effects of the tutorial card. */
export function useTutorialCard(): TutorialView {
  const { s, step, drag, holdForLevelUp, targets, offer, welcome } = readCard();
  const cardActive = Boolean(s) && Boolean(step) && !offer;
  const cardRef = useRef<HTMLElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const praise = usePraise({ step, modal: offer, welcome, holdForLevelUp });
  const isDragStep = targets.some((t) => t.startsWith('inv:') || t.startsWith('key:'));
  const tip = useTip({ stepId: step?.id ?? null, isDragStep, cardActive, drag });
  useHighlight(targets, offer, drag);
  const { offscreen, showMe } = useGuidance({ active: cardActive, targets, cardRef, svgRef });
  // The welcome (step 1) guides too: its lead runs from "Next" to the inventory button.
  useStagedHud(Boolean(s) && welcome && !holdForLevelUp);
  // The welcome and the explain-only steps hold the game as well: the player reads at their own pace.
  usePopupPause((offer || welcome || step?.ack === true) && Boolean(s));
  if (holdForLevelUp || !s) {
    return HIDDEN;
  }
  if (offer) {
    return { kind: 'offer', svgRef };
  }
  if (!step) {
    return HIDDEN;
  }
  return { kind: 'step', svgRef, cardRef, step, snapshot: s, ...stepWords(s, step), tip, praise, offscreen, showMe };
}
