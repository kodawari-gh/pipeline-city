import type { Theme } from '@/core/render/theme';
import type { Pt } from '../../../cpu/render/core/cpuplan';
import * as diepulse from '../../../cpu/render/die/diepulse';
import { CYCLES_PER_SEC } from '../../../cpu/render/die/diemotion';
import * as gpuroute from '../plan/gpuroute';
import type { GpuSnap } from '@/worker/game/types';
import { kindColor } from './base';
import type { CardView } from './state';
import type { TrafficHops } from './types';

// The moving parts of a card: packets on the wires, and the glow of the blocks they reach.

/** Milliseconds one card cycle lasts in the replay. */
const CYCLE_MS = 1000 / CYCLES_PER_SEC;

export interface MotionCtx {
  /** The replay's own clock (ms). */
  now: number;
  /** Held on a cycle (scrubbed): nothing travels. */
  frozen: boolean;
  onTraffic: ((slot: string, hops: TrafficHops) => void) | undefined;
}

interface Send {
  route: gpuroute.Hop[];
  color: string;
  cost: number;
  back?: boolean;
}

/** A hop of a route as a link in card coordinates, for the packets. */
function hopLink(c: CardView, h: gpuroute.Hop) {
  const o = c.plan.origin;
  return { id: h.link.id, lanes: h.link.lanes, pts: h.link.pts.map((p): Pt => [p[0] + o.x, p[1] + o.y]) };
}

/** Send an instruction along its route: a packet on each wire in turn, in its colour. One card cycle a wire on the engines that pipeline, the instruction's own length shared out on the unit. */
function fly(ctx: MotionCtx, c: CardView, { route, color, cost, back = false }: Send): void {
  const n = route.length;
  if (n === 0) {
    return;
  }
  // (a load brings its word from the card memory: the way back along the route)
  ctx.onTraffic?.(c.slot, back ? route.map((h) => ({ link: h.link, reverse: !h.reverse })) : route);
  const pipelined = c.plan.die.input.kind !== 'simd',
    sp = pipelined ? CYCLE_MS * 0.9 : Math.max(CYCLE_MS * 0.9, (Math.max(1, cost) * CYCLE_MS) / n),
    dur = Math.max(sp * 1.1, 180);
  for (const [i, h] of route.entries()) {
    const link = hopLink(c, h),
      t0 = ctx.now + i * sp,
      { packet, trail } = diepulse.packetOn(link, { reverse: h.reverse, t0, dur, color });
    c.packets.push(packet);
    c.trails.set(link.id, trail);
    c.flights.push({ to: h.reverse ? h.link.from : h.link.to, t0, dur, color });
  }
}

/** Held on a cycle: nothing travels, the path the instruction on show took stays lit. */
function holdPaths(T: Theme, c: CardView, now: number): void {
  c.packets = [];
  c.flights = [];
  c.sent.clear();
  for (const sm of c.tick.sms) {
    if (!sm.step) {
      continue;
    }
    for (const h of gpuroute.gpuRoute(c.plan.die, sm.step, sm.sm)) {
      const link = hopLink(c, h);
      const color = kindColor(T, sm.step.kind);
      const { trail } = diepulse.packetOn(link, { reverse: h.reverse, t0: now, dur: 1, color });
      c.trails.set(link.id, { ...trail, t0: now - 250 });
    }
  }
}

/** Send the launch and each SM's new instruction, once each. */
function sendSteps(T: Theme, { c, s }: { c: CardView; s: GpuSnap }, ctx: MotionCtx): void {
  const { die } = c.plan;
  if (s.phase === 'in' && c.sent.get(-1) !== `in:${s.launches}`) {
    c.sent.set(-1, `in:${s.launches}`);
    fly(ctx, c, { route: gpuroute.launchRoute(die), color: T.br, cost: 4 });
  }
  for (const sm of c.tick.sms) {
    const key = `${s.launches}:${sm.index}`;
    if (c.sent.get(sm.sm) === key) {
      continue;
    }
    c.sent.set(sm.sm, key);
    if (sm.step) {
      fly(ctx, c, {
        route: gpuroute.gpuRoute(die, sm.step, sm.sm),
        color: kindColor(T, sm.step.kind),
        cost: sm.step.cost,
        back: sm.step.kind === 'ld',
      });
    }
  }
}

/** Blocks glow while a packet is arriving in them. */
function glowBlocks(c: CardView, now: number): void {
  const want = new Map<string, string>();
  for (const f of c.flights) {
    if (now >= f.t0) {
      want.set(f.to, f.color);
    }
  }
  for (const [id, color] of want) {
    c.glow.set(id, { v: Math.min(1, (c.glow.get(id)?.v ?? 0) + 0.25), color });
  }
  for (const [id, g] of c.glow) {
    if (want.has(id)) {
      continue;
    }
    g.v *= 0.9;
    if (g.v < 0.02) {
      c.glow.delete(id);
    }
  }
}

/** Move the card's packets and glows to the replay's clock. */
export function moveCard(T: Theme, c: CardView, ctx: MotionCtx): void {
  const s = c.snap;
  if (!s) {
    c.sent.clear();
    c.packets = [];
    c.trails.clear();
    c.flights = [];
  } else if (ctx.frozen) {
    holdPaths(T, c, ctx.now);
  } else {
    sendSteps(T, { c, s }, ctx);
  }
  c.flights = c.flights.filter((f) => f.t0 + f.dur > ctx.now);
  glowBlocks(c, ctx.now);
}
