// Assembler for the GPU ISA (src/sim/isa/gpu.ts). Same syntax rules as the CPU's: `#` or `;` comments, `label:`, numbers
// in decimal / 0x / 0b / 'c'. Branch targets are labels (made relative to the instruction) or raw byte offsets.

import * as isa from './isa';
import { must } from '../must';
import { AsmError, LABEL_RE, parseNum, splitOps, stripComment } from '@/features/cpu/sim/asm/assemble';

export interface GpuAsmResult {
  /** The kernel as little-endian words, ready to copy into card memory. */
  program: Uint32Array;
  /** Label -> byte offset in the kernel. */
  symbols: Map<string, number>;
}

/** A source line that holds an instruction. */
interface Item {
  line: number;
  mnem: string;
  ops: string[];
}

/** Takes the leading labels off a line; each one names the byte offset `at`. Returns the rest of the line. */
function takeLabels(text: string, here: { line: number; at: number }, symbols: Map<string, number>): string {
  let rest = text;
  for (;;) {
    const m = /^(?<label>[A-Za-z_.][\w.]*)\s*:\s*(?<rest>.*)$/u.exec(rest);
    if (!m) {
      return rest;
    }
    const label = must(m[1], 'label');
    if (symbols.has(label)) {
      throw new AsmError(here.line, `duplicate label '${label}'`);
    }
    symbols.set(label, here.at);
    rest = must(m[2], 'rest of the line');
  }
}

function parseItem(text: string, line: number): Item {
  const sp = text.search(/\s/u);
  const mnem = (sp < 0 ? text : text.slice(0, sp)).toLowerCase();
  if (!isa.GPU_SPEC_BY_NAME.has(mnem) && mnem !== 'vmv') {
    throw new AsmError(line, `unknown GPU instruction '${mnem}'`);
  }
  return { line, mnem, ops: sp < 0 ? [] : splitOps(text.slice(sp + 1).trim()) };
}

/** The first pass: the instructions of a source and where its labels point. */
function readSource(src: string): { items: Item[]; symbols: Map<string, number> } {
  const symbols = new Map<string, number>();
  const items: Item[] = [];
  for (const [n, raw] of src.split(/\r?\n/u).entries()) {
    const text = takeLabels(stripComment(raw).trim(), { line: n + 1, at: items.length * 4 }, symbols);
    if (text !== '') {
      items.push(parseItem(text, n + 1));
    }
  }
  return { items, symbols };
}

/** Reads the operands of one instruction; a bad one is reported with its line. */
class Operands {
  constructor(
    readonly item: Item,
    private readonly at: { pc: number; symbols: Map<string, number> },
  ) {}

  private fail(why: string): never {
    throw new AsmError(this.item.line, `${this.item.mnem}${why}`);
  }

  arity(n: number): void {
    if (this.item.ops.length !== n) {
      this.fail(` takes ${n} operand(s), got ${this.item.ops.length}`);
    }
  }

  reg(s: string | undefined): number {
    const r = s === undefined ? -1 : isa.parseVReg(s);
    if (r < 0) {
      this.fail(`: '${s ?? ''}' is not a vector register (v0..v7)`);
    }
    return r;
  }

  num(s: string | undefined): number {
    const v = s === undefined ? null : parseNum(s);
    return v ?? this.fail(`: '${s ?? ''}' is not a number`);
  }

  /** A label (made relative to the instruction) or a raw byte offset. */
  target(s: string | undefined): number {
    const v = s === undefined ? null : parseNum(s);
    if (v !== null) {
      return v;
    }
    if (s !== undefined && LABEL_RE.test(s) && this.at.symbols.has(s)) {
      return must(this.at.symbols.get(s), 'label address') - this.at.pc;
    }
    return this.fail(`: bad target '${s ?? ''}'`);
  }

  memOp(s: string | undefined): { imm: number; rs1: number } {
    const m = s === undefined ? null : /^(?<imm>.*)\(\s*(?<vreg>\w+)\s*\)$/u.exec(s);
    if (!m) {
      return this.fail(`: expected imm(vreg), got '${s ?? ''}'`);
    }
    const t = must(m[1], 'offset').trim();
    return { imm: t === '' ? 0 : this.num(t), rs1: this.reg(m[2]) };
  }
}

type Reader = (o: Operands, spec: isa.GpuOpSpec) => isa.GpuInstr;

/** The I format: a memory access, `vli` (no source) or a register and an immediate. */
const immediate: Reader = (o, spec) => {
  const { mnem, ops } = o.item;
  if (spec.mem === true) {
    o.arity(2);
    const m = o.memOp(ops[1]);
    return isa.gpuInstr(mnem, { rd: o.reg(ops[0]), rs1: m.rs1, imm: m.imm });
  }
  if (mnem === 'vli') {
    o.arity(2);
    return isa.gpuInstr(mnem, { rd: o.reg(ops[0]), imm: o.num(ops[1]) });
  }
  o.arity(3);
  return isa.gpuInstr(mnem, { rd: o.reg(ops[0]), rs1: o.reg(ops[1]), imm: o.num(ops[2]) });
};

/** The operands of each instruction format. */
const FORMATS: Record<isa.GpuOpSpec['fmt'], Reader> = {
  N: (o) => {
    o.arity(0);
    return isa.gpuInstr(o.item.mnem);
  },
  R: (o) => {
    const { mnem, ops } = o.item;
    o.arity(3);
    return isa.gpuInstr(mnem, { rd: o.reg(ops[0]), rs1: o.reg(ops[1]), rs2: o.reg(ops[2]) });
  },
  I: immediate,
  D: (o) => {
    const { mnem, ops } = o.item;
    o.arity(1);
    return isa.gpuInstr(mnem, { rd: o.reg(ops[0]) });
  },
  S: (o) => {
    const { mnem, ops } = o.item;
    o.arity(2);
    const m = o.memOp(ops[1]);
    return isa.gpuInstr(mnem, { rs2: o.reg(ops[0]), rs1: m.rs1, imm: m.imm });
  },
  M: (o) => {
    const { mnem, ops } = o.item;
    o.arity(2);
    return isa.gpuInstr(mnem, { rs1: o.reg(ops[0]), rs2: o.reg(ops[1]) });
  },
  O: (o) => {
    const { mnem, ops } = o.item;
    o.arity(1);
    return isa.gpuInstr(mnem, { imm: o.target(ops[0]) });
  },
};

function readInstr(o: Operands): isa.GpuInstr {
  const { mnem, ops } = o.item;
  if (mnem === 'vmv') {
    o.arity(2);
    return isa.gpuInstr('vaddi', { rd: o.reg(ops[0]), rs1: o.reg(ops[1]) });
  }
  const spec = must(isa.GPU_SPEC_BY_NAME.get(mnem), 'instruction spec');
  return FORMATS[spec.fmt](o, spec);
}

function encodeAt(i: isa.GpuInstr, line: number): number {
  try {
    return isa.gpuEncode(i);
  } catch (error) {
    if (error instanceof RangeError) {
      throw new AsmError(line, error.message);
    }
    throw error;
  }
}

/** One real instruction per line, plus the pseudo-instruction `vmv vd, vs` (copy). */
export function assembleGpu(src: string): GpuAsmResult {
  const { items, symbols } = readSource(src);
  const program = new Uint32Array(items.length);
  for (const [k, item] of items.entries()) {
    program[k] = encodeAt(readInstr(new Operands(item, { pc: k * 4, symbols })), item.line);
  }
  return { program, symbols };
}
