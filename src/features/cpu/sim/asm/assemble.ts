// The CPU's two-pass assembler: lay the statements out, then write their bytes.
import { RAM_BASE } from '@/core/sim/memmap';
import { emit } from './emit';
import { layout } from './layout';

export { AsmError, LABEL_RE, parseNum, splitOps, stripComment } from './lex';

export interface AsmResult {
  /** Program image as little-endian words (data directives included, padded to a word). */
  program: Uint32Array;
  /** Label -> absolute address (origin + byte offset). */
  symbols: Map<string, number>;
}

export interface AsmOptions {
  /** Address the program will be loaded at (affects symbol values and `la`/`.word label`). */
  origin?: number;
}

export function assemble(src: string, opts: AsmOptions = {}): AsmResult {
  const origin = opts.origin ?? RAM_BASE;
  const laid = layout(src, origin);
  const program = new Uint32Array(Math.ceil(laid.size / 4));
  const view = new DataView(new ArrayBuffer(program.byteLength));
  emit(laid, origin, view);
  for (const k of program.keys()) {
    program[k] = view.getUint32(4 * k, true);
  }
  return { program, symbols: laid.symbols };
}
