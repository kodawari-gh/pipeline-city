import type { JSX } from 'preact';
import { selected } from '@/app/hover';
import { cancelSwap, sell } from '@/app/store';
import { SELL_RATE } from '../../sim/economy';

/** A tile's own buttons keep their presses from the tile: no drag starts and the selection does not change. */
function keepFromTile(e: Event): void {
  e.stopPropagation();
}

/** The place of a queued swap in the line; pressing it cancels the swap. */
export function TileQueue({ place, invId }: { place: number; invId: string | undefined }): JSX.Element {
  return (
    <button
      type="button"
      class="tqueue"
      data-cue="ui_back"
      aria-label={`Queued ${place}: loads when the job is done. Press to cancel`}
      title="Queued: loads when the job is done. Press to cancel."
      onPointerDown={keepFromTile}
      onClick={(e) => {
        keepFromTile(e);
        cancelSwap(invId);
      }}
    >
      {place === 1 ? 'NEXT' : `#${place}`} ✕
    </button>
  );
}

/** Sells one part of the selected tile back. */
export function TileSell({ id, name, price }: { id: string; name: string; price: number }): JSX.Element {
  return (
    <button
      type="button"
      class="tsell"
      data-cue="ui_confirm"
      aria-label={`Sell ${name} for $${price}`}
      title={`Sell one back for $${price}: you lose ${Math.round((1 - SELL_RATE) * 100)}% of its price.`}
      onPointerDown={keepFromTile}
      onClick={(e) => {
        keepFromTile(e);
        selected.value = null;
        sell(id);
      }}
    >
      Sell ${price}
    </button>
  );
}
