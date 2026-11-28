// What the die stores (registers, cache lines, predictor counters), rewound to the start of a replay window and written again cycle by
// cycle (see diemotion.ts).

import { Ev, Which } from '../../sim/engines/events';
import { REG_NAMES } from '../../sim/isa';
import type { CacheSnap, StoredSnap } from '../../sim/pipesnap';
import { nth } from '@/features/board/render/wiring/lane';

/** A cache as the replay shows it: the line in each slot at the cycle being shown, and the words of the lines whose words are known. */
export interface CacheView {
  lines: number;
  ways: number;
  lineBytes: number;
  tags: number[];
  /** Words of a line (by line number), as RAM held them at the snapshot. Unknown for a line that came and went inside the window. */
  words: Map<number, number[]>;
  /** The replay clock (window * 1000 + cycle shown) of the last hit or fill of each slot, -1 never. */
  hitAt: number[];
  fillAt: number[];
}

/** One write the machine did (see `Ev`). */
export interface StoreEvent {
  cycle: number;
  kind: number;
  a: number;
  b: number;
  c: number;
  d: number;
}

/** The clocks of `n` places that nothing happened to yet. */
const never = (n: number): number[] => Array.from({ length: n }, () => -1);

function cacheView(c: CacheSnap): CacheView {
  const words = new Map<number, number[]>();
  const per = c.lineBytes / 4;
  for (const [slot, t] of c.tags.entries()) {
    if (t >= 0) {
      words.set(t, c.words.slice(slot * per, slot * per + per));
    }
  }
  return {
    lines: c.lines,
    ways: c.ways,
    lineBytes: c.lineBytes,
    tags: [...c.tags],
    words,
    hitAt: never(c.lines),
    fillAt: never(c.lines),
  };
}

/** The writes of a stored state: six numbers each. */
function eventsOf(flat: number[]): StoreEvent[] {
  const out: StoreEvent[] = [];
  for (let k = 0; k < flat.length; k += 6) {
    out.push({
      cycle: nth(flat, k),
      kind: nth(flat, k + 1),
      a: nth(flat, k + 2),
      b: nth(flat, k + 3),
      c: nth(flat, k + 4),
      d: nth(flat, k + 5),
    });
  }
  return out;
}

function byCycleOf(events: StoreEvent[]): Map<number, StoreEvent[]> {
  const out = new Map<number, StoreEvent[]>();
  for (const e of events) {
    const l = out.get(e.cycle);
    if (l) {
      l.push(e);
    } else {
      out.set(e.cycle, [e]);
    }
  }
  return out;
}

/**
 * The register file, the cache lines and the predictor counters of the cycle being replayed: the snapshot's state is the end of the window, so
 * the window's writes are undone (newest first) to get the state at its start, and applied again cycle by cycle as the replay passes them.
 */
export class StoreReplay {
  regs: number[];
  regAt: number[];
  readAt: number[];
  d: CacheView;
  i?: CacheView;
  l2?: CacheView;
  pred: { entries: number; bits: number; table: number[]; at: number[] };
  /** The TLB at the snapshot (not rewound: it shows what is in it now). */
  tlb?: { vpn: number[]; frame: number[] } | undefined;
  readonly events: StoreEvent[];
  private readonly byCycle: Map<number, StoreEvent[]>;

  constructor(st: StoredSnap) {
    this.regs = [...st.regs];
    this.tlb = st.tlb;
    this.regAt = never(this.regs.length);
    this.readAt = never(this.regs.length);
    this.d = cacheView(st.d);
    if (st.i) {
      this.i = cacheView(st.i);
    }
    if (st.l2) {
      this.l2 = cacheView(st.l2);
    }
    this.pred = { entries: st.pred.entries, bits: st.pred.bits, table: [...st.pred.table], at: never(st.pred.entries) };
    this.events = eventsOf(st.events);
    this.byCycle = byCycleOf(this.events);
    for (const e of this.events.toReversed()) {
      this.apply(e, true, -1);
    }
  }

  private cache(which: number): CacheView | undefined {
    if (which === Which.D) {
      return this.d;
    }
    return which === Which.I ? this.i : this.l2;
  }

  private apply(e: StoreEvent, undo: boolean, at: number): void {
    switch (e.kind) {
      case Ev.Reg: {
        this.regs[e.a] = undo ? e.c : e.b;
        if (!undo) {
          this.regAt[e.a] = at;
        }
        break;
      }
      case Ev.Fill: {
        const c = this.cache(e.a);
        if (c) {
          c.tags[e.b] = undo ? e.d : e.c;
          if (!undo) {
            c.fillAt[e.b] = at;
          }
        }
        break;
      }
      case Ev.Hit: {
        const c = this.cache(e.a);
        if (c && !undo) {
          c.hitAt[e.b] = at;
        }
        break;
      }
      case Ev.Pred: {
        this.pred.table[e.a] = undo ? e.c : e.b;
        if (!undo) {
          this.pred.at[e.a] = at;
        }
        break;
      }
      default: {
        break;
      }
    }
  }

  /** The writes of engine cycle `cycle` happen now (`at` is the replay clock). Returns them. */
  step(cycle: number, at: number): StoreEvent[] {
    const l = this.byCycle.get(cycle) ?? [];
    for (const e of l) {
      this.apply(e, false, at);
    }
    return l;
  }
}

const NAMES: readonly string[] = REG_NAMES;

/** The registers an instruction reads, by its disassembly ("sw a2, 4(s0)" reads a2 and s0; "add a1, a1, a0" reads a1 and a0). */
export function regsRead(text: string): number[] {
  const sp = text.indexOf(' ');
  if (sp === -1) {
    return [];
  }
  const op = text.slice(0, sp);
  const idx = text
    .slice(sp + 1)
    .split(/[\s,()]+/u)
    .map((x) => NAMES.indexOf(x))
    .filter((r) => r >= 0);
  const noDest = op === 'sw' || op === 'sb' || op.startsWith('b') || op === 'ecall' || op === 'iret';
  const out = noDest ? idx : idx.slice(1);
  return [...new Set(out)].filter((r) => r !== 0);
}
