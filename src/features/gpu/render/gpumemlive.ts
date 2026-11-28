// What the view draws over the symbols of the memory parts while an instruction moves data (gpumem.ts): one painter per kind of block.

import { gpuDecode, gpuDisassemble } from '../sim/isa/isa';
import { GPU_CODE } from '@/core/sim/memmap';
import * as geom from './gpumemgeom';
import { gpuCells } from './plan/gpuplans';
import type { GpuCacheView } from '../sim/engine/engine';
import type { GpuStep } from '../sim/isa/ref';
import type { LiveGlyph } from '../../cpu/render/die/blockart';
import type { Rect } from '../../cpu/render/core/cpuplan';
import type { GpuBlock } from './plan/gpuplan';

/** What the memory parts need to know about the card and the instruction on show. */
export interface MemCtx {
  /** The instruction on show on this block's SM, and the newest load or store before it (the row buffer and the caches keep what that one touched). */
  step: GpuStep | null;
  memStep: GpuStep | null;
  /** This block's SM, the lanes of one SM, the banks and the words of a line. */
  sm: number;
  perSm: number;
  banks: number;
  lineWords: number;
  /** The cache this block is, if it is one. */
  cache?: GpuCacheView | undefined;
  /** Which of its cycles the instruction is in (the banks serve one round a cycle). */
  round: number;
}

type Block = Pick<GpuBlock, 'kind' | 'rect' | 'grid' | 'bytes'>;

/** One block to paint: it, its symbol's area and what is on show. */
interface Scene {
  b: Block;
  a: Rect;
  ctx: MemCtx;
}

type Painter = (out: LiveGlyph, scene: Scene) => void;

const accessColor = (s: GpuStep): geom.Colored => (s.kind === 'st' ? 'st' : 'ld');

/** A word as a row-buffer slot reads it: code as its mnemonic, data as the number. */
function wordText(addr: number, w: number): string {
  if (addr < GPU_CODE.words * 4 && w !== 0) {
    return gpuDisassemble(w).split(' ')[0] ?? '';
  }
  return w === 0 ? '0' : geom.compact(w);
}

/** Distinct lines a load / store touched, in lane order, with the first address and word that fell in each. */
function linesOf(s: GpuStep, lineWords: number): { line: number; addr: number; data: number }[] {
  const out = new Map<number, { line: number; addr: number; data: number }>();
  for (const [k, addr] of (s.mem?.addrs ?? []).entries()) {
    const line = Math.floor(addr / (lineWords * 4));
    if (!out.has(line)) {
      out.set(line, { line, addr, data: s.mem?.data[k] ?? 0 });
    }
  }
  return [...out.values()];
}

/** The cells of the map the access reached, and the row buffer: the words of the row it opened, the ones the instruction touched lit. */
const paintDram: Painter = (out, { b, a, ctx }) => {
  const ms = ctx.memStep,
    m = ms?.mem;
  if (!ms || !m || b.bytes === undefined || b.bytes === 0) {
    return;
  }
  const g = geom.dramGeom(a),
    fresh = ms === ctx.step,
    color = accessColor(ms),
    per = b.bytes / g.total,
    hit = new Set(m.addrs);
  for (const addr of hit) {
    const k = Math.min(g.total - 1, Math.floor(addr / per));
    out.lit.push({ rect: geom.dramMapCell(a, g, k), color, a: fresh ? 0.95 : 0.45 });
  }
  const touched = fresh ? 0.8 : 0.4;
  for (const [k, r] of g.slots.entries()) {
    const addr = m.at + 4 * k,
      w = m.around[k];
    if (w !== undefined) {
      out.lit.push({ rect: r, color, a: hit.has(addr) ? touched : 0.14 });
      out.texts.push({ rect: r, top: geom.h4(addr), bottom: wordText(addr, w) });
    }
  }
};

/** The word lines of one bank: the first `served` of its lines have been read out. */
function paintBank(out: LiveGlyph, r: Rect, access: { ms: GpuStep; ctx: MemCtx; list: ReturnType<typeof linesOf> }) {
  const { ms, ctx, list } = access;
  const fresh = ms === ctx.step,
    shape = geom.bankGeom(r),
    served = fresh ? Math.min(list.length, ctx.round + 1) : list.length;
  const read = fresh ? 0.75 : 0.4;
  for (const [k, e] of list.entries()) {
    const slot = shape.slot(Math.floor(e.line / ctx.banks) % shape.n),
      done = k < served;
    out.lit.push({ rect: slot, color: accessColor(ms), a: done ? read : 0.25 });
    if (done && !shape.horizontal && slot.h >= 4) {
      const top = `${geom.h4(e.addr)} ${geom.compact(e.data)}`;
      out.texts.push({ rect: slot, top, bottom: '', small: true, ink: true });
    }
  }
}

/** The word lines of the last access stay up after it, dimmer, like the row buffer's words. */
const paintBanks: Painter = (out, { b, ctx }) => {
  const ms = [ctx.step, ctx.memStep].find((s) => s?.mem !== undefined);
  if (!ms) {
    return;
  }
  const cells = gpuCells(b),
    per = Array.from({ length: ctx.banks }, (): ReturnType<typeof linesOf> => []);
  for (const e of linesOf(ms, ctx.lineWords)) {
    per[e.line % ctx.banks]?.push(e);
  }
  for (const [bi, list] of per.entries()) {
    const r = cells[bi];
    if (r && list.length > 0) {
      paintBank(out, r, { ms, ctx, list });
    }
  }
};

/** A small line the access hit: its words in a grid of two columns. */
function paintWordGrid(out: LiveGlyph, data: Rect, words: string[]): void {
  const cw = data.w / 2,
    ch = data.h / Math.ceil(words.length / 2);
  for (const [n, w] of words.entries()) {
    out.texts.push({
      rect: { x: data.x + (n % 2) * cw, y: data.y + Math.floor(n / 2) * ch, w: cw, h: ch },
      top: w,
      bottom: '',
      small: true,
      ink: true,
      grp: 'words',
    });
  }
}

/** One cached line: the cell it sits in, its words, and whether the last access hit it (`fresh`: it is the instruction on show). */
interface LineShow {
  r: Rect;
  line: number;
  words: readonly number[];
  lineWords: number;
  hit: boolean;
  fresh: boolean;
}

/** A line's tag and words. A roomy line prints its words in two rows, a small one only the line an access hit. */
function paintLine(out: LiveGlyph, { r, line, words, lineWords, hit, fresh }: LineShow): void {
  const tag = { x: r.x, y: r.y, w: r.w * 0.3, h: r.h },
    data = { x: r.x + r.w * 0.3 + 1, y: r.y, w: r.w * 0.7 - 1, h: r.h };
  const lit = fresh ? 0.6 : 0.35;
  out.lit.push({ rect: r, color: 'ld', a: hit ? lit : 0.16 });
  if (r.h >= 5) {
    out.texts.push({ rect: tag, top: geom.h4(line * lineWords * 4), bottom: '', small: true, ink: true, grp: 'tag' });
  }
  const ws = Array.from(words, (w) => geom.compact(w)),
    half = Math.ceil(ws.length / 2);
  if (data.h >= 26 && data.w >= 36) {
    out.texts.push({ rect: data, top: ws.slice(0, half).join(' '), bottom: ws.slice(half).join(' ') });
  } else if (hit && data.h >= 16 && data.w >= 14) {
    paintWordGrid(out, data, ws);
  } else if (r.h >= 5 && hit) {
    out.texts.push({ rect: data, top: ws.join(' '), bottom: '', small: true, ink: true, grp: 'words' });
  }
}

/** The lines a cache holds, the ones the newest access touched lit. */
const paintCache: Painter = (out, { b, ctx }) => {
  const { cache } = ctx;
  if (!cache) {
    return;
  }
  const cells = gpuCells(b),
    slots = cache.lines.length,
    ms = ctx.memStep?.mem ? ctx.memStep : null;
  const touched = new Set((ms ? linesOf(ms, cache.lineWords) : []).map((e) => e.line & (slots - 1)));
  const fresh = ms !== null && ms === ctx.step;
  for (const [k, l] of cache.lines.entries()) {
    const r = cells[k];
    if (r && l) {
      const { line, words } = l;
      paintLine(out, { r, line, words, lineWords: cache.lineWords, hit: touched.has(k), fresh });
    }
  }
};

/** What the rows of the register file are laid out by: the cells, the grid, the first lane of the step on this SM and its mask. */
interface RegGrid {
  cells: Rect[];
  cols: number;
  rows: number;
  lane0: number;
  mask: number;
}

/** The lanes of one register's row: lit, and with their values. */
function paintRow(
  out: LiveGlyph,
  grid: RegGrid,
  access: { row: number; vals?: number[] | undefined; color: geom.Colored },
) {
  const { row, vals, color } = access;
  if (!vals || row < 0 || row >= grid.rows) {
    return;
  }
  for (const [n, v] of vals.entries()) {
    const col = grid.lane0 + n;
    const on = col >= 0 && col < grid.cols && ((grid.mask >>> n) & 1) !== 0;
    const r = on ? grid.cells[row * grid.cols + col] : undefined;
    if (r) {
      out.lit.push({ rect: r, color, a: 0.3 });
      out.texts.push({ rect: r, top: geom.compact(v), bottom: '', small: true, ink: true });
    }
  }
}

/** The sources the read ports bring (A, B) and the result that comes back in, each as the lanes of its register's row. */
const paintRegs: Painter = (out, { b, ctx }) => {
  const { step } = ctx;
  if (!step?.vals || step.word === undefined || step.word === 0) {
    return;
  }
  const i = gpuDecode(step.word),
    cols = b.grid?.cols ?? 1,
    rows = b.grid?.rows ?? 0;
  if (!i || rows === 0) {
    return;
  }
  const lane0 = (step.lane0 ?? 0) - ctx.sm * ctx.perSm;
  const grid: RegGrid = { cells: gpuCells(b), cols, rows, lane0, mask: step.mask };
  paintRow(out, grid, { row: i.rs2, vals: step.vals.b, color: 'mul' });
  paintRow(out, grid, { row: i.rs1, vals: step.vals.a, color: 'alu' });
  paintRow(out, grid, { row: i.rd, vals: step.vals.d, color: 'st' });
};

const PAINTERS: Partial<Record<GpuBlock['kind'], Painter>> = {
  dram: paintDram,
  banks: paintBanks,
  l1: paintCache,
  l2: paintCache,
  regfile: paintRegs,
};

/** Texts of a group are sized alike, to the longest. */
function fitTexts(texts: LiveGlyph['texts']): void {
  const len = new Map<string, number>();
  const small = texts.filter((t) => t.small === true);
  for (const t of small) {
    len.set(t.grp ?? '', Math.max(len.get(t.grp ?? '') ?? 0, t.top.length));
  }
  for (const t of small) {
    t.fit = len.get(t.grp ?? '');
  }
}

/** The live layer of one memory block: `b` its block with the rectangle in the coordinates `a` is in (the symbol's area). */
export function gpuMemLive(b: Block, a: Rect, ctx: MemCtx): LiveGlyph {
  const out: LiveGlyph = { texts: [], lit: [] };
  PAINTERS[b.kind]?.(out, { b, a, ctx });
  fitTexts(out.texts);
  return out;
}
