// What the symbols on the blocks show (see dieview.ts): the instructions in each block light the parts of its symbol.

import type { Graphics } from 'pixi.js';
import type { Block, CpuPlan } from '../core/cpuplan';
import { controlsOf, glyphArea, glyphLive, hasSymbol } from './blockart';
import type { Player } from './diemotion';
import type { NowRow } from './motiontypes';
import { readsOf, writesOf } from './tokentext';
import type { CellTextPool } from './viewtexts';
import { keepBorn, smooth, WIPE_MS } from './viewvalues';
import { box } from '@/core/render/ink';
import type { Theme } from '@/core/render/theme';

/** An instruction a symbol shows, with a flag bit per forwarded operand. */
type Item = NowRow & { flags?: number };

interface Pass {
  T: Theme;
  wall: number;
  rows: NowRow[];
  /** The instructions in each block, by block id. */
  inside: Map<string, NowRow[]>;
  /** The oldest instruction being fetched: the program counter shows it. */
  fetched: NowRow | undefined;
  used: Set<string>;
}

/** The instructions executing that take an operand from one ahead of them, with a flag bit per forwarded operand. */
function forwardedItems(rows: NowRow[]): Item[] {
  const writers = rows.filter((r) => r.ch === 'M' || r.ch === 'W');
  const ahead = new Set(writers.map((r) => writesOf(r.word)).filter((w) => w > 0));
  const from = (reg: number | undefined): boolean => reg !== undefined && ahead.has(reg);
  const out: Item[] = [];
  for (const r of rows.filter((x) => x.ch === 'X')) {
    const [a, b] = readsOf(r.word);
    const flags = (from(a) ? 1 : 0) | (from(b) ? 2 : 0);
    if (flags > 0) {
      out.push({ ...r, flags });
    }
  }
  return out;
}

/**
 * What the symbol of block `b` shows: the instructions in it. The hazard unit's lamp lights while an instruction waits in decode, the
 * forwarding unit's multiplexer when an operand of the instruction executing is the result of one ahead of it, the immediate when the
 * instruction being decoded has one, the dispatch lanes when instructions go to the scheduler.
 */
function glyphItems(b: Block, rows: NowRow[], inside: NowRow[] | undefined): Item[] {
  if (b.kind === 'hazard') {
    return rows.filter((r) => r.ch === 'D' && r.stalled);
  }
  if (b.kind === 'forward') {
    return forwardedItems(rows);
  }
  if (b.kind === 'imm') {
    return rows.filter((r) => r.ch === 'D' && controlsOf(r.op).includes(4));
  }
  if (b.id === 'disp') {
    return rows.filter((r) => r.ch === 'S' && r.fresh);
  }
  return inside ?? [];
}

function byHost(rows: NowRow[], player: Player): Map<string, NowRow[]> {
  const by = new Map<string, NowRow[]>();
  for (const r of rows) {
    const host = player.hostOf(r.ch, r.lane, r);
    if (!host) {
      continue;
    }
    const list = by.get(host.id);
    if (list) {
      list.push(r);
    } else {
      by.set(host.id, [r]);
    }
  }
  return by;
}

export class Glyphs {
  private sig = '#';
  private anim = false;
  /** When each instruction got into its block (wall ms). */
  private born = new Map<string, number>();

  constructor(
    private readonly g: Graphics,
    private readonly texts: CellTextPool,
  ) {}

  /** Draw everything again on the next call. */
  invalidate(): void {
    this.sig = '#';
  }

  draw(plan: CpuPlan, player: Player, T: Theme): void {
    const rows = player.now();
    const sig = rows.map((r) => `${r.id}${r.ch}${r.lane}`).join(',');
    if (sig === this.sig && !this.anim) {
      return;
    }
    this.sig = sig;
    this.g.clear();
    const wall = performance.now();
    // when each instruction got into its block: its words wipe in, the control lines light one after another
    const keys = rows.map((r) => `${r.id}${r.ch}`);
    this.born = keepBorn(keys, this.born, wall);
    this.anim = false;
    const [fetched] = rows.filter((r) => r.ch === 'F').toSorted((a, b) => a.id - b.id);
    const pass: Pass = { T, wall, rows, inside: byHost(rows, player), fetched, used: new Set() };
    for (const b of plan.blocks) {
      this.symbol(b, pass);
    }
    this.texts.hideUnused('g:', pass.used);
  }

  private symbol(b: Block, pass: Pass): void {
    if (!hasSymbol(b)) {
      return;
    }
    const a = glyphArea(b);
    if (!a) {
      return;
    }
    const here = glyphItems(b, pass.rows, pass.inside.get(b.id));
    const prog = here.map((r) => Math.min(1, (pass.wall - (this.born.get(`${r.id}${r.ch}`) ?? pass.wall)) / WIPE_MS));
    if (prog.some((x) => x < 1)) {
      this.anim = true;
    }
    const live = glyphLive(b, a, {
      items: here,
      pc: b.kind === 'pc' ? pass.fetched?.pc : undefined,
      prog: prog.map((x) => smooth(x)),
    });
    for (const l of live.lit) {
      box(this.g, l.rect.x, l.rect.y, l.rect.w, l.rect.h, 1.5, { fill: pass.T[l.color], fa: l.a });
    }
    if (live.texts.length === 0) {
      return;
    }
    const ct = this.texts.get(`g:${b.id}`, pass.used);
    for (const [k, t] of live.texts.entries()) {
      ct.set(k, { top: t.top, bottom: t.bottom, rect: t.rect, color: pass.T.on });
    }
    ct.hideFrom(live.texts.length);
  }
}
