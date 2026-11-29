/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
import type * as pixi from 'pixi.js';
import type { Theme } from '@/core/render/theme';
import type { Rect } from '../../../board/render/layout/layout';
import { aluUnitOf, gpuGlyphArea, laneUnits } from '../glyph';
import { dramFill } from '../gpumem';
import * as gpuplayer from '../plan/gpuplayer';
import type { GpuSnap } from '@/worker/game/types';
import type { GpuStep } from '../../sim/isa/ref';
import { PHASE_TEXT, kindColor } from './base';
import type { CardView } from './state';

// The state of a card drawn over its die: lanes, mask, registers, banks, warps, card memory, link and texts. Redrawn only when something changes.

/** What every part of one redraw reads. */
interface Redraw {
  T: Theme;
  g: pixi.Graphics;
  p: CardView['plan'];
  t: gpuplayer.GpuTick;
  s: GpuSnap | undefined;
  /** The instruction on show's colour, and how far its pulse has faded. */
  col: string;
  pulse: number;
  /** The card is working (or the replay is playing). */
  on: boolean;
  smStep: (sm: number) => GpuStep | null;
  laneOn: (lane: number) => boolean;
}

function redrawOf(T: Theme, c: CardView): Redraw {
  const { dyn: g, plan: p, tick: t, snap: s } = c,
    { step } = t;
  const smStep = (sm: number) => t.sms.find((x) => x.sm === sm)?.step ?? step;
  return {
    T,
    g,
    p,
    t,
    s,
    col: step ? kindColor(T, step.kind) : T.alu,
    pulse: 1 - t.progress * 0.6,
    on: (s !== undefined && s.phase !== 'idle') || t.playing,
    smStep,
    laneOn: (k) => {
      const st = smStep(Math.floor(k / p.perSm));
      return st ? ((st.mask >>> (k % p.perSm)) & 1) === 1 : true;
    },
  };
}

/** A lane the mask turned on. A roomy cell keeps its ALU readable: a faint wash, and the unit the instruction goes through lit. */
function drawActiveLane({ g, p, col, pulse, on, smStep }: Redraw, r: Rect, k: number): void {
  const units = laneUnits(r);
  const wash = on ? 0.08 + 0.12 * pulse : 0.06,
    solid = on ? 0.28 + 0.55 * pulse : 0.2;
  g.rect(r.x, r.y, r.w, r.h)
    .fill({ color: col, alpha: units ? wash : solid })
    .stroke({ width: 2, color: col, alpha: on ? 0.8 : 0.35 });
  const st = smStep(Math.floor(k / p.perSm)),
    u = units && st ? aluUnitOf(st.name) : -1;
  const ur = u >= 0 ? units?.units[u] : undefined;
  if (units && ur) {
    g.rect(ur.x, ur.y, ur.w, ur.h).fill({ color: col, alpha: on ? 0.55 + 0.35 * pulse : 0.35 });
    g.rect(units.res.x, units.res.y, units.res.w, units.res.h).fill({
      color: col,
      alpha: on ? 0.4 * pulse + 0.15 : 0.15,
    });
  }
}

/** Lanes: lit under the mask, dark when the mask turned them off. */
function drawLanes(d: Redraw): void {
  const { T, g, s } = d;
  for (const [k, r] of d.p.laneCells.entries()) {
    const act = d.laneOn(k);
    if (!s) {
      g.rect(r.x, r.y, r.w, r.h).fill({ color: T.line, alpha: 0.18 });
    } else if (act) {
      drawActiveLane(d, r, k);
    } else {
      g.rect(r.x, r.y, r.w, r.h)
        .fill({ color: '#000000', alpha: 0.55 })
        .stroke({ width: 1.5, color: T.line, alpha: 0.5 });
    }
  }
}

/** The execution mask, one bit per lane, and the mask stack: slots filled to the card's current depth. */
function drawMask({ T, g, p, s, laneOn }: Redraw): void {
  for (const [k, r] of p.maskBits.entries()) {
    const lit = laneOn(k) && s !== undefined;
    g.rect(r.x, r.y, r.w, r.h).fill({ color: lit ? T.alu : '#000000', alpha: lit ? 0.75 : 0.45 });
  }
  const depth = s?.stack.length ?? 0;
  for (const r of p.maskSlots.slice(0, depth)) {
    g.rect(r.x, r.y, r.w, r.h).fill({ color: T.mul, alpha: 0.85 });
  }
}

/** The registers: a cell is bright when the lane holds something, the destination of the instruction on show glows in its colour. */
function drawRegs({ T, g, p, t, s, col, pulse }: Redraw): void {
  const { step } = t;
  for (const set of p.regSets) {
    for (const [ri, row] of set.rows.entries()) {
      const cw = row.w / set.cols,
        vals = s?.regs[ri];
      for (let l = 0; l < set.cols; l++) {
        g.rect(row.x + l * cw + 0.5, row.y, Math.max(1, cw - 1), row.h).fill({
          color: T.alu,
          alpha: vals && vals[set.lane0 + l] !== 0 ? 0.5 : 0.1,
        });
      }
      if (step && step.dest === ri) {
        g.rect(row.x, row.y, row.w, row.h)
          .fill({ color: col, alpha: 0.55 * pulse })
          .stroke({ width: 1.5, color: col, alpha: 0.9 });
      }
    }
  }
}

interface MemAccess {
  /** The first SM runs a load or a store. */
  mem: boolean;
  /** ... and its addresses conflict on a bank. */
  bad: boolean;
}

/** The banks: the addresses queued on each, served one round at a time. */
function drawBanks({ T, g, p, t, col, smStep }: Redraw): MemAccess {
  const t0: gpuplayer.GpuTick = { ...t, step: smStep(0), round: t.sms.find((x) => x.sm === 0)?.round ?? t.round };
  for (const [b, r] of p.bankBars.entries()) {
    const { queued, served } = gpuplayer.bankState(t0, b),
      along = r.w >= r.h,
      len = (along ? r.w : r.h) - 4,
      segL = len / 8;
    for (let k = 0; k < Math.min(queued, 8); k++) {
      const f = { color: k < served ? col : T.line, alpha: k < served ? 0.9 : 0.5 };
      if (along) {
        g.rect(r.x + 2 + k * segL + 1, r.y + 1, segL - 2, r.h - 2).fill(f);
      } else {
        g.rect(r.x + 1, r.y + r.h - 2 - (k + 1) * segL + 1, r.w - 2, segL - 2).fill(f);
      }
    }
    if (queued > 1) {
      g.rect(r.x - 2, r.y - 2, r.w + 4, r.h + 4).stroke({ width: 3, color: T.bad, alpha: 0.9 });
    }
  }
  return { mem: t0.step?.kind === 'ld' || t0.step?.kind === 'st', bad: gpuplayer.conflicted(t0) };
}

/** The warps: a chip each, lit by the instruction it holds (its mask as a bar) and outlined while it is the one issuing. */
function drawWarps({ T, g, p, t, col }: Redraw): void {
  for (const w of p.warpCells) {
    const wt = t.warps.find((x) => x.sm === w.sm && x.warp === w.warp),
      r = w.rect;
    if (!wt) {
      g.rect(r.x, r.y, r.w, r.h).fill({ color: '#000000', alpha: 0.3 });
      continue;
    }
    let n = 0;
    for (let k = 0; k < p.perSm; k++) {
      if ((wt.mask >>> k) & 1) {
        n++;
      }
    }
    g.rect(r.x + 2, r.y + r.h - 6, (r.w - 4) * (n / p.perSm), 4).fill({ color: T.alu, alpha: 0.85 });
    if (wt.busy) {
      g.rect(r.x, r.y, r.w, r.h).stroke({ width: 2, color: wt.index === t.index ? col : T.mul, alpha: 0.9 });
    }
  }
}

/** The card memory (a flash while it answers, the map of cells, each as full as the words in it) and the PCIe link, lit while a launch crosses it. */
function drawMemoryAndLink({ T, g, p, s, col, pulse }: Redraw, c: CardView, { mem, bad }: MemAccess): void {
  if (mem) {
    g.rect(p.mem.x, p.mem.y, p.mem.w, p.mem.h).fill({ color: bad ? T.bad : col, alpha: 0.12 * pulse });
  }
  const dram = c.memParts.find((b) => b.kind === 'dram'),
    da = dram && gpuGlyphArea({ kind: 'dram', rect: dram.rect });
  if (dram && da && s?.fill) {
    for (const f of dramFill(da, dram.bytes ?? 0, s.fill)) {
      g.rect(f.rect.x, f.rect.y, f.rect.w, f.rect.h).fill({ color: T[f.color], alpha: f.a });
    }
  }
  if (s?.phase === 'in' || s?.phase === 'out') {
    g.rect(p.link.x, p.link.y, p.link.w, p.link.h).fill({ color: T.mul, alpha: 0.18 });
  }
}

/** The line over the card memory: the access of the first SM. */
function memLine(ms: GpuStep, bad: boolean): string {
  const accesses = ms.banks ? ms.banks.reduce((n, v) => n + v, 0) : 0;
  return `${ms.name} · ${accesses} access${accesses === 1 ? '' : 'es'}${bad ? ` · ${ms.cost} cycles` : ''}`;
}

function writeTexts({ s, smStep }: Redraw, c: CardView, { mem, bad }: MemAccess): void {
  c.linkText.text = s ? `PCIe ${PHASE_TEXT[s.phase]}` : 'PCIe';
  const ms = smStep(0);
  c.memText.text = s && mem && ms ? memLine(ms, bad) : '';
  c.ctrText.text = s
    ? `${s.launches} launches · ${s.stats.instructions} instr · ${s.stats.idleLaneSlots} idle · ${s.stats.conflictCycles} conflicts`
    : '';
  void gpuplayer.stepText;
}

export function drawCard(T: Theme, c: CardView): void {
  c.dyn.clear();
  const d = redrawOf(T, c);
  drawLanes(d);
  drawMask(d);
  drawRegs(d);
  const access = drawBanks(d);
  drawWarps(d);
  drawMemoryAndLink(d, c, access);
  writeTexts(d, c, access);
}
