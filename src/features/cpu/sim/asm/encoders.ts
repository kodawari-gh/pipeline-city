// The instructions each statement becomes: the pseudo instructions by name, the real ones by format.
import * as isa from '../isa/isa';
import { splitHiLo, toInt32 } from './imm32';
import { AsmError, LABEL_RE } from './lex';
import type { Operands } from './operands';

type Pseudo = (o: Operands) => isa.Instr[];
type FormatEncoder = (o: Operands, spec: isa.OpSpec) => isa.Instr;

/** `li rd, v`: one `addi` when v fits, else `lui` and, for a non-zero low part, `addi`. */
function loadImmediate(o: Operands): isa.Instr[] {
  const rd = o.reg(o.item.ops[0]);
  const v = o.num(o.item.ops[1]);
  if (isa.fitsImm17(v)) {
    return [isa.instr('addi', { rd, imm: v })];
  }
  const { hi, lo } = splitHiLo(toInt32(v));
  const upper = isa.instr('lui', { rd, imm: hi });
  return lo === 0 ? [upper] : [upper, isa.instr('addi', { rd, rs1: rd, imm: lo })];
}

/** `la rd, label`: the label's address relative to this instruction. */
function loadAddress(o: Operands): isa.Instr[] {
  o.arity(2);
  const [first, label = ''] = o.item.ops;
  const rd = o.reg(first);
  if (!LABEL_RE.test(label)) {
    throw new AsmError(o.item.line, 'la needs a label');
  }
  const { hi, lo } = splitHiLo(o.sym(label) - o.addr);
  return [isa.instr('auipc', { rd, imm: hi }), isa.instr('addi', { rd, rs1: rd, imm: lo })];
}

/** `j` and `call`: a `jal` that links into `rd`. */
const jump =
  (rd: number): Pseudo =>
  (o) => {
    o.arity(1);
    return [isa.instr('jal', { rd, imm: o.target(o.item.ops[0]) })];
  };

const PSEUDO: ReadonlyMap<string, Pseudo> = new Map<string, Pseudo>([
  [
    'nop',
    (o) => {
      o.arity(0);
      return [isa.instr('addi')];
    },
  ],
  [
    'ret',
    (o) => {
      o.arity(0);
      return [isa.instr('jalr', { rd: isa.REG_ZERO, rs1: isa.REG_RA })];
    },
  ],
  [
    'mv',
    (o) => {
      o.arity(2);
      const [rd, rs1] = o.item.ops;
      return [isa.instr('addi', { rd: o.reg(rd), rs1: o.reg(rs1) })];
    },
  ],
  ['j', jump(isa.REG_ZERO)],
  ['call', jump(isa.REG_RA)],
  ['li', loadImmediate],
  ['la', loadAddress],
]);

/** Three registers, or for an atomic `rd, rs2, (rs1)`. */
function registerFormat(o: Operands, spec: isa.OpSpec): isa.Instr {
  o.arity(3);
  const [a, b, c] = o.item.ops;
  if (spec.amo !== true) {
    return isa.instr(spec.name, { rd: o.reg(a), rs1: o.reg(b), rs2: o.reg(c) });
  }
  const m = o.memOp(c);
  if (m.imm !== 0) {
    throw o.error('no offset, use (reg)');
  }
  return isa.instr(spec.name, { rd: o.reg(a), rs1: m.rs1, rs2: o.reg(b) });
}

/** A load takes `rd, imm(rs1)`; the others take `rd, rs1, imm`. */
function immediateFormat(o: Operands, spec: isa.OpSpec): isa.Instr {
  const [a, b, c] = o.item.ops;
  if (spec.mem === true) {
    o.arity(2);
    const m = o.memOp(b);
    return isa.instr(spec.name, { rd: o.reg(a), rs1: m.rs1, imm: m.imm });
  }
  o.arity(3);
  return isa.instr(spec.name, { rd: o.reg(a), rs1: o.reg(b), imm: o.num(c) });
}

const FORMATS: Record<isa.OpSpec['fmt'], FormatEncoder> = {
  N: (o, spec) => {
    o.arity(0);
    return isa.instr(spec.name);
  },
  R: registerFormat,
  I: immediateFormat,
  S: (o, spec) => {
    o.arity(2);
    const [a, b] = o.item.ops;
    const m = o.memOp(b);
    return isa.instr(spec.name, { rs2: o.reg(a), rs1: m.rs1, imm: m.imm });
  },
  B: (o, spec) => {
    o.arity(3);
    const [a, b, c] = o.item.ops;
    return isa.instr(spec.name, { rs1: o.reg(a), rs2: o.reg(b), imm: o.target(c) });
  },
  U: (o, spec) => {
    o.arity(2);
    const [a, b] = o.item.ops;
    return isa.instr(spec.name, { rd: o.reg(a), imm: o.num(b) });
  },
  J: (o, spec) => {
    o.arity(2);
    const [a, b] = o.item.ops;
    return isa.instr(spec.name, { rd: o.reg(a), imm: o.target(b) });
  },
};

/** The instructions of one statement. */
export function instructionsOf(o: Operands): isa.Instr[] {
  const { mnem, line } = o.item;
  const pseudo = PSEUDO.get(mnem);
  if (pseudo) {
    return pseudo(o);
  }
  const spec = isa.SPEC_BY_NAME.get(mnem);
  if (!spec) {
    throw new AsmError(line, `unknown instruction '${mnem}'`);
  }
  return [FORMATS[spec.fmt](o, spec)];
}
