// The side effects of the tutorial card: the "done" pill, the stuck tip, the highlight and the inventory, the staged
// HUD and the pause (see useTutorialCard.ts).

import { useEffect, useRef, useState } from 'preact/hooks';
import { highlight } from '@/app/interaction';
import { inventoryOpen, pauseForTutorialPopup } from '@/core/ui/state';
import type * as interaction from '@/app/interaction';
import type { StepDef } from './tutorialTypes';

const PRAISE_MS = 2600;
const TIP_AFTER_MS = 22_000;

/** A quiet "done" pill when a step is finished, so progress is felt. */
export function usePraise(card: {
  step: StepDef | null;
  modal: boolean;
  welcome: boolean;
  holdForLevelUp: boolean;
}): string | null {
  const { step, modal, welcome, holdForLevelUp } = card;
  const [praise, setPraise] = useState<string | null>(null);
  const prevStepRef = useRef<{ id: string; title: string } | null>(null);
  const stepId = step?.id ?? null;
  useEffect(() => {
    const prev = prevStepRef.current;
    prevStepRef.current = step && !modal && !welcome ? { id: step.id, title: step.title } : null;
    const passed = prev && stepId !== null && prev.id !== stepId && !holdForLevelUp && step?.ack !== true ? prev : null;
    setPraise(passed?.title ?? null);
    const t = passed
      ? setTimeout(() => {
          setPraise(null);
        }, PRAISE_MS)
      : undefined;
    return () => {
      clearTimeout(t);
    };
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- only a new step or the popup restarts the pill, with the values of that render
  }, [stepId, modal]);
  return praise;
}

/** A plain tip when someone has been stuck a while on a drag step. */
export function useTip(card: {
  stepId: string | null;
  isDragStep: boolean;
  cardActive: boolean;
  drag: interaction.Dragging | null;
}): boolean {
  const { stepId, isDragStep, cardActive, drag } = card;
  const [tip, setTip] = useState(false);
  useEffect(() => {
    setTip(false);
    const t =
      isDragStep && cardActive
        ? setTimeout(() => {
            setTip(true);
          }, TIP_AFTER_MS)
        : undefined;
    return () => {
      clearTimeout(t);
    };
  }, [stepId, isDragStep, cardActive, drag]);
  return tip;
}

/** Writes the step's targets to `highlight` and opens or tucks away the inventory. */
export function useHighlight(targets: string[], modal: boolean, drag: interaction.Dragging | null): void {
  const key = targets.join('|');
  useEffect(() => {
    highlight.value = modal ? [] : targets;
    if (!modal && targets.some((t) => t.startsWith('inv:'))) {
      inventoryOpen.value = true;
    }
    // The shelf only takes room when the step does not use it (a dragged part keeps it mounted): tuck it away, the player can reopen it.
    else if (!modal && !drag) {
      inventoryOpen.value = false;
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- `targets` is derived from `key`: re-run only when the ids change
  }, [key, modal]);
  useEffect(
    () => () => {
      highlight.value = [];
    },
    [],
  );
}

/** Step 1 stages the HUD: only the money, the menu and the dock show until the step is done (explained on the card). */
export function useStagedHud(welcomeNow: boolean): void {
  useEffect(() => {
    const hud = welcomeNow ? document.querySelector('#hud') : null;
    hud?.classList.add('staged');
    return () => hud?.classList.remove('staged');
  }, [welcomeNow]);
}

/** A tutorial popup holds the game, like the level-up. */
export function usePopupPause(hold: boolean): void {
  useEffect(() => {
    pauseForTutorialPopup(hold);
  }, [hold]);
  useEffect(
    () => () => {
      pauseForTutorialPopup(false);
    },
    [],
  );
}
