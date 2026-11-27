// What rides by the pointer in Build my PC: the part being dragged, and the plug in the player's hand.
import type { JSX } from 'preact';
import type { Shown } from '@/features/board/sim/buildspecs';
import { PartArt } from '@/features/economy/ui/shop/PartArt';
import { shellOf } from './buildhint';
import type * as builddrag from './builddrag';
import type * as buildmode3d from '../render/three/buildmode3d';

type Stage = buildmode3d.BuildStage;

/** The plug in the player's hand, by the pointer: what a let-go would do there (green: it seats; the stage works it out, `PlugHand.label`). */
export function CableTip({ stage }: { stage: Stage }): JSX.Element | null {
  const t = stage.cableTip.value;
  if (!t) {
    return null;
  }
  return (
    // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- the div and its styles stay
    <div class={`bld-cabletip ${t.ok ? 'ok' : ''}`} role="status" style={{ left: `${t.x}px`, top: `${t.y}px` }}>
      {t.text}
    </div>
  );
}

/** A part off the shelf that has no socket where it is. */
const NOWHERE: Record<Shown, string> = {
  nothing: 'Fit a case first',
  case: 'Fit a motherboard first',
  machine: 'Fits no socket here',
};

function shelfSays(drag: builddrag.Drag, shown: Shown): string {
  if (shellOf(drag.item) === 'net') {
    return drag.over === 'stage' ? 'Let go to fit it' : 'Drag it onto the stage';
  }
  const none = shown === 'nothing';
  if (drag.over !== 'stage') {
    return none ? 'Drag it onto the stage' : 'Drag it onto the PC';
  }
  if (drag.target === '') {
    return NOWHERE[shown];
  }
  if (drag.target !== undefined && !/^(?:case|board)\d$/u.test(drag.target)) {
    return `Let go to fit it in ${drag.target}`;
  }
  return none ? 'Let go to bring it in' : 'Let go to fit it here';
}

function ghostSays(drag: builddrag.Drag, shown: Shown): string {
  if (drag.from === 'shelf') {
    return shelfSays(drag, shown);
  }
  return drag.over === 'bin' ? 'Let go to take it out' : 'Drop it on the shelf to take it out';
}

/**
 * The part on the pointer: its picture and name, and what a let-go would do (green: it fits, red: it fits nowhere). `shown`: with a bare case no part has a
 * socket; with nothing on the stage no part has a place but a case.
 */
export function Ghost({ drag, shown }: { drag: builddrag.Drag; shown: Shown }): JSX.Element {
  const ok = drag.from === 'shelf' ? Boolean(drag.target) : drag.over === 'bin';
  const no = drag.target === '';
  return (
    <div
      class={`bld-ghost ${ok ? 'ok' : ''} ${no ? 'no' : ''}`}
      style={{ left: `${drag.x}px`, top: `${drag.y}px` }}
      aria-hidden="true"
    >
      <PartArt id={drag.spec} size={44} />
      <span>
        <b>{drag.name}</b>
        <em>{ghostSays(drag, shown)}</em>
      </span>
    </div>
  );
}
