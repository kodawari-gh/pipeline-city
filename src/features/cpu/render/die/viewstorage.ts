// What the die stores (see dieview.ts): the register file, the cache lines, the TLB and the predictor counters hold what they hold at the
// cycle being shown, and reads and writes flash. The units of the system flash when the OS uses them.

import type { Graphics } from 'pixi.js';
import type { Block, BlockKind, CpuPlan, Rect } from '../core/cpuplan';
import type { CacheView, StoreReplay } from './diemotion';
import { cellRects } from './plangeom';
import type { Marks } from './viewmarks';
import type { CellTextPool } from './viewtexts';
import { hex, lineMnemonic, lineValue, REG, showValue } from './viewvalues';
import { box } from '@/core/render/ink';
import type { Theme } from '@/core/render/theme';

/** What the data layer is painted with. */
export interface DataPaint {
  g: Graphics;
  T: Theme;
  /** Game ms. */
  now: number;
  marks: Marks;
  texts: CellTextPool;
}

interface Pass extends DataPaint {
  used: Set<string>;
}

/** The cells of one cache and how to write its lines. */
interface CacheLayer {
  block: Block | undefined;
  view: CacheView | undefined;
  id: string;
  content: (words: number[] | undefined) => string;
  color: string;
}

interface Flash {
  key: string;
  ms: number;
  color: string;
  lw?: number;
}

/** How bright a flash that started at `t` still is, `ms` long: 0 for one that never happened. */
function fade({ now }: Pass, t: number, ms: number): number {
  return t < 0 ? 0 : Math.max(0, 1 - (now - t) / ms);
}

/** A register just written is filled, one just read is ringed. */
function markAccess(pass: Pass, r: Rect, k: number): void {
  const { g, T, marks } = pass;
  const w = fade(pass, marks.regWrite[k] ?? -1, 900),
    rd = fade(pass, marks.regRead[k] ?? -1, 600);
  if (w > 0) {
    box(g, r.x, r.y, r.w, r.h, 1.5, { fill: T.st, fa: 0.75 * w });
  }
  if (rd > 0) {
    box(g, r.x, r.y, r.w, r.h, 1.5, { stroke: T.alu, lw: 3, sa: rd });
  }
}

/** The register file: a name and a value in each cell. */
function drawRegisters(pass: Pass, rf: Block, regs: StoreReplay['regs']): void {
  const { g, T } = pass;
  const ct = pass.texts.get('data:rf', pass.used);
  for (const [k, r] of cellRects(rf).entries()) {
    markAccess(pass, r, k);
    const v = regs[k] ?? 0;
    if (v !== 0 || k === 0) {
      const bar = ((Math.abs(v) % 4096) / 4096) * (r.w - 2);
      box(g, r.x + 1, r.y + r.h - 4, Math.max(1, Math.min(r.w - 2, bar)), 3, 1, { fill: T.st, fa: 0.5 });
    }
    ct.set(k, { top: REG[k] ?? `x${k}`, bottom: showValue(v), rect: r, color: T.ink });
  }
}

/** A cache: the line in each slot (its address and what is in it). */
function drawCache(pass: Pass, { block, view, id, content, color }: CacheLayer): void {
  if (!block || !view) {
    return;
  }
  const { g, T, marks } = pass;
  const ct = pass.texts.get(`data:${id}`, pass.used);
  for (const [k, r] of cellRects(block).entries()) {
    const tag = view.tags[k] ?? -1;
    if (tag < 0) {
      ct.hide(k);
      continue;
    }
    box(g, r.x, r.y, r.w, r.h, 1.5, { fill: color, fa: 0.3 });
    const f = fade(pass, marks.slot.get(`${id}${k}`) ?? -1, 900);
    if (f > 0) {
      box(g, r.x, r.y, r.w, r.h, 1.5, { fill: color, fa: 0.7 * f, stroke: T.ink, lw: 2, sa: f });
    }
    const line = content(view.words.get(tag));
    ct.set(k, { top: `@${hex(tag * view.lineBytes, 4)}`, bottom: line, rect: r, color: T.ink });
  }
}

/** The TLB: the virtual page each entry stands for and the frame it maps to. */
function drawTlb(pass: Pass, block: Block, tlb: NonNullable<StoreReplay['tlb']>): void {
  const { g, T, marks } = pass;
  const ct = pass.texts.get('data:tlb', pass.used);
  for (const [k, r] of cellRects(block).entries()) {
    const vpn = tlb.vpn[k] ?? -1;
    if (vpn < 0) {
      ct.hide(k);
      continue;
    }
    box(g, r.x, r.y, r.w, r.h, 1.5, { fill: T.st, fa: 0.3 });
    const f = fade(pass, marks.slot.get(`t${k}`) ?? -1, 900);
    if (f > 0) {
      const fill = marks.tlbKind.get(k) === 1 ? T.st : T.alu; // a fill (after a walk) or a hit
      box(g, r.x, r.y, r.w, r.h, 1.5, { fill, fa: 0.7 * f, stroke: T.ink, lw: 2, sa: f });
    }
    const frame = `p${hex((tlb.frame[k] ?? 0) * 256, 4)}`;
    ct.set(k, { top: `v${hex(vpn * 256, 4)}`, bottom: frame, rect: r, color: T.ink });
  }
}

function flash(pass: Pass, b: Block | undefined, { key, ms, color, lw = 3 }: Flash): void {
  const f = fade(pass, pass.marks.sys.get(key) ?? -1, ms);
  if (b && f > 0) {
    const { x, y, w, h } = b.rect;
    box(pass.g, x, y, w, h, 3, { stroke: color, lw, sa: f, fill: color, fa: 0.18 * f });
  }
}

/**
 * The OS at work: the interrupt controller lights when an interrupt is taken and when iret returns; the TLB block when the address space
 * changes or a page faults. A register of a unit touched by a load or store flashes the unit (the MMU's registers flash the TLB block).
 */
function drawSystem(pass: Pass, motion: CpuPlan, tlb: Block | undefined): void {
  const { T } = pass;
  const ic = motion.blocks.find((b) => b.id === 'intc' || b.kind === 'intc'),
    timer = motion.blocks.find((b) => b.kind === 'timer'),
    mpu = motion.blocks.find((b) => b.kind === 'mpu');
  const flashes: [Block | undefined, Flash][] = [
    [ic, { key: 'irq', ms: 1100, color: T.br, lw: 4 }],
    [ic, { key: 'iret', ms: 800, color: T.alu }],
    [tlb, { key: 'space', ms: 1100, color: T.ld, lw: 4 }],
    [tlb, { key: 'fault', ms: 1100, color: T.br, lw: 4 }],
    [ic, { key: 'mm:intc', ms: 700, color: T.ld }],
    [timer, { key: 'mm:timer', ms: 700, color: T.ld }],
    [mpu, { key: 'mm:mpu', ms: 700, color: T.mul }],
    [tlb, { key: 'mm:mmu', ms: 700, color: T.ld }],
  ];
  for (const [b, f] of flashes) {
    flash(pass, b, f);
  }
}

/** The branch predictor: a counter per entry, brighter the more sure it is of "taken". */
function drawPredictor(pass: Pass, block: Block, pred: StoreReplay['pred']): void {
  const { g, T, marks } = pass;
  const max = pred.bits === 2 ? 3 : 1;
  for (const [k, r] of cellRects(block).entries()) {
    const v = pred.table[k] ?? 0;
    if (v > 0) {
      box(g, r.x, r.y, r.w, r.h, 1.5, { fill: T.br, fa: 0.15 + 0.7 * (v / max) });
    }
    const f = fade(pass, marks.slot.get(`p${k}`) ?? -1, 700);
    if (f > 0) {
      box(g, r.x, r.y, r.w, r.h, 1.5, { stroke: T.ink, lw: 2, sa: f });
    }
  }
}

/** Paint the data layer: nothing without a stored state. `drawn` is the plan on screen, `motion` the one the replay moves on. */
export function drawStored(plans: { drawn: CpuPlan; motion: CpuPlan }, st: StoreReplay | null, paint: DataPaint): void {
  paint.g.clear();
  if (!st) {
    return;
  }
  const { T } = paint;
  const pass: Pass = { ...paint, used: new Set() };
  const first = (kind: BlockKind): Block | undefined => plans.drawn.blocks.find((b) => b.kind === kind);
  const rf = first('regfile');
  if (rf) {
    drawRegisters(pass, rf, st.regs);
  }
  drawCache(pass, { block: first('dcache'), view: st.d, id: 'd', content: lineValue, color: T.ld });
  drawCache(pass, { block: first('icache'), view: st.i, id: 'i', content: lineMnemonic, color: T.ld });
  drawCache(pass, { block: first('l2'), view: st.l2, id: 'l2', content: lineValue, color: T.ld });
  const tlb = first('tlb');
  if (tlb && st.tlb) {
    drawTlb(pass, tlb, st.tlb);
  }
  drawSystem(pass, plans.motion, tlb);
  const bp = first('predictor');
  if (bp) {
    drawPredictor(pass, bp, st.pred);
  }
  paint.texts.hideUnused('data:', pass.used);
}
