// Which line Build my PC's foot shows, pure of the DOM: the stage not open yet, a refusal, what a start just did, or what to do now (`hintLine`).
import type { Shown } from '@/features/board/sim/buildspecs';
import { netKindOf } from '@/features/board/sim/buildnet';
import { hintLine } from './buildhud';
import type * as builddrag from './builddrag';
import type * as buildmode3d from '../render/three/buildmode3d';

type Stage = buildmode3d.BuildStage;

/** `case` or `board` for a catalogue id that is one of them (the two parts a bare case or an empty stage takes), `net` for an OS, a router or an internet plan, else nothing. */
export function shellOf(item: string): 'case' | 'board' | 'net' | undefined {
  if (/^case\d$/u.test(item)) {
    return 'case';
  }
  if (/^board\d$/u.test(item)) {
    return 'board';
  }
  return netKindOf(item) ? 'net' : undefined;
}

export interface HintInput {
  stage: Stage | null;
  failed: boolean;
  drag: builddrag.Drag | null;
  said: { text: string; swaps: number } | null;
  picked: string | null;
  shown: Shown;
}

/** A start's line stays while it is the last thing done (a later change, or Undo itself, makes it stale). */
const fresh = (stage: Stage, said: HintInput['said']): string | null => {
  const { swaps, lastWasSwap } = stage.signals.history.value;
  return said && said.swaps === swaps && lastWasSwap ? said.text : null;
};

function nowLine(stage: Stage, h: HintInput): string {
  const st = stage.status.value;
  return hintLine({
    busy: st.busy,
    step: st.step ?? '',
    dragging: h.drag?.from ?? null,
    over: h.drag?.over ?? null,
    picked: Boolean(h.picked),
    open: stage.open.value,
    fitted: stage.signals.parts.value.length,
    shown: h.shown,
    shell: h.drag ? shellOf(h.drag.item) : undefined,
    on: stage.state.value.on,
    holding: Boolean(stage.cableTip.value),
  });
}

/** The line, with a start's line (`flash`: it has an Undo) and a refusal (`refused`: it can be dismissed) when one of them takes it. */
export function stageHint(h: HintInput): { hint: string; flash: string | null; refused: string | null } {
  const { stage } = h;
  // (before the stage is open the machine is not known: the line says so, it does not say the case is empty)
  if (!stage) {
    const hint = h.failed ? '3D is not available here.' : 'Getting the workshop ready…';
    return { hint, flash: null, refused: null };
  }
  // (both wait while something else is going on)
  const quiet = !stage.status.value.busy && !h.drag;
  const flash = quiet ? fresh(stage, h.said) : null;
  // a refusal ("it fits no socket") takes the line for a few seconds: the log of what was done is for `?debug` only, the player must still hear a no
  const refused = quiet ? (stage.signals.refusal.value?.text ?? null) : null;
  return { hint: refused ?? flash ?? nowLine(stage, h), flash, refused };
}
