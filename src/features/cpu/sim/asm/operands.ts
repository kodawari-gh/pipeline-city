// The operands of one statement, read as registers, numbers, labels or memory references.
import * as isa from '../isa/isa';
import type { Item } from './layout';
import { AsmError, LABEL_RE, parseNum } from './lex';

/** What one statement's operands mean. Every reader throws an AsmError that names the statement. */
export class Operands {
  constructor(
    readonly item: Item,
    private readonly symbols: ReadonlyMap<string, number>,
    /** The statement's own address. */
    readonly addr: number,
  ) {}

  error(msg: string): AsmError {
    return new AsmError(this.item.line, `${this.item.mnem}: ${msg}`);
  }

  private present(s: string | undefined): string {
    if (s === undefined) {
      throw this.error('missing operand');
    }
    return s;
  }

  readonly reg = (s: string | undefined): number => {
    const text = this.present(s);
    const r = isa.parseReg(text);
    if (r < 0) {
      throw this.error(`'${text}' is not a register`);
    }
    return r;
  };

  readonly num = (s: string | undefined): number => {
    const text = this.present(s);
    const v = parseNum(text);
    if (v === null) {
      throw this.error(`'${text}' is not a number`);
    }
    return v;
  };

  /** A label's address. */
  readonly sym = (s: string): number => {
    const v = this.symbols.get(s);
    if (v === undefined) {
      throw new AsmError(this.item.line, `undefined label '${s}'`);
    }
    return v;
  };

  /** Absolute value: number or label. */
  readonly value = (s: string): number => {
    const v = parseNum(s);
    if (v !== null) {
      return v;
    }
    if (LABEL_RE.test(s)) {
      return this.sym(s);
    }
    throw new AsmError(this.item.line, `bad value '${s}'`);
  };

  /** Branch/jump operand: label (made relative to this instruction) or a raw byte offset. */
  readonly target = (s: string | undefined): number => {
    const text = this.present(s);
    const v = parseNum(text);
    if (v !== null) {
      return v;
    }
    if (LABEL_RE.test(text) && isa.parseReg(text) < 0) {
      return this.sym(text) - this.addr;
    }
    throw this.error(`bad target '${text}'`);
  };

  readonly arity = (n: number): void => {
    const { ops, mnem, line } = this.item;
    if (ops.length !== n) {
      throw new AsmError(line, `${mnem} takes ${n} operand(s), got ${ops.length}`);
    }
  };

  /** `imm(reg)`. */
  readonly memOp = (s: string | undefined): { imm: number; rs1: number } => {
    const m = s === undefined ? undefined : /^(?<imm>.*)\(\s*(?<rs1>\w+)\s*\)$/u.exec(s)?.groups;
    if (m === undefined) {
      throw this.error(`expected imm(reg), got '${s ?? ''}'`);
    }
    const t = (m['imm'] ?? '').trim();
    return { imm: t === '' ? 0 : this.num(t), rs1: this.reg(m['rs1']) };
  };
}
