// Pass 2 of the assembler: write each statement's bytes at its offset.
import * as isa from '../isa/isa';
import { instructionsOf } from './encoders';
import { LI_MAX, LI_MIN } from './imm32';
import type { Layout } from './layout';
import { AsmError, parseString } from './lex';
import { Operands } from './operands';

type Directive = (o: Operands, view: DataView) => void;

function emitString({ item }: Operands, view: DataView): void {
  const [text = ''] = item.ops;
  for (const [k, b] of [...parseString(item.line, text), 0].entries()) {
    view.setUint8(item.off + k, b);
  }
}

function emitByte(o: Operands, view: DataView): void {
  for (const [k, text] of o.item.ops.entries()) {
    const v = o.num(text);
    if (v < -128 || v > 255) {
      throw new AsmError(o.item.line, `.byte value ${v} out of range`);
    }
    view.setUint8(o.item.off + k, v & 0xff);
  }
}

function emitWord(o: Operands, view: DataView): void {
  for (const [k, text] of o.item.ops.entries()) {
    const v = o.value(text);
    if (v < LI_MIN || v > LI_MAX) {
      throw new AsmError(o.item.line, `.word value ${v} does not fit in 32 bits`);
    }
    view.setUint32(o.item.off + 4 * k, v >>> 0, true);
  }
}

const DIRECTIVES: ReadonlyMap<string, Directive> = new Map<string, Directive>([
  ['.string', emitString],
  ['.byte', emitByte],
  ['.word', emitWord],
  [
    '.align',
    () => {
      // The padding stays zero.
    },
  ],
]);

function emitInstructions(o: Operands, view: DataView): void {
  try {
    for (const [k, instr] of instructionsOf(o).entries()) {
      view.setUint32(o.item.off + 4 * k, isa.encode(instr), true);
    }
  } catch (error) {
    // An immediate that the encoder refuses is the statement's fault.
    if (error instanceof RangeError) {
      throw new AsmError(o.item.line, error.message);
    }
    throw error;
  }
}

/** Write the laid-out statements into `view`; the program starts at address `origin`. */
export function emit({ items, symbols }: Layout, origin: number, view: DataView): void {
  for (const item of items) {
    const operands = new Operands(item, symbols, origin + item.off);
    const write = DIRECTIVES.get(item.mnem) ?? emitInstructions;
    write(operands, view);
  }
}
