// What the words for one graphics card part are written from (gpudesc.ts, gpudescrun.ts, gpudescdie.ts).

import type * as specs from '../../board/sim/specs';
import type { Snapshot } from '@/worker/game/game';
import type { Description } from '@/core/ui/regions';

/** One part of one card, with what is known about the card. */
export interface Part {
  /** The part's number (`lane3` is 3; 0 without one). */
  n: number;
  /** The SM of a die block's id, if it has one. */
  sm: string | undefined;
  /** The installed card and its spec. */
  dev: Snapshot['devices'][number] | undefined;
  spec: specs.CardSpec | undefined;
  /** What the card is doing right now. */
  g: NonNullable<Snapshot['gpus']>[number] | undefined;
  cfg: specs.CardSpec['gpu'];
  card: string;
  lanes: number | undefined;
  banks: number | undefined;
  warps: number;
  sms: number;
  /** Words per memory line. */
  line: number;
  /** The SM suffix of a nerd line, empty without one. */
  where: string;
}

export type Describe = (p: Part) => Description;

/** The plural ending for a count. */
export const plural = (n: number | undefined): string => (n === 1 ? '' : 's');
