import { NpuOp } from '@/core/sim/memmap';
import { box } from '@/core/render/ink';
import type { Theme } from '@/core/render/theme';
import { must } from '../../cpu/sim/must';
import * as diepulse from '../../cpu/render/die/diepulse';
import type { Rect } from '../../cpu/render/core/cpuplan';
import { NPU_KIND_COLOR } from './npuart';
import * as npuglyph from './npuglyph';
import type { CardView } from './npucard';

// The moving parts of an AI card's die: the glow of the blocks the launch is in, the lit parts and the numbers of the symbols, the packets on the wires.

interface Lit {
  rect: Rect;
  color: string;
  a: number;
  ring: boolean;
}

/** The blocks each operation of a descriptor works in. */
const OP_BLOCKS: Partial<Record<number, readonly string[]>> = {
  [NpuOp.Load]: ['cardmem', 'tiles'],
  [NpuOp.Matmul]: ['tiles', 'array'],
  [NpuOp.Macc]: ['tiles', 'array'],
  [NpuOp.Bias]: ['cardmem', 'post'],
  [NpuOp.Relu]: ['array', 'post'],
  [NpuOp.Store]: ['array', 'post', 'cardmem'],
  [NpuOp.Layer]: ['cardmem', 'tiles', 'array', 'post'],
};

/** The blocks the launch is in right now, and how strongly. */
function active(show: npuglyph.NpuShow | null): Map<string, number> {
  const out = new Map<string, number>();
  if (!show || show.phase === 'idle') {
    return out;
  }
  if (show.phase === 'in' || show.phase === 'out') {
    out.set('host', 1);
    out.set('ctl', 1);
    if (show.phase === 'in') {
      out.set('desc', 0.5);
    }
    return out;
  }
  out.set('desc', 1);
  for (const id of OP_BLOCKS[show.step?.op ?? 0] ?? []) {
    out.set(id, 1);
  }
  return out;
}

/** A small int32 hash of a list of integers. */
const hash = (list: readonly number[], seed: number): number => {
  let n = seed;
  for (const x of list) {
    // oxlint-disable-next-line unicorn/prefer-math-trunc -- `| 0` wraps the hash to int32; Math.trunc does not
    n = (n * 31 + x) | 0;
  }
  return n;
};

const showSig = (show: npuglyph.NpuShow): string => {
  const flags = `${show.done ? 1 : 0}${show.error ? 1 : 0}`,
    tiles = show.tiles.map((t) => (t ? 1 : 0)).join(''),
    fill = show.fill.map((x) => Math.round(x * 16));
  return `${show.cycles}|${show.count}|${flags}|${tiles}|${hash(show.acc, 7)}|${hash(fill, 5)}`;
};

/** The look of a card that sits still, as a string: an idle card only needs a redraw when it changes (the clock lane blinks every 160 ms). Empty for a card that moves. */
export function stillSig(
  c: CardView,
  show: npuglyph.NpuShow | null,
  { now, showText, showDetail }: { now: number; showText: boolean; showDetail: boolean },
): string {
  const still =
    !show || (show.phase === 'idle' && !c.touch && c.packets.length === 0 && c.trails.size === 0 && c.glow.size === 0);
  if (!still) {
    return '';
  }
  return `${show ? showSig(show) : '-'}|${Math.floor(now / 160)}|${showText ? 1 : 0}${showDetail ? 1 : 0}`;
}

/** Raise the glow of the blocks the launch is in, and let the others fade. */
function stepGlow(T: Theme, c: CardView, want: ReadonlyMap<string, number>): void {
  for (const [id, k] of want) {
    const { kind } = must(
      c.geo.plan.blocks.find((b) => b.id === id),
      `card block ${id}`,
    );
    c.glow.set(id, { v: Math.min(1, (c.glow.get(id)?.v ?? 0) + 0.25 * k), color: T[NPU_KIND_COLOR[kind]] });
  }
  for (const [id, g] of c.glow) {
    if (!want.has(id)) {
      g.v *= 0.9;
      if (g.v < 0.02) {
        c.glow.delete(id);
      }
    }
  }
}

/** Write the numbers of the symbols (those of a block that shows none are hidden) and give the parts to light. */
function liveParts(T: Theme, c: CardView, show: npuglyph.NpuShow | null): Lit[] {
  const lit: Lit[] = [],
    used = new Set<string>();
  if (show) {
    for (const { b, a } of c.areas) {
      const live = npuglyph.npuLive(b, a, show);
      for (const l of live.lit) {
        if (l.a > 0) {
          lit.push({ rect: l.rect, color: T[l.color], a: l.a, ring: l.ring === true });
        }
      }
      let ct = c.cellTexts.get(b.id);
      if (!ct) {
        ct = new diepulse.CellTexts(c.texts);
        c.cellTexts.set(b.id, ct);
      }
      used.add(b.id);
      for (const [n, x] of live.texts.entries()) {
        ct.line(n, { text: x.top, rect: x.rect, color: x.ink === true ? T.ink : T.on, fit: x.fit });
      }
      ct.hideFrom(live.texts.length);
    }
  }
  for (const [id, ct] of c.cellTexts) {
    if (!used.has(id)) {
      ct.hideFrom(0);
    }
  }
  return lit;
}

function drawGlow(c: CardView): void {
  const byId = new Map(c.geo.plan.blocks.map((b) => [b.id, b]));
  const gg = c.glowG;
  gg.clear();
  for (const [id, g] of c.glow) {
    const b = byId.get(id);
    if (b) {
      box(gg, b.rect.x, b.rect.y, b.rect.w, b.rect.h, 3, {
        fill: g.color,
        fa: 0.14 * g.v,
        stroke: g.color,
        lw: 2.5,
        sa: 0.55 * g.v,
      });
    }
  }
}

function drawLit(c: CardView, lit: readonly Lit[]): void {
  c.litG.clear();
  for (const l of lit) {
    box(
      c.litG,
      l.rect.x,
      l.rect.y,
      l.rect.w,
      l.rect.h,
      1.5,
      l.ring ? { stroke: l.color, lw: 1.5, sa: l.a } : { fill: l.color, fa: l.a },
    );
  }
}

/** Draw what moves on card `c` at `now`. */
export function drawCard(c: CardView, show: npuglyph.NpuShow | null, { T, now }: { T: Theme; now: number }): void {
  stepGlow(T, c, active(show));
  const lit = liveParts(T, c, show);
  drawGlow(c);
  drawLit(c, lit);
  diepulse.drawTrails(c.trailG, c.trails, { now, zoom: 1 });
  c.packets = diepulse.drawPackets(c.packetG, c.packets, { now, zoom: 1, ink: T.ink });
}
