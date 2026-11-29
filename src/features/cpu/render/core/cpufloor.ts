// The floorplan engine of the CPU die (docs/DIE.md): a slicing layout that fills a rectangle edge to edge (rows and columns of blocks
// with weights, a gutter between siblings), and a channel router (`cpuroute.ts`) that finds each wire's route through the gutters. Pure
// geometry. The tree (`placeTree`) and the router (`routeWires`) are generic over the block kind and need only `{id, rect, parent?}`, so the
// GPU card plan (render/gpu) uses them too; `place` and `routeLinks` are the CPU die's instances.

import * as cpuplan from './cpuplan';

export * from './cpuroute';

/** The gutter between sibling blocks: the wires run in it. */
export const GAP = 14;

export interface Spec<K extends string = cpuplan.BlockKind> {
  id: string;
  kind: K;
  label: string;
  sub?: string;
  /** Show this many cells (registers, entries, lines), laid out as an exact grid. */
  cells?: number;
  /** Force the cell grid to cols x rows (bit-slices, lanes) instead of the best-fitting exact grid. */
  shape?: [number, number];
  ring?: boolean;
  /** `edge` (the board-facing ring, shared by the cores) or `core`; inherited from the enclosing split when absent. */
  zone?: cpuplan.Block['zone'];
  stage?: number;
  lane?: number;
  unit?: string;
}
export interface Leaf<K extends string = cpuplan.BlockKind> {
  spec: Spec<K>;
  f?: number;
  px?: number;
}
export interface Split<K extends string = cpuplan.BlockKind> {
  dir: 'row' | 'col';
  kids: Node<K>[];
  /** Weight (default 1) or a fixed size in pixels along the parent's axis. */
  f?: number;
  px?: number;
  gap?: number;
  /** A frame (a pipeline stage's column): a block drawn behind its children, with a title strip. */
  frame?: Spec<K>;
  pad?: number;
  title?: number;
  zone?: cpuplan.Block['zone'];
}
export type Node<K extends string = cpuplan.BlockKind> = Leaf<K> | Split<K>;

const isSplit = <K extends string>(n: Node<K>): n is Split<K> => 'dir' in n;

interface Sized {
  f?: number | undefined;
  px?: number | undefined;
}

export const leaf = <K extends string = cpuplan.BlockKind>(
  id: string,
  kind: K,
  o: Pick<Spec<K>, 'label'> & Partial<Spec<K>> & Sized,
): Leaf<K> => {
  const { f, px, ...spec } = o;
  return { spec: { id, kind, ...spec }, ...(f === undefined ? {} : { f }), ...(px === undefined ? {} : { px }) };
};
export const row = <K extends string = cpuplan.BlockKind>(
  kids: Node<K>[],
  o: Omit<Split<K>, 'dir' | 'kids'> = {},
): Split<K> => ({ dir: 'row', kids, ...o });
export const col = <K extends string = cpuplan.BlockKind>(
  kids: Node<K>[],
  o: Omit<Split<K>, 'dir' | 'kids'> = {},
): Split<K> => ({ dir: 'col', kids, ...o });

const sizeOf = (n: Node<string>): Sized => ({ f: n.f, px: n.px });

/** Start and size of each child along an axis of length `total`, the gutter between them; whole pixels, the gutters exact. */
export function spans(total: number, kids: Sized[], gap: number): [number, number][] {
  const fixed = kids.reduce((n, k) => n + (k.px ?? 0), 0);
  const free = total - fixed - gap * (kids.length - 1);
  const wsum = kids.reduce((n, k) => n + (k.px === undefined ? (k.f ?? 1) : 0), 0) || 1;
  const out: [number, number][] = [];
  let x = 0;
  for (const k of kids) {
    const s = k.px ?? (free * (k.f ?? 1)) / wsum;
    const a = Math.round(x),
      b = Math.round(x + s);
    out.push([a, b - a]);
    x += s + gap;
  }
  return out;
}

const filled = (v: string | undefined): v is string => v !== undefined && v !== '';

/** The optional fields a block takes from its spec when they are set. */
function details(s: Spec, parent: string | undefined): Partial<cpuplan.Block> {
  return {
    ...(filled(s.sub) ? { sub: s.sub } : {}),
    ...(filled(parent) ? { parent } : {}),
    ...(s.stage === undefined ? {} : { stage: s.stage }),
    ...(s.lane === undefined ? {} : { lane: s.lane }),
    ...(filled(s.unit) ? { unit: s.unit } : {}),
  };
}

/** The cell grid of a block: the forced shape, else the best exact grid for its cell count. */
function gridOf(s: Spec, r: cpuplan.Rect): cpuplan.Block['grid'] {
  const ring = s.ring === true ? { ring: true } : {};
  if (s.shape) {
    return { cols: s.shape[0], rows: s.shape[1], count: s.shape[0] * s.shape[1], ...ring };
  }
  return s.cells !== undefined && s.cells !== 0
    ? { ...cpuplan.gridExact(s.cells, r.w - 16, Math.max(8, r.h - 44)), ...ring }
    : undefined;
}

/** Where a block is made: the frame it sits in, the zone it inherits, and whether it is itself the frame behind a split's children. */
interface Placement {
  parent: string | undefined;
  zone: cpuplan.Block['zone'];
  frame: boolean;
}

function make(s: Spec, r: cpuplan.Rect, { parent, zone }: Placement): cpuplan.Block {
  const grid = gridOf(s, r);
  return {
    id: s.id,
    kind: s.kind,
    label: s.label,
    rect: { ...r },
    zone: s.zone ?? zone,
    ...details(s, parent),
    ...(grid ? { grid } : {}),
  };
}

/** Builds the block of a spec. */
type Maker<K extends string, B> = (s: Spec<K>, r: cpuplan.Rect, at: Placement) => B;

export interface Placing<K extends string, B> {
  /** Gets the blocks, a frame before its children. */
  out: B[];
  mk: Maker<K, B>;
  zone?: cpuplan.Block['zone'];
  parent?: string | undefined;
}

/** The part of a framed split's rect its children fill: inside the padding, below the title strip. */
function framed<K extends string>({ pad = 8, title = 22 }: Split<K>, r: cpuplan.Rect): cpuplan.Rect {
  return { x: r.x + pad, y: r.y + title, w: r.w - 2 * pad, h: r.h - title - pad };
}

/** The rects of a split's children inside `inner`. */
function childRects<K extends string>(node: Split<K>, inner: cpuplan.Rect): [Node<K>, cpuplan.Rect][] {
  const horizontal = node.dir === 'row';
  const sp = spans(horizontal ? inner.w : inner.h, node.kids.map(sizeOf), node.gap ?? GAP);
  return node.kids.map((k, i) => {
    const [a, s] = sp[i] ?? [0, 0];
    const rect = horizontal
      ? { x: inner.x + a, y: inner.y, w: s, h: inner.h }
      : { x: inner.x, y: inner.y + a, w: inner.w, h: s };
    return [k, rect];
  });
}

/** Lay a tree out in `r`, pushing the blocks made by `mk`. */
export function placeTree<K extends string, B>(node: Node<K>, r: cpuplan.Rect, placing: Placing<K, B>): void {
  const { out, mk, parent } = placing;
  const outer = placing.zone ?? 'core';
  if (!isSplit(node)) {
    out.push(mk(node.spec, r, { parent, zone: outer, frame: false }));
    return;
  }
  const zone = node.zone ?? outer;
  if (node.frame) {
    out.push(mk(node.frame, r, { parent, zone, frame: true }));
  }
  const inner = node.frame ? framed(node, r) : r;
  const inside = { out, mk, zone, parent: node.frame ? node.frame.id : parent };
  for (const [kid, rect] of childRects(node, inner)) {
    placeTree(kid, rect, inside);
  }
}

/** The CPU die's maker: a frame is a block of kind 'stage'. */
const cpuBlock: Maker<cpuplan.BlockKind, cpuplan.Block> = (s, r, at) =>
  make(at.frame ? { ...s, kind: 'stage' } : s, r, at);

/** The CPU die's instance, in the core zone. */
export function place(node: Node, r: cpuplan.Rect, out: cpuplan.Block[]): void {
  placeTree(node, r, { out, mk: cpuBlock });
}

/** The CPU die's instance, in the edge zone. */
export function placeEdge(node: Node, r: cpuplan.Rect, out: cpuplan.Block[]): void {
  placeTree(node, r, { out, mk: cpuBlock, zone: 'edge' });
}
