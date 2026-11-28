/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
import { Graphics } from 'pixi.js';
import { mix } from '@/core/render/ink';
import type { Theme } from '@/core/render/theme';
import * as dieart from '../../cpu/render/die/dieart';
import type { DiskBlock, DiskLink, DiskPlan } from './diskfloor';
import type { DriveKind } from './drives';

// The art of a drive's cutaway, in the CPU die's style (die/dieart.ts): a dark floor with a rim line in the tier's accent, macro blocks tinted in their
// kind's colour with a rim, trace bundles ending in pads, names and second lines (all by `planFar` and `planNear`). The data drawn over it (the capacity
// map, the cells, the head arm) is `diskdata.ts`; the spinning platter and the fill bar are here.

type Key = 'alu' | 'mul' | 'ld' | 'st' | 'br' | 'bad' | 'mute';
const BLOCK_COLOR: Record<DiskBlock['kind'], Key> = {
  iface: 'alu',
  ctrl: 'br',
  cache: 'ld',
  nand: 'mul',
  queue: 'st',
  pre: 'ld',
};
const LINK_COLOR: Record<DiskLink['kind'], Key> = { host: 'alu', data: 'st', channel: 'mul', ctl: 'mute' };

const ACCENT: Record<DriveKind, Key> = { hdd: 'ld', 'ssd-sata': 'mul', 'ssd-nvme': 'alu' };

/** The accent of a tier's rim: the spinning disk amber, the SATA SSD purple, the NVMe cyan. */
export const accentOf = (T: Theme, kind: DriveKind): string => T[ACCENT[kind]];

/** The die's art for a drive plan: blocks and links in the die's own look; the NAND dies' cells and the platter are drawn live. */
const STYLE: dieart.PlanStyle<DiskBlock, DiskLink> = {
  color: (T, b) => T[BLOCK_COLOR[b.kind]],
  linkColor: (T, l) => T[LINK_COLOR[l.kind]],
  frame: () => false,
  symbol: () => null,
  draw: () => {
    // The NAND cells and the platter are drawn live.
  },
  cells: () => [],
};

export interface StaticArt {
  /** The floor with its pads (and the platter's disc): the ground of the capacity map. */
  far: Graphics;
  /** The macro blocks in the die's own look: they come in with the architecture stage. */
  blocks: Graphics;
  /** Traces, names and second lines. */
  near: dieart.DieArt;
}

/** The part of the cutaway that never changes with the drive's contents. */
export function diskStatic(T: Theme, kind: DriveKind, plan: DiskPlan): StaticArt {
  const g = new Graphics(),
    accent = accentOf(T, kind);
  g.roundRect(0, 0, plan.w, plan.h, Math.min(plan.w, plan.h) * 0.03)
    .fill({ color: mix(T.die, '#000000', 0.25) })
    .stroke({ width: Math.max(1.5, plan.h * 0.008), color: mix(T.line, accent, 0.6) });
  // bond pads along the edges, like the die's
  const pad = plan.h * 0.016,
    step = pad * 2;
  for (let x = plan.w * 0.04; x + pad < plan.w * 0.96; x += step) {
    g.rect(x, plan.h * 0.012, pad, pad);
    g.rect(x, plan.h * 0.988 - pad, pad, pad);
  }
  g.fill({ color: T.pin, alpha: 0.55 });
  g.poly([plan.w * 0.012, plan.h * 0.012, plan.w * 0.04, plan.h * 0.012, plan.w * 0.012, plan.h * 0.06]).fill({
    color: accent,
    alpha: 0.9,
  });
  if (plan.platter) {
    const p = plan.platter;
    g.circle(p.cx, p.cy, p.R + p.R * 0.05)
      .fill({ color: mix(T.die, '#000000', 0.45) })
      .stroke({ width: Math.max(1.2, plan.h * 0.006), color: accent, alpha: 0.7 });
  }
  if (!plan.platter) {
    // a PCB: a row of decoupling capacitors beside the controller, test pads, and on a SATA drive the mounting hole
    const cw = plan.w * 0.014,
      ch = plan.h * 0.03;
    for (let i = 0; i < 8; i++) {
      g.roundRect(plan.w * 0.17 + i * cw * 1.9, plan.h * 0.07, cw, ch, 1.5);
    }
    g.fill({ color: mix(T.die, T.ink, 0.35), alpha: 0.9 });
    for (let i = 0; i < 8; i++) {
      g.rect(plan.w * 0.17 + i * cw * 1.9 + cw * 0.15, plan.h * 0.07 + ch * 0.2, cw * 0.7, ch * 0.6);
    }
    g.fill({ color: T.pin, alpha: 0.5 });
    for (let i = 0; i < 4; i++) {
      g.circle(plan.w * 0.05 + i * plan.w * 0.028, plan.h * 0.88, plan.h * 0.01);
    }
    g.fill({ color: T.pin, alpha: 0.6 });
    if (kind === 'ssd-sata') {
      g.circle(plan.w * 0.965, plan.h * 0.5, plan.h * 0.022)
        .fill({ color: T.bg })
        .stroke({ width: Math.max(1.2, plan.h * 0.006), color: accent, alpha: 0.7 });
    }
  }
  const blocks = new Graphics();
  dieart.planFar(blocks, T, { blocks: plan.blocks, style: STYLE });
  return { far: g, blocks, near: dieart.planNear(T, plan, STYLE) };
}

/** The platter's turning: sheen wedges and an index mark over the capacity map, at the angle the disk has turned to. */
export function drawSpin(
  g: Graphics,
  T: Theme,
  { plan, angle, busy }: { plan: DiskPlan; angle: number; busy: boolean },
): void {
  g.clear();
  const p = plan.platter;
  if (!p) {
    return;
  }
  for (let k = 0; k < 2; k++) {
    const a0 = angle + k * Math.PI;
    g.moveTo(p.cx, p.cy)
      .arc(p.cx, p.cy, p.R * 0.97, a0 - 0.26, a0 + 0.26)
      .closePath()
      .fill({ color: '#ffffff', alpha: busy ? 0.09 : 0.06 });
    g.moveTo(p.cx, p.cy)
      .arc(p.cx, p.cy, p.R * 0.97, a0 + 0.8, a0 + 0.9)
      .closePath()
      .fill({ color: '#ffffff', alpha: 0.04 });
  }
  const mx = p.cx + Math.cos(angle) * p.R * 1.02,
    my = p.cy + Math.sin(angle) * p.R * 1.02;
  g.circle(mx, my, Math.max(2, plan.h * 0.012)).fill({ color: busy ? T.ld : mix(T.ld, T.bg, 0.4) });
}

/** What the fill bar shows: the casing it runs along, the blocks in use of the capacity, and whether the drive burnt. */
interface Fill {
  w: number;
  h: number;
  used: number;
  cap: number;
  burnt: boolean;
}

/** The fill bar of the far view: the share of the drive that holds data, along the bottom of the casing. */
export function drawBar(g: Graphics, T: Theme, { w, h, used, cap, burnt }: Fill): void {
  g.clear();
  const bw = w * 0.5,
    bh = Math.max(4, h * 0.028),
    x = w * 0.04,
    y = h - bh - h * 0.035,
    share = cap > 0 ? Math.min(1, used / cap) : 0;
  g.roundRect(x, y, bw, bh, bh / 2).fill({ color: '#000000', alpha: 0.45 });
  if (share > 0) {
    const live = share > 0.9 ? T.ld : T.alu;
    g.roundRect(x, y, Math.max(bh, bw * share), bh, bh / 2).fill({ color: burnt ? T.bad : live, alpha: 0.95 });
  }
  g.roundRect(x, y, bw, bh, bh / 2).stroke({ width: 1.2, color: mix(T.line, T.ink, 0.3), alpha: 0.8 });
}
