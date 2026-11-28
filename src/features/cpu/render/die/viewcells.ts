// The out-of-order structures as cells (see dieview.ts): the fetch queue, the scheduler, the reorder buffer and the rename table, from the
// stage of each instruction in the replay.

import type { Graphics } from 'pixi.js';
import type { Block, CpuPlan, Rect } from '../core/cpuplan';
import type { Player } from './diemotion';
import type { NowRow } from './motiontypes';
import { cellRects } from './plangeom';
import { idColor, pcText, writesOf } from './tokentext';
import type { CellTextPool } from './viewtexts';
import { keepBorn, opColor, REG, smooth, WIPE_MS } from './viewvalues';
import { box } from '@/core/render/ink';
import type { Theme } from '@/core/render/theme';

/** An instruction in a cell of a queue. */
interface Entry {
  op: string;
  color: string;
  pc: number;
  id: number;
  ch: string;
}

interface Pass {
  T: Theme;
  wall: number;
}

/** Between dispatch and commit: waiting, executing or done. */
const inFlight = (r: NowRow): boolean => r.ch === 'S' || r.ch === 'X' || r.ch === 'R';

function entriesOf(rows: NowRow[], color: (ch: string) => string): Entry[] {
  return rows.map((r) => ({ op: r.op, color: color(r.ch), pc: r.pc, id: r.id, ch: r.ch }));
}

/** For each register, the newest instruction in flight that will write it. */
function producers(rows: NowRow[]): Map<number, NowRow> {
  const prod = new Map<number, NowRow>();
  for (const r of rows.filter((x) => inFlight(x))) {
    const w = writesOf(r.word);
    const old = w > 0 ? prod.get(w) : undefined;
    if (w > 0 && (!old || r.id > old.id)) {
      prod.set(w, r);
    }
  }
  return prod;
}

/** A cell growing into its place from the middle: `e` is how far along it is (0..1). */
function grow(g: Graphics, r: Rect, { e, color }: { e: number; color: string }): void {
  const gw = r.w * (0.35 + 0.65 * e),
    gh = r.h * (0.35 + 0.65 * e);
  box(g, r.x + (r.w - gw) / 2, r.y + (r.h - gh) / 2, gw, gh, 1.5, { fill: color, fa: 0.85 * (0.3 + 0.7 * e) });
}

/** The reorder buffer's ends: its head, and the first free cell behind its tail. */
function markEnds(g: Graphics, rob: Block, { count, T }: { count: number; T: Theme }): void {
  const cs = cellRects(rob);
  const [h] = cs;
  if (h) {
    box(g, h.x - 1, h.y - 1, h.w + 2, h.h + 2, 2, { stroke: T.ink, lw: 2 });
  }
  const tl = cs[count];
  if (tl) {
    box(g, tl.x - 1, tl.y - 1, tl.w + 2, tl.h + 2, 2, { stroke: T.mute, lw: 1.2, sa: 0.8 });
  }
}

export class QueueCells {
  private sig = '';
  private anim = false;
  /** When each entry got into its cell (wall ms). */
  private born = new Map<string, number>();

  constructor(
    private readonly g: Graphics,
    private readonly texts: CellTextPool,
  ) {}

  /** Draw everything again on the next call. */
  invalidate(): void {
    this.sig = '';
  }

  /** Only an out-of-order core has these structures. */
  draw(plan: CpuPlan, player: Player, T: Theme): void {
    if (plan.arch !== 'ooo') {
      if (this.sig !== '-') {
        this.g.clear();
        this.sig = '-';
      }
      return;
    }
    const rows = player.now();
    const sig = rows.map((r) => `${r.id}${r.ch}`).join(',');
    if (sig === this.sig && !this.anim) {
      return;
    }
    this.sig = sig;
    this.g.clear();
    const wall = performance.now();
    const keys = rows.flatMap((r) => [`${r.id}${r.ch}`, `${r.id}rat`]);
    this.born = keepBorn(keys, this.born, wall);
    this.anim = false;
    this.paint(plan, rows, { T, wall });
  }

  private paint(plan: CpuPlan, rows: NowRow[], pass: Pass): void {
    const { T } = pass;
    // the rename table: for each register, the newest instruction in flight that will write it (its address and colour), the rest idle
    const rat = plan.blocks.find((b) => b.kind === 'rename');
    if (rat) {
      this.rename(rat, producers(rows), pass);
    }
    const queued = rows.filter((r) => r.ch === 'F'),
      waiting = rows.filter((r) => r.ch === 'S');
    const fq = plan.blocks.find((b) => b.id === 'fq'),
      sched = plan.blocks.find((b) => b.kind === 'sched'),
      rob = plan.blocks.find((b) => b.kind === 'rob');
    this.fill(
      fq,
      entriesOf(queued, () => T.alu),
      pass,
    );
    this.fill(
      sched,
      entriesOf(waiting, () => T.ld),
      pass,
    );
    // the reorder buffer holds everything between dispatch and commit, oldest first: waiting, executing, done
    const live = rows.filter((r) => inFlight(r));
    const tint: Partial<Record<string, string>> = { S: T.ld, X: T.alu };
    this.fill(
      rob,
      entriesOf(live, (ch) => tint[ch] ?? T.st),
      pass,
    );
    if (rob && live.length > 0) {
      markEnds(this.g, rob, { count: live.length, T });
    }
  }

  /** How far the entry `key` has come into its cell (0..1); while one is short of 1 the cells keep animating. */
  private progress(key: string, wall: number): number {
    const u = Math.min(1, (wall - (this.born.get(key) ?? wall)) / WIPE_MS);
    if (u < 1) {
      this.anim = true;
    }
    return u;
  }

  private fill(b: Block | undefined, items: Entry[], pass: Pass): void {
    if (!b) {
      return;
    }
    const ct = this.texts.get(b.id);
    for (const [k, r] of cellRects(b).entries()) {
      const it = items[k];
      const u = it ? this.entry(r, it, pass) : 1;
      if (it && u < 0.6) {
        ct.hide(k);
      } else {
        ct.set(k, { top: it?.op ?? '', bottom: it && r.h >= 40 ? pcText(it.pc) : '', rect: r, color: pass.T.on });
      }
    }
  }

  /** A new entry grows into its cell from the middle and flashes white once. Returns how far it has settled. */
  private entry(r: Rect, it: Entry, { T, wall }: Pass): number {
    const u = this.progress(`${it.id}${it.ch}`, wall);
    const e = smooth(u);
    grow(this.g, r, { e, color: it.color });
    if (u < 1) {
      box(this.g, r.x, r.y, r.w, r.h, 1.5, { stroke: T.ink, lw: 2, sa: 1 - e });
    }
    if (r.w >= 28 && r.h >= 22) {
      box(this.g, r.x + r.w - 10, r.y + 4, 6, 6, 3, { fill: idColor(it.id) }); // the instruction's own colour, as on its token
    }
    return u;
  }

  private rename(rat: Block, prod: Map<number, NowRow>, { T, wall }: Pass): void {
    const ct = this.texts.get('rat');
    for (const [k, r] of cellRects(rat).entries()) {
      const it = prod.get(k);
      const name = REG[k] ?? `x${k}`;
      if (!it) {
        box(this.g, r.x, r.y, r.w, r.h, 1.5, { stroke: T.mute, lw: 1, sa: 0.35 });
        ct.set(k, { top: name, bottom: '', rect: r, color: T.mute });
        continue;
      }
      const u = this.progress(`${it.id}rat`, wall);
      grow(this.g, r, { e: smooth(u), color: opColor(T, it.op) });
      box(this.g, r.x + r.w - 8, r.y + 3, 5, 5, 2.5, { fill: idColor(it.id) });
      if (u < 0.6) {
        ct.hide(k);
      } else {
        ct.set(k, { top: name, bottom: r.h >= 24 ? pcText(it.pc) : '', rect: r, color: T.on });
      }
    }
  }
}
