import type { Container } from 'pixi.js';
import { SHOWN, bandAlpha, onBand, seenZoom } from './lod';
import type * as lodTypes from './lod';
import type { RectCache } from './lodrect';

/** What every accelerator card (GPU, NPU, TPM) needs of the LoD each frame: its text and counter layers, from the zoom and the detail budget. */
export interface CardText {
  ta: number;
  da: number;
  showText: boolean;
  showDetail: boolean;
}

/** The cards of one kind and the cache of their places. */
export interface CardSet {
  kind: string;
  cards: readonly { slot: string; root: Container }[];
  rects: RectCache;
}

/** What the cards are seen with: the view, its zoom, and the zoom from which a card wants its counters. */
export interface CardSight {
  view: lodTypes.LodRect;
  zoom: number;
  detailZ: number;
}

/** The two zooms a card's layers fade in at. */
export interface CardZooms {
  textZ: number;
  detailZ: number;
}

/** A card's place in the shared detail budget: the budget (unset: none, all show) and the card's id in it. */
export interface CardSlot {
  lod: lodTypes.CardLod | undefined;
  id: string;
}

/** The cards of `kind` in view that want their counters, at the zoom each is seen at (by its distance from the centre), for the shared detail budget (live.ts). */
export function cardCandidates(
  { kind, cards, rects }: CardSet,
  { view, zoom, detailZ }: CardSight,
): lodTypes.Candidate[] {
  const out: lodTypes.Candidate[] = [];
  for (const c of cards) {
    const p = rects.place(c, c.root, view);
    if (p.onScreen && seenZoom(zoom, p.focus) >= detailZ) {
      out.push({ id: `${kind}:${c.slot}`, focus: p.focus });
    }
  }
  return out;
}

/**
 * Names and counters fade in over a short band at `z`, the zoom the card is seen at (`seenZoom`).
 * The counters only while the card holds a slot of the budget (no `slot`, or its `lod` unset: no budget, all show).
 */
export function cardText(z: number, { textZ, detailZ }: CardZooms, slot?: CardSlot): CardText {
  const ta = bandAlpha(z, onBand(textZ)),
    da = !slot?.lod || slot.lod.top.has(slot.id) ? bandAlpha(z, onBand(detailZ)) : 0;
  return { ta, da, showText: ta > SHOWN, showDetail: da > SHOWN };
}
