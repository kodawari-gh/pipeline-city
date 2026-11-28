import { NPU_DESC_WORDS, NPU_NO_BIAS, NpuOp } from '@/core/sim/memmap';
import { NPU_CELL_WORDS } from '../sim/port';

// What the stretches of card memory are for, by the descriptors that name them (the colours of the card memory map, npuglyph.ts).

/** What a stretch of card memory is for, by the descriptors that name it. */
export interface NpuRegion {
  lo: number;
  hi: number;
  kind: 'w' | 'x' | 'out' | 'bias' | 'list';
}
/** The colour of each kind of region, and its name in the key (the order is the order in the key, and the priority where regions overlap). */
export const REGION_KINDS: {
  kind: NpuRegion['kind'];
  color: 'ld' | 'alu' | 'st' | 'mul' | 'br';
  name: string;
}[] = [
  { kind: 'list', color: 'br', name: 'list' },
  { kind: 'w', color: 'ld', name: 'weights' },
  { kind: 'bias', color: 'mul', name: 'bias' },
  { kind: 'out', color: 'st', name: 'result' },
  { kind: 'x', color: 'alu', name: 'data' },
];

/** A dense layer as the region finder reads it. */
interface RegionLayer {
  w: number;
  x: number;
  out: number;
  bias: number;
  n: number;
}

/** A descriptor as the region finder reads it (the list of the card, or a logged step of a replay). */
export interface RegionEntry {
  op: number;
  a: number;
  b: number;
  layer?: RegionLayer;
}

/** What a tile load, a store or a bias names, for a grid of K. */
function tileRegions(e: RegionEntry, K: number): NpuRegion[] {
  const tile = K * K * 4;
  if (e.op === NpuOp.Load) {
    return [{ lo: e.b, hi: e.b + tile, kind: 'x' }];
  }
  if (e.op === NpuOp.Store) {
    return [{ lo: e.b, hi: e.b + tile, kind: 'out' }];
  }
  return e.op === NpuOp.Bias ? [{ lo: e.b, hi: e.b + K * 4, kind: 'bias' }] : [];
}

/** The weights, biases, inputs and result of dense layer `l` of `count`. */
function layerRegions(y: RegionLayer, l: number, count: number): NpuRegion[] {
  const sz = y.n * y.n * 4;
  const out: NpuRegion[] = [{ lo: y.w, hi: y.w + sz, kind: 'w' }];
  if (y.bias !== NPU_NO_BIAS) {
    out.push({ lo: y.bias, hi: y.bias + y.n * 4, kind: 'bias' });
  }
  if (l === 0) {
    out.push({ lo: y.x, hi: y.x + sz, kind: 'x' });
  }
  out.push({ lo: y.out, hi: y.out + sz, kind: l === count - 1 ? 'out' : 'x' });
  return out;
}

/**
 * The regions the descriptors name, for the key of card memory: the list itself, and for each dense layer its weights, its biases, its inputs (the first layer's,
 * and the buffers between layers) and its result (the last layer's). A tile load names data, a store a result, a bias its row.
 */
// oxlint-disable-next-line eslint/max-params -- the list, the grid and the two list registers, as the card holds them
export function regionsOf(entries: readonly RegionEntry[], K: number, descAt: number, count: number): NpuRegion[] {
  const list: NpuRegion[] = count > 0 ? [{ lo: descAt, hi: descAt + count * NPU_DESC_WORDS * 4, kind: 'list' }] : [];
  const layers = entries.flatMap((e) =>
    e.op === NpuOp.Layer && e.layer !== undefined && e.layer.n > 0 ? [e.layer] : [],
  );
  return [
    ...list,
    ...entries.flatMap((e) => tileRegions(e, K)),
    ...layers.flatMap((y, l) => layerRegions(y, l, layers.length)),
  ];
}

/** The kind of region a cell of card memory belongs to (the first by the order of `REGION_KINDS`), or null. */
export function cellKind(i: number, regions: readonly NpuRegion[]): NpuRegion['kind'] | null {
  const bytes = NPU_CELL_WORDS * 4,
    lo = i * bytes,
    hi = lo + bytes;
  for (const k of REGION_KINDS) {
    if (regions.some((r) => r.kind === k.kind && r.lo < hi && r.hi > lo)) {
      return k.kind;
    }
  }
  return null;
}
