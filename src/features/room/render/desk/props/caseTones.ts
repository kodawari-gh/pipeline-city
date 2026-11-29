import { mix } from '@/core/render/ink';
import type { Theme } from '@/core/render/theme';
import * as layout from '@/features/board/render/layout/layout';
import * as decor from '@/features/room/render/shell/casedecor';
import type { Tones } from './casePaint';

// The paint of the PC case: the sheet metal, the cavity behind the board and the edges, per kind of case.

/** What the player's case is called on its top panel, and how many vents it has: the cases differ at a glance (docs/render/board.md "Cases"). */
export const CASE_LOOK = [
  { tag: 'MINI', vents: 7, trim: 0 },
  { tag: 'MICRO', vents: 11, trim: 0 },
  { tag: 'MID', vents: 16, trim: 1 },
  { tag: 'FULL', vents: 22, trim: 2 },
] as const;

/** The near-black of a socket or a slot's inside. */
export const SOCKET_TONE = '#05070b';
/** The shell of a cable's plug. */
export const PLUG_TONE = '#1b2230';

export const wallTone = (T: Theme): string => mix(T.bg, T.line, 0.3);
const cavityTone = (T: Theme): string => mix(T.bg, '#000000', 0.45);
export const edgeTone = (T: Theme): string => mix(T.line, T.mute, 0.15);

/** The kind of the case being drawn (`LAYOUT_CASE`): the same one the exterior reads (`CASE_KIND`). */
export const kindNow = (): decor.CaseKind => decor.CASE_KIND[layout.LAYOUT_CASE] ?? 'gamer';

/** A colour mixed into a base tone, and how far. */
type Wash = readonly [colour: string, amount: number];

/**
 * The paint inside each kind of case: bare charcoal steel in the OEM tower, black powder coat in the matte case, blue-black with a violet
 * edge in the gaming case, near-black with a silver edge in the showcase.
 */
const INTERIOR: Record<decor.CaseKind, { wall: Wash; cav: Wash; edge: Wash }> = {
  oem: { wall: ['#2a2d32', 0.7], cav: ['#1d1e22', 0.55], edge: ['#131518', 0.6] },
  matte: { wall: ['#0a0b0e', 0.6], cav: ['#000000', 0.45], edge: ['#2a2d36', 0.4] },
  gamer: { wall: ['#1b2236', 0.5], cav: ['#0a0f1c', 0.5], edge: ['#4b5a8a', 0.35] },
  show: { wall: ['#040405', 0.6], cav: ['#000000', 0.5], edge: ['#4a4d56', 0.5] },
};

export function caseInterior(T: Theme, kind: decor.CaseKind): Tones {
  const { wall, cav, edge } = INTERIOR[kind];
  return {
    wall: mix(wallTone(T), ...wall),
    cav: mix(cavityTone(T), ...cav),
    edge: mix(edgeTone(T), ...edge),
  };
}
