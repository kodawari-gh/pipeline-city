// The memory parts of a graphics card, alive (docs/DIE.md "Memory", docs/GPU.md section 7): the data an instruction moves is shown inside the parts it moves
// through, the way the RAM sticks show theirs (ramview.ts): card memory is a map of cells that fill as words are written, an access opens a row into the row
// buffer under the map and the words of that row read out in its slots; each bank lights the word line of the word it serves, round after round, with the word
// beside it; a cache lists the lines it holds, tag and words, and the line an access hit lights up; the register file prints the values of the lanes the
// instruction reads and writes in the rows it names. Pure geometry and data, no Pixi: `gpuMemLive` (gpumemlive.ts) is what the view draws over the symbols,
// the places come from gpumemgeom.ts, the magnifier's words from here; the tests read them.

import { gpuDisassemble } from '../sim/isa/isa';
import { GPU_CODE } from '@/core/sim/memmap';
import * as geom from './gpumemgeom';
import type { GpuStep } from '../sim/isa/ref';
import { gpuOpClass } from '../sim/gpucode';
import type { OpClass } from '../../jobs/sim/jobcode';

export const { bankGeom, dramCellRect, dramFill, dramGeom, gpuRegion } = geom;
export { gpuMemLive, type MemCtx } from './gpumemlive';

/** Words the card memory's magnifier shows. */
export const LENS_ROWS = 9;

interface GpuLensRow {
  addr: number;
  hex: string;
  text: string;
  /** The class pill of an instruction, null for data. */ cls: OpClass | null;
  /** An address the instruction touched. */ current: boolean;
}
export interface GpuLens {
  title: string;
  /** The instruction in flight and the address it went to. */ tag: string;
  rows: GpuLensRow[];
  note: string;
  /** The first address touched, and the kind of access. */ addr: number;
  kind: GpuStep['kind'];
}

const REGION_NAME: Record<ReturnType<typeof geom.gpuRegion>, string> = {
  code: 'kernel code',
  args: 'launch arguments',
  frame: 'output frame',
  work: 'work memory',
};

/** A word of data as the magnifier reads it: nothing for an empty one. */
const dataText = (w: number): string => (w === 0 ? '' : String(geom.signed(w)));

/** One row of the magnifier: code as the instruction with its class, data as the number. */
function lensRow(addr: number, w: number, current: boolean): GpuLensRow {
  const code = addr < GPU_CODE.words * 4 && w !== 0,
    text = code ? gpuDisassemble(w) : dataText(w);
  return {
    addr,
    hex: (w >>> 0).toString(16).padStart(8, '0'),
    text,
    cls: code ? gpuOpClass(text.split(' ')[0] ?? '') : null,
    current,
  };
}

/**
 * What the magnifier on card memory reads, like the RAM's (ramview.ts): the words around the address a load or store touched, code as the instruction with
 * its class, data as the number, the touched words marked, the region named. Null for a step that touched nothing.
 */
export function gpuLensRows(step: GpuStep | null): GpuLens | null {
  const m = step?.mem,
    first = m?.addrs[0];
  if (!step || !m || first === undefined) {
    return null;
  }
  const touched = new Set(m.addrs),
    n = m.addrs.length,
    ins = step.word === undefined ? step.name : gpuDisassemble(step.word);
  return {
    title: 'Card memory',
    tag: `${ins}  @0x${geom.h4(first)}`,
    rows: Array.from(m.around, (w, k) => lensRow(m.at + 4 * k, w, touched.has(m.at + 4 * k))),
    note: `${REGION_NAME[geom.gpuRegion(first)]} · ${n} lane access${n === 1 ? '' : 'es'}`,
    addr: first,
    kind: step.kind,
  };
}
