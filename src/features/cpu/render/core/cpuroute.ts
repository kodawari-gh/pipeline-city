// The channel router of the die floorplans: every wire runs through the gutters between the blocks. Generic over the block kind, so the
// other plans (render/gpu, ...) use it too.
import { dockLink } from '../die/glyphgeom';
import type * as cpuplan from './cpuplan';
import { RouteGrid } from './routegrid';
import { RouteSearch } from './routesearch';
import { corners, jog } from './routeshape';

/** What the router and a placer need of a block: an id, a rect and the frame it sits in. */
export interface Boxed {
  id: string;
  rect: cpuplan.Rect;
  parent?: string;
}

export interface WireSpec<K extends string = cpuplan.LinkKind> {
  id: string;
  kind: K;
  from: string;
  to: string;
  lanes?: 1 | 2 | 3 | 4;
  label?: string;
  both?: boolean;
}
export type LinkSpec = WireSpec;
export type Wire<K extends string> = Required<Pick<WireSpec<K>, 'id' | 'kind' | 'from' | 'to' | 'lanes'>> &
  Pick<WireSpec<K>, 'label' | 'both'> & { pts: cpuplan.Pt[] };

export interface Routing<B extends Boxed, K extends string> {
  die: cpuplan.Rect;
  blocks: B[];
  specs: WireSpec<K>[];
  /** May run the ends of a wire on into the blocks' symbols. */
  dock?: (link: { from: B; to: B; id: string }, pts: cpuplan.Pt[]) => cpuplan.Pt[];
  /** Prefixes the errors. */
  tag?: string;
}

/** The state the links of one routing share. */
interface Router<B extends Boxed> {
  grid: RouteGrid;
  search: RouteSearch;
  byId: ReadonlyMap<string, B>;
  tag: string;
}

/** A grid with every block on it. A frame (a block other blocks name as their parent) is a container, not an obstacle. */
function gridOf(die: cpuplan.Rect, blocks: Boxed[]): RouteGrid {
  const grid = new RouteGrid(die);
  const frames = new Set(blocks.map((b) => b.parent).filter((p): p is string => p !== undefined));
  for (const b of blocks) {
    if (!frames.has(b.id)) {
      grid.block(b.rect);
    }
  }
  return grid;
}

/** The two blocks a link joins. */
interface Ends<B extends Boxed> {
  from: B;
  to: B;
}

/** The points of one link's wire between its two blocks; its cells are marked as used. */
function path<B extends Boxed>(
  { grid, search, tag }: Router<B>,
  spec: WireSpec<string>,
  { from: a, to: b }: Ends<B>,
): cpuplan.Pt[] {
  const src = grid.ports(a.rect);
  const dst = grid.ports(b.rect);
  if (src.length === 0 || dst.length === 0) {
    throw new Error(`${tag}: link ${spec.id}: no free edge on ${src.length === 0 ? spec.from : spec.to}`);
  }
  const target = new Map(dst.map((p) => [p.cell, p]));
  const found = search.run({ src, target, goal: b.rect });
  // the first cell of the path is a source port (its start direction says which side), the last a target port
  const first = src.find((p) => p.cell === found?.cells[0] && p.side === found.heading);
  const last = target.get(found?.cells.at(-1) ?? -1);
  if (!found || !first || !last) {
    throw new Error(`${tag}: no route for link ${spec.id} (${spec.from} to ${spec.to})`);
  }
  const pts: cpuplan.Pt[] = [grid.onEdge(a.rect, first)];
  for (const cell of found.cells) {
    pts.push(grid.point(cell));
    grid.used[cell] = 1;
  }
  pts.push(grid.onEdge(b.rect, last));
  return jog(a.rect, b.rect, corners(pts));
}

/** One spec as the wire it becomes, along `pts`. */
function wire<K extends string>(spec: WireSpec<K>, pts: cpuplan.Pt[]): Wire<K> {
  const out: Wire<K> = {
    id: spec.id,
    kind: spec.kind,
    from: spec.from,
    to: spec.to,
    pts,
    lanes: spec.lanes ?? 2,
  };
  if (spec.label !== undefined && spec.label !== '') {
    out.label = spec.label;
  }
  if (spec.both === true) {
    out.both = true;
  }
  return out;
}

/**
 * Route every wire through the gutters: orthogonal, as few bends as it can, keeping clear of every block, and avoiding the cells earlier wires
 * already use. The ends are on the facing edges of the two blocks; `dock` may run them on into the blocks' symbols.
 */
export function routeWires<B extends Boxed, K extends string>(routing: Routing<B, K>): Wire<K>[] {
  const { die, blocks, specs, dock, tag = 'plan' } = routing;
  const grid = gridOf(die, blocks);
  const router = { grid, search: new RouteSearch(grid), byId: new Map(blocks.map((b) => [b.id, b])), tag };
  return specs.map((spec) => {
    const a = router.byId.get(spec.from);
    const b = router.byId.get(spec.to);
    if (!a || !b) {
      throw new Error(`${tag}: link ${spec.id}: unknown block ${spec.from} / ${spec.to}`);
    }
    const pts = path(router, spec, { from: a, to: b });
    return wire(spec, dock ? dock({ from: a, to: b, id: spec.id }, pts) : pts);
  });
}

/** The CPU die's instance: wires docked into the block symbols. */
export function routeLinks(die: cpuplan.Rect, blocks: cpuplan.Block[], specs: LinkSpec[]): cpuplan.Link[] {
  return routeWires({ die, blocks, specs, dock: dockLink, tag: 'cpuplan' });
}

/** The CPU die's wires left on the block edges. */
export function routeEdgeLinks(die: cpuplan.Rect, blocks: cpuplan.Block[], specs: LinkSpec[]): cpuplan.Link[] {
  return routeWires({ die, blocks, specs, tag: 'cpuplan' });
}
