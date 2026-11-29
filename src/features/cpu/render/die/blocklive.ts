// What the symbols show while the machine runs. `blockart.ts` re-exports `glyphLive` and `controlsOf`.

import type { Block, BlockKind, Rect } from '../core/cpuplan';
import * as blockslots from './blockslots';
import { forwardGeom, hazardGeom } from './glyphgeom';
import { regName, slotValues, writesOf } from './tokentext';

/** An instruction as the live symbols need it. */
interface LiveItem {
  op: string;
  text: string;
  pc: number;
  word?: number;
  /** For the forwarding unit: bit 0 operand A is taken from an older result, bit 1 operand B. */ flags?: number;
}
/** Text to show in a rectangle (it is fitted to it), and rectangles to light. */
export interface LiveGlyph {
  texts: {
    rect: Rect;
    top: string;
    bottom: string;
    /** A single line in a small cell (the GPU's memory parts), in the ink colour not the lit one. */ small?: boolean;
    ink?: boolean;
    /** Texts of one group are sized alike, to the longest of them (`small` ones). */ grp?: string;
    fit?: number | undefined;
  }[];
  lit: { rect: Rect; color: 'alu' | 'mul' | 'ld' | 'st' | 'br'; a: number }[];
}

const LOADS: ReadonlySet<string> = new Set(['lw', 'lb', 'lbu']);
const STORES: ReadonlySet<string> = new Set(['sw', 'sb']);
const SYSTEM: ReadonlySet<string> = new Set(['ecall', 'iret']);
/** The operations that take an immediate and do not end in `i`. */
const IMM_OPS: ReadonlySet<string> = new Set([...LOADS, ...STORES, 'jalr', 'lui', 'auipc', 'jal']);

const isMemory = (op: string): boolean => LOADS.has(op) || STORES.has(op);
const isJump = (op: string): boolean => op.startsWith('b') || op === 'jal' || op === 'jalr';
const isImm = (op: string): boolean => (op.endsWith('i') && op !== 'bltui') || IMM_OPS.has(op) || op.startsWith('b');
const writes = (op: string): boolean => !(STORES.has(op) || op.startsWith('b') || SYSTEM.has(op));

/** The control lines of the decoder, in the order of CONTROL_LINES: which operations raise each. */
const RAISES: readonly ((op: string) => boolean)[] = [
  (op) => !(isMemory(op) || isJump(op) || SYSTEM.has(op)),
  isMemory,
  writes,
  isJump,
  (op) => isImm(op) && !op.startsWith('b'),
  (op) => SYSTEM.has(op),
];

/** The control lines the decoder raises for an instruction (indices into CONTROL_LINES). */
export function controlsOf(op: string): number[] {
  return RAISES.flatMap((raises, k) => (raises(op) ? [k] : []));
}

/** One symbol being lit: its area and places, what is in it, and how far each instruction has got. */
interface Live {
  a: Rect;
  s: blockslots.Slots;
  out: LiveGlyph;
  items: LiveItem[];
  pc: number | undefined;
  /** How far an instruction has got into the block (0 just arrived .. 1 settled): its words wipe in, its control lines light one after another. */
  pr: (k: number) => number;
}

type Show = (l: Live) => void;

const wipe = (r: Rect, f: number): Rect => ({ ...r, w: r.w * f });

/** A symbol that shows only the first of its instructions, and nothing without one. */
const first =
  (show: (l: Live, it: LiveItem) => void): Show =>
  (l) => {
    const [it] = l.items;
    if (it) {
      show(l, it);
    }
  };

/** A word slot for each instruction: it wipes in, then shows its text. */
const words =
  (color: 'alu' | 'ld', top: (it: LiveItem) => string): Show =>
  ({ s, out, items, pr }) => {
    for (const [k, r] of (s.words ?? []).entries()) {
      const it = items[k];
      if (!it) {
        break;
      }
      out.lit.push({ rect: wipe(r, pr(k)), color, a: 0.92 });
      if (pr(k) > 0.55) {
        out.texts.push({ rect: r, top: top(it), bottom: '' });
      }
    }
  };

function pcValue({ s, out, pc }: Live): void {
  if (pc === undefined || !s.digits) {
    return;
  }
  const hex = (pc >>> 0).toString(16).padStart(8, '0');
  for (const [k, r] of s.digits.entries()) {
    out.texts.push({ rect: r, top: hex.charAt(k), bottom: '' });
  }
}

const hazard = first(({ a, out, pr }) => {
  const gz = hazardGeom(a);
  out.lit.push({ rect: wipe(gz.lamp, pr(0)), color: 'ld', a: 0.95 });
});

const forward = first(({ a, out, pr }, it) => {
  for (const [k, m] of forwardGeom(a).muxes.entries()) {
    if (((it.flags ?? 0) & (1 << k)) !== 0) {
      out.lit.push({ rect: { x: m.mx, y: m.my, w: m.mw, h: m.mh }, color: 'st', a: 0.5 * pr(0) });
    }
  }
});

/** The values of the decoded word's fields. */
function fieldValues({ s, out }: Live, word: number): void {
  for (const [k, v] of slotValues(word).entries()) {
    const r = s.fields?.[k];
    if (r && v !== '') {
      out.texts.push({ rect: r, top: v, bottom: '' });
    }
  }
}

/** The control lines light one after another. */
function raisedLines({ s, out, pr }: Live, op: string): void {
  for (const [j, k] of controlsOf(op).entries()) {
    const r = s.lines?.[k];
    if (r && pr(0) > 0.45 + 0.1 * j) {
      out.lit.push({ rect: r, color: 'br', a: 0.6 });
    }
  }
}

const decode = first((l, it) => {
  const { s, out, pr } = l;
  if (!s.word || !s.lines) {
    return;
  }
  out.lit.push({ rect: wipe(s.word, pr(0)), color: 'alu', a: 0.92 });
  if (pr(0) > 0.55) {
    fieldValues(l, it.word ?? 0);
  }
  raisedLines(l, it.op);
});

const imm = first(({ s, out, pr }, it) => {
  if (!s.out) {
    return;
  }
  out.lit.push({ rect: wipe(s.out, pr(0)), color: 'alu', a: 0.92 });
  if (pr(0) > 0.55) {
    out.texts.push({ rect: s.out, top: slotValues(it.word ?? 0)[4] ?? '', bottom: '' });
  }
});

const wb = first(({ s, out, pr }, it) => {
  if (!s.out || s.out.w <= 20) {
    return;
  }
  const wr = writesOf(it.word ?? 0);
  out.lit.push({ rect: wipe(s.out, pr(0)), color: 'st', a: 0.9 });
  if (pr(0) > 0.55) {
    out.texts.push({ rect: s.out, top: wr >= 0 ? `→ ${regName(wr)}` : 'done', bottom: '' });
  }
});

/** An execution unit: the operation, its operands under it, then the result. */
const unit = (color: 'alu' | 'mul' | 'ld'): Show =>
  first(({ s, out, pr }, it) => {
    if (s.op) {
      out.lit.push({ rect: wipe(s.op, pr(0)), color, a: 0.92 });
      if (pr(0) > 0.55) {
        out.texts.push({ rect: s.op, top: it.op, bottom: '' });
      }
    }
    const r = s.operands;
    if (r && r.h >= 7 && pr(0) > 0.7) {
      out.texts.push({ rect: { ...r, h: Math.max(14, r.h) }, top: it.text.slice(it.op.length + 1), bottom: '' });
    }
    if (s.out && pr(0) > 0.8) {
      out.lit.push({ rect: s.out, color, a: 0.55 });
    }
  });

const SHOWS: Partial<Record<BlockKind, Show>> = {
  hazard,
  forward,
  queue: words('ld', (it) => it.op),
  pc: pcValue,
  fetch: words('alu', (it) => it.text),
  decode,
  imm,
  wb,
  alu: unit('alu'),
  mul: unit('mul'),
  lsu: unit('ld'),
};

/** What a block holds this cycle: its instructions, the program counter, and how far each instruction has got. */
export interface LiveState {
  items: LiveItem[];
  pc?: number | undefined;
  prog?: readonly number[];
}

/** What a symbol shows for the instructions in its block: the PC's digits, the words fetched, the decoded word and the lines it raises, the operation in the ALU. */
export function glyphLive(b: Block, a: Rect, { items, pc, prog = [] }: LiveState): LiveGlyph {
  const out: LiveGlyph = { texts: [], lit: [] };
  const pr = (k: number) => Math.max(0, Math.min(1, prog[k] ?? 1));
  SHOWS[b.kind]?.({ a, s: blockslots.slotsOf(b, a), out, items, pc, pr });
  return out;
}
