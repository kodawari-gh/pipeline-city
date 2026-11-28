// The ways along the die's own wires: the routes between blocks, and the points along them (see diemotion.ts).

import type { Block, CpuPlan, Link, Pt } from '../core/cpuplan';
import type { Route, Span, Walk } from './motiontypes';
import { nth } from '@/features/board/render/wiring/lane';

export const clamp01 = (t: number): number => Math.max(0, Math.min(1, t));

const SIDE_KINDS: ReadonlySet<string> = new Set(['imm', 'regfile', 'predictor']);
const ROUTE_KINDS: ReadonlySet<string> = new Set(['data', 'control']); // an instruction does not travel the memory wires (its address and data do: packets)
export const centre = (b: Block): Pt => [b.rect.x + b.rect.w / 2, b.rect.y + b.rect.h / 2];
const dist = (a: Pt, b: Pt): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
const routes = new WeakMap<CpuPlan, Map<string, Route | null>>();

/** The length of a polyline. */
function traceLength(pts: Pt[]): number {
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    total += dist(nth(pts, i), nth(pts, i - 1));
  }
  return total;
}

/** The points of a link, in the order they are walked. */
const walked = ({ link, reverse }: Walk): Pt[] => (reverse ? link.pts.toReversed() : link.pts);

/** The value a search has for block `id` (it has one for every block it has reached). */
function known<T>(map: ReadonlyMap<string, T>, id: string): T {
  const v = map.get(id);
  if (v === undefined) {
    throw new Error(`no way to the block ${id}`);
  }
  return v;
}

/** A link walked to (or from) block `id`. */
interface Hop extends Walk {
  id: string;
}

/** The hop an instruction at block `u` can take along `link`, if it is a wire it can take from there. */
function hopFrom(link: Link, u: string): Hop | null {
  if (!ROUTE_KINDS.has(link.kind)) {
    return null;
  }
  const reverse = link.to === u && link.from !== u;
  if (link.from !== u && !reverse) {
    return null;
  }
  return { id: reverse ? link.from : link.to, link, reverse };
}

/** The cost of walking `link` from block `u` to block `v`. */
function hopCost(link: Link, u: Block, v: Block): number {
  // the side units (immediate, register file, predictor) are not on the way from stage to stage: going through one costs extra
  return traceLength(link.pts) + dist(centre(u), centre(v)) * 0.3 + (SIDE_KINDS.has(v.kind) ? 5000 : 0);
}

/** Takes the block with the lowest cost out of `todo`. */
function takeNearest(todo: Set<string>, cost: Map<string, number>): string {
  let u = '',
    best = Infinity;
  for (const id of todo) {
    const c = known(cost, id);
    if (c < best) {
      best = c;
      u = id;
    }
  }
  todo.delete(u);
  return u;
}

/** Dijkstra over blocks (an edge is a link walked either way): for each block reached on the way to `to`, the hop back towards `from`. */
function shortestHops(plan: CpuPlan, by: Map<string, Block>, { from, to }: Span): Map<string, Hop> {
  const cost = new Map<string, number>([[from, 0]]);
  const prev = new Map<string, Hop>();
  const todo = new Set<string>([from]);
  while (todo.size > 0) {
    const u = takeNearest(todo, cost);
    if (u === to) {
      break;
    }
    for (const l of plan.links) {
      const hop = hopFrom(l, u);
      const next = hop ? by.get(hop.id) : undefined;
      if (!hop || !next) {
        continue;
      }
      const total = known(cost, u) + hopCost(l, known(by, u), next);
      if (total < (cost.get(next.id) ?? Infinity)) {
        cost.set(next.id, total);
        prev.set(next.id, { id: u, link: l, reverse: hop.reverse });
        todo.add(next.id);
      }
    }
  }
  return prev;
}

/** The route along the hops of `prev` from `a` to `b`, or null when there is none or it is a long way round. */
function wiredRoute(by: Map<string, Block>, prev: Map<string, Hop>, [a, b]: [Block, Block]): Route | null {
  if (!prev.has(b.id)) {
    return null;
  }
  const hops: Hop[] = [];
  for (let v = b.id; v !== a.id; v = known(prev, v).id) {
    hops.unshift({ ...known(prev, v), id: v });
  }
  const pts: Pt[] = [centre(a)];
  for (const h of hops) {
    const end = known(by, h.id);
    pts.push(...walked(h), centre(end));
  }
  const len = traceLength(pts);
  if (len > dist(centre(a), centre(b)) * 4 + 900) {
    return null;
  }
  return { pts, len, links: hops.map((h) => ({ link: h.link, reverse: h.reverse })) };
}

function findRoute(plan: CpuPlan, span: Span): Route | null {
  const by = new Map(plan.blocks.map((b) => [b.id, b]));
  const a = by.get(span.from),
    b = by.get(span.to);
  if (!a || !b) {
    return null;
  }
  if (span.from === span.to) {
    return { pts: [centre(a), centre(a)], len: 0, links: [] };
  }
  const wired = wiredRoute(by, shortestHops(plan, by, span), [a, b]);
  return wired ?? { pts: [centre(a), centre(b)], len: dist(centre(a), centre(b)), links: [] };
}

/** The shortest way from one block's middle to another's along the plan's data wires (through the blocks in between), or null. */
export function routeBetween(plan: CpuPlan, from: string, to: string): Route | null {
  let cache = routes.get(plan);
  if (!cache) {
    cache = new Map();
    routes.set(plan, cache);
  }
  const key = `${from}>${to}`;
  if (cache.has(key)) {
    return cache.get(key) ?? null;
  }
  const out = findRoute(plan, { from, to });
  cache.set(key, out);
  return out;
}

/** The way one step of an instruction goes: along the wires if they join the two blocks in a few hops, else a straight glide (the unpipelined die has no wires between its stages). */
export function stepRoute(plan: CpuPlan, { from, to }: Span, maxHops = 3): Route | null {
  const rt = routeBetween(plan, from, to);
  if (!rt) {
    return null;
  }
  if (rt.links.length > 0 && rt.links.length <= maxHops) {
    return rt;
  }
  const a = nth(rt.pts, 0),
    b = nth(rt.pts, -1);
  return { pts: [a, b], len: dist(a, b), links: [] };
}

/** The point a fraction `u` (0..1) of the way along a polyline, by length. */
export function pointAt(pts: Pt[], u: number): Pt {
  const total = traceLength(pts);
  if (total === 0) {
    return nth(pts, 0);
  }
  let d = clamp01(u) * total;
  for (let i = 1; i < pts.length; i++) {
    const a = nth(pts, i - 1),
      b = nth(pts, i);
    const seg = dist(b, a);
    if (d <= seg || i === pts.length - 1) {
      const t = seg > 0 ? Math.min(1, d / seg) : 0;
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    }
    d -= seg;
  }
  return nth(pts, -1);
}

/**
 * The point a fraction `u` (0..1) of the way along the traces of a route: the links' own polylines one after another by length. The gaps inside
 * the blocks between two links are not travelled (the pulse is always on a trace and passes into the next one at the block's edge).
 */
export function wirePoint(rt: Route, u: number): Pt | null {
  const lens = rt.links.map((h) => traceLength(h.link.pts));
  let total = 0;
  for (const len of lens) {
    total += len;
  }
  if (rt.links.length === 0 || total <= 0) {
    return null;
  }
  let d = clamp01(u) * total;
  for (const [k, h] of rt.links.entries()) {
    const len = nth(lens, k);
    if (d <= len || k === rt.links.length - 1) {
      return pointAt(walked(h), len > 0 ? d / len : 0);
    }
    d -= len;
  }
  return null;
}

/** The link joining two blocks, and whether it is walked backwards. */
export function linkBetween(plan: CpuPlan, { from, to }: Span, kinds?: readonly string[]): Walk | null {
  for (const l of plan.links) {
    if (kinds && !kinds.includes(l.kind)) {
      continue;
    }
    if (l.from === from && l.to === to) {
      return { link: l, reverse: false };
    }
    if (l.from === to && l.to === from) {
      return { link: l, reverse: true };
    }
  }
  return null;
}
