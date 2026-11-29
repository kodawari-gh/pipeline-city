// The die's outer layer alive (docs/DIE.md "Uncore"): the parts around the cores (memory controller, shared L2 and its coherence, system bus, PCIe / NVMe / DMI,
// USB, display, power phases, thermal sensor, clock) show what they are doing, from the accesses the cores make and the machine's own readings. Pure state plus
// one painter per block; `dieview.ts` owns an `UncoreFx` and paints it over the art each frame.

/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
import type { Graphics } from 'pixi.js';
import { box, mix } from '@/core/render/ink';
import type { Theme } from '@/core/render/theme';
import { must } from '../../sim/must';
import * as dieart from './dieart';
import * as uncorestate from './uncorestate';

export { fresh, uncoreInput, type UncoreInput, type UncoreUnit } from './uncorestate';

/** Where a painter paints: the block, with the colours and the instant (game ms). */
interface Paint {
  g: Graphics;
  b: dieart.PlanBlock;
  T: Theme;
  now: number;
}

const { fresh } = uncorestate;
type UncoreInput = uncorestate.UncoreInput;

/** The VRM phases: each stub is lit by the load, all alike and steady (no shimmer, no blink), red over the budget or on a trip, dark when the machine is off. */
function power({ g, b, T }: Paint, inp: UncoreInput | null): void {
  if (!inp || inp.off) {
    return;
  }
  const load = Math.min(1.2, inp.loadW / inp.budgetW);
  for (const c of dieart.cellRects(b)) {
    if (inp.tripped) {
      box(g, c.x, c.y, c.w, c.h, 2, { fill: T.bad, fa: 0.55 });
    } else {
      box(g, c.x, c.y, c.w, c.h, 2, { fill: load > 1 ? T.bad : T.ld, fa: Math.min(0.85, load * 0.55) });
    }
  }
}

/** The thermal sensor: a bar that fills and shifts from cool to hot with the CPU's temperature, a red pulse on the frame while it throttles. */
function thermal({ g, b, T, now }: Paint, inp: UncoreInput | null): void {
  if (!inp || inp.off) {
    return;
  }
  const r = b.rect,
    w = r.w - 20,
    h = Math.max(4, Math.min(8, r.h * 0.12)),
    x = r.x + 10,
    y = r.y + r.h - h - 8;
  const f = Math.max(0, Math.min(1, (inp.tempC - 25) / 70));
  box(g, x, y, w, h, h / 2, { fill: T.line, fa: 0.4 });
  const hot = f < 0.5 ? mix(T.alu, T.ld, f * 2) : mix(T.ld, T.bad, (f - 0.5) * 2);
  box(g, x, y, Math.max(h, w * f), h, h / 2, { fill: hot, fa: 0.95 });
  if (inp.throttle) {
    box(g, r.x + 1, r.y + 1, r.w - 2, r.h - 2, 4, {
      stroke: T.bad,
      lw: 2,
      sa: 0.3 + 0.4 * (0.5 + 0.5 * Math.sin(now * 0.012)),
    });
  }
}

/** The PLL: a ring with a dot that runs round at a pace that follows the clock. */
function clock({ g, b, T, now }: Paint, inp: UncoreInput | null): void {
  if (!inp || inp.off) {
    return;
  }
  const r = b.rect,
    rad = Math.min(r.h * 0.22, r.w * 0.18),
    cx = r.x + r.w - rad - 14,
    cy = r.y + r.h - rad - 12;
  g.circle(cx, cy, rad).stroke({ width: 2, color: T.line, alpha: 0.7 });
  const turns = 0.0006 * (inp.clockMax > 0 ? inp.clock / inp.clockMax : 1),
    a = now * turns * Math.PI * 2;
  g.circle(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad, Math.max(2.5, rad * 0.22)).fill({
    color: T.alu,
    alpha: 0.95,
  });
  g.circle(cx, cy, 2).fill({ color: T.alu, alpha: 0.6 });
}

/** The timer: a sweep bar that fills and restarts, the counter running. */
function timer({ g, b, T, now }: Paint, off: boolean): void {
  if (off) {
    return;
  }
  const r = b.rect,
    f = (now % 2400) / 2400;
  box(g, r.x + 8, r.y + r.h - 12, r.w - 16, 4, 2, { fill: T.line, fa: 0.4 });
  box(g, r.x + 8, r.y + r.h - 12, Math.max(4, (r.w - 16) * f), 4, 2, { fill: T.alu, fa: 0.85 });
}

export class UncoreFx extends uncorestate.UncoreState {
  /** Paint every outer block of the plan that is in `blocks`. Returns whether anything is still moving (the caller may skip frames when not). */
  draw(g: Graphics, blocks: readonly dieart.PlanBlock[], { T, now }: { T: Theme; now: number }): void {
    for (const b of blocks) {
      this.paint({ g, b, T, now }, this.input);
    }
  }

  private paint(p: Paint, inp: UncoreInput | null): void {
    switch (p.b.kind) {
      case 'power': {
        power(p, inp);
        break;
      }
      case 'thermal': {
        thermal(p, inp);
        break;
      }
      case 'clock': {
        clock(p, inp);
        break;
      }
      case 'mc': {
        this.mc(p);
        break;
      }
      case 'l2': {
        this.l2(p);
        break;
      }
      case 'pcie': {
        this.pcie(p);
        break;
      }
      case 'usb': {
        this.usb(p);
        break;
      }
      case 'display': {
        this.display(p, inp?.off ?? false);
        break;
      }
      case 'fabric': {
        this.fabric(p);
        break;
      }
      case 'timer': {
        timer(p, inp?.off ?? false);
        break;
      }
      default: {
        break;
      }
    }
  }

  /** The memory controller: a lane (of the six) takes each access, a bright head runs along it out to the DIMM bus, cyan for a read, pink for a write. */
  private mc({ g, b, T, now }: Paint): void {
    const cells = dieart.cellRects(b);
    if (cells.length === 0) {
      return;
    }
    const busy = this.activity('mc', now);
    for (const h of this.live('mc', now)) {
      const c = must(cells[(h.seed >>> 4) % cells.length], 'a memory lane cell'),
        f = fresh(h, 'mc', now),
        run = 1 - f;
      const col = h.write ? T.br : T.alu,
        len = c.w * 0.35,
        x = c.x + (c.w - len) * run;
      box(g, c.x, c.y, c.w, c.h, 2, { fill: col, fa: 0.12 * f });
      box(g, x, c.y, len, c.h, 2, { fill: col, fa: 0.9 * f });
    }
    if (busy > 0.05) {
      box(g, b.rect.x + 2, b.rect.y + b.rect.h - 6, (b.rect.w - 4) * busy, 3, 1.5, { fill: T.ld, fa: 0.8 });
    }
  }

  /** The shared L2: the line an access lands on flashes; a coherence miss (another core's store dropped a line) sweeps a red bar across the cells, a wait on the port tints the frame. */
  private l2({ g, b, T, now }: Paint): void {
    const cells = dieart.cellRects(b);
    if (cells.length > 0) {
      for (const h of this.live('l2', now)) {
        const c = must(cells[(h.seed >>> 5) % cells.length], 'an L2 line cell'),
          f = fresh(h, 'l2', now);
        box(g, c.x, c.y, c.w, c.h, 1.5, { fill: h.write ? T.br : T.ld, fa: 0.85 * f });
      }
    }
    const co = Math.max(0, 1 - (now - this.cohAt) / 900);
    if (co > 0) {
      const r = b.rect,
        y = r.y + 30 + (r.h - 40) * (1 - co);
      box(g, r.x + 4, y, r.w - 8, Math.max(3, r.h * 0.015), 2, { fill: T.bad, fa: 0.85 * co });
      box(g, r.x + 1, r.y + 1, r.w - 2, r.h - 2, 4, { stroke: T.bad, lw: 2, sa: 0.5 * co });
    }
    const wa = Math.max(0, 1 - (now - this.waitAt) / 500);
    if (wa > 0) {
      box(g, b.rect.x + 1, b.rect.y + 1, b.rect.w - 2, b.rect.h - 2, 4, { stroke: T.ld, lw: 2, sa: 0.5 * wa });
    }
  }

  /** PCIe / NVMe / DMI: 12 + 3 + 6 lanes; an access lights two or three lanes of its own group and a head runs along them. */
  private pcie({ g, b, T, now }: Paint): void {
    const cells = dieart.cellRects(b);
    if (cells.length === 0) {
      return;
    }
    const groups: Record<'pcie' | 'nvme' | 'dmi', [number, number]> = {
      pcie: [0, Math.min(12, cells.length)],
      nvme: [Math.min(12, cells.length), Math.min(15, cells.length)],
      dmi: [Math.min(15, cells.length), cells.length],
    };
    for (const unit of ['pcie', 'nvme', 'dmi'] as const) {
      const [lo, hi] = groups[unit],
        span = hi - lo;
      if (span <= 0) {
        continue;
      }
      for (const h of this.live(unit, now)) {
        const f = fresh(h, unit, now),
          n = Math.min(span, 2 + (h.seed % 2));
        for (let k = 0; k < n; k++) {
          const c = must(cells[lo + (((h.seed >>> 3) + k * 5) % span)], 'a lane cell'),
            run = 1 - f,
            hgt = c.h * 0.45;
          const col = h.write ? T.br : T.alu;
          box(g, c.x, c.y, c.w, c.h, 1.5, { fill: col, fa: 0.25 * f });
          box(g, c.x, c.y + (c.h - hgt) * (h.write ? run : 1 - run), c.w, hgt, 1.5, { fill: col, fa: 0.95 * f });
        }
      }
    }
  }

  /** USB: the lane an access picks blinks green. */
  private usb({ g, b, T, now }: Paint): void {
    const cells = dieart.cellRects(b);
    for (const h of this.live('usb', now)) {
      const c = cells[h.seed % Math.max(1, cells.length)];
      if (c) {
        box(g, c.x, c.y, c.w, c.h, 2, { fill: T.st, fa: 0.8 * fresh(h, 'usb', now) });
      }
    }
  }

  /** The display: while the CPU writes the screen the two video pairs light in turn and a scan line sweeps the block; off, nothing. */
  private display({ g, b, T, now }: Paint, off: boolean): void {
    if (off) {
      return;
    }
    const a = this.activity('display', now);
    if (a <= 0.02) {
      return;
    }
    const cells = dieart.cellRects(b),
      r = b.rect;
    for (const [i, c] of cells.entries()) {
      if (Math.floor(now / 140) % Math.max(1, cells.length) === i) {
        box(g, c.x, c.y, c.w, c.h, 2, { fill: T.mul, fa: 0.55 * a });
      }
    }
    const y = r.y + 20 + ((now * 0.12) % Math.max(1, r.h - 26));
    box(g, r.x + 4, y, r.w - 8, 2, 1, { fill: T.ink, fa: 0.6 * a });
  }

  /** The system bus: a glow along it with the traffic to every unit, and marching ticks while it is busy. */
  private fabric({ g, b, T, now }: Paint): void {
    const a = Math.max(
      this.activity('mc', now),
      this.activity('pcie', now),
      this.activity('nvme', now),
      this.activity('dmi', now),
      this.activity('usb', now),
      this.activity('display', now),
    );
    if (a <= 0.03) {
      return;
    }
    const r = b.rect,
      y = r.y + r.h - 8,
      step = 14;
    box(g, r.x + 4, y - 1, r.w - 8, 4, 2, { fill: T.ld, fa: 0.25 * a });
    for (let x = r.x + 6 + ((now * 0.08) % step); x < r.x + r.w - 6; x += step) {
      g.rect(x, y, 5, 2).fill({ color: T.ld, alpha: 0.8 * a });
    }
  }
}
