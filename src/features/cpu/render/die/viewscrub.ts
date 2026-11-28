// The Trace panel's scrubber (see dieview.ts): a paused game can be scrubbed, the panel names a cycle and the die shows the machine at it.

import type { Player } from './diemotion';
import { scrubCursor, scrubRange, scrubShown, scrubTarget } from '@/app/scrub';

/** Go to the cycle the panel names. True when the replay jumped. */
export function seekScrub(player: Player, paused: boolean): boolean {
  const cur = paused && scrubTarget.peek() === 'cpu' ? scrubCursor.peek() : null;
  return cur !== null && cur !== player.shown() && player.seek(cur);
}

/** Tell the panel what the die can show and which cycle it shows. */
export function publishScrub(player: Player): void {
  if (scrubTarget.peek() !== 'cpu') {
    return;
  }
  const rg = player.range(),
    sh = player.shown();
  const old = scrubRange.peek();
  if ((rg?.lo ?? -1) !== (old?.lo ?? -1) || (rg?.hi ?? -1) !== (old?.hi ?? -1)) {
    scrubRange.value = rg;
  }
  if (sh !== scrubShown.peek()) {
    scrubShown.value = sh;
  }
}
