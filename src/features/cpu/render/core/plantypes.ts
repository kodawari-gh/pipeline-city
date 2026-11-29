// The types the CPU die floorplan files share (see cpuplans.ts).

import type * as cpufloor from './cpufloor';

/** A link as a short tuple: id, kind, from and to, then the optional lanes, label and two-way flag. */
export type L = [
  id: string,
  kind: cpufloor.LinkSpec['kind'],
  from: string,
  to: string,
  lanes?: 1 | 2 | 3 | 4,
  label?: string | undefined,
  both?: boolean,
];

/** The sizes of the core's memory system and predictor, with their defaults. */
export interface Sizes {
  lines: number;
  ways: number;
  icLines: number;
  l2Lines: number;
  tlb: number;
  predEntries: number;
  predBits: number;
}

/** An engine's floorplan: the core's slicing tree and its wires. */
export interface Engine {
  tree: cpufloor.Node;
  specs: cpufloor.LinkSpec[];
}

/** How an engine's core is laid out: its width, and whether it is a tile of a multicore die (no L2 or system bus of its own). */
export interface Fit {
  cw: number;
  tile: boolean;
}

/** The width from stage column `a` to stage column `b`. */
export type Cover = (a: number, b: number) => number;
