// Pass 1 of the assembler: read the lines, give each statement an offset and a size, and collect the labels.
import * as isa from '../isa/isa';
import { LI_MAX, LI_MIN, liSize } from './imm32';
import { AsmError, parseNum, parseString, splitOps, stripComment } from './lex';

/** One statement: a directive or an instruction. */
export interface Item {
  line: number;
  /** Byte offset from the origin. */
  off: number;
  mnem: string;
  ops: string[];
}

export interface Layout {
  items: Item[];
  /** Label -> absolute address (origin + byte offset). */
  symbols: Map<string, number>;
  /** Bytes of the statements. */
  size: number;
}

const PSEUDO_NAMES: ReadonlySet<string> = new Set(['mv', 'j', 'ret', 'nop', 'call']);

function requireAligned(it: Item): void {
  if (it.off % 4 !== 0) {
    throw new AsmError(it.line, 'misaligned after data; add .align');
  }
}

function stringSize({ line, ops }: Item): number {
  const [text] = ops;
  if (ops.length !== 1 || text === undefined) {
    throw new AsmError(line, '.string takes one quoted string');
  }
  return parseString(line, text).length + 1;
}

function loadImmediateSize(it: Item): number {
  const { line, ops } = it;
  const [, literal] = ops;
  if (ops.length !== 2 || literal === undefined) {
    throw new AsmError(line, 'li takes: rd, number');
  }
  const v = parseNum(literal);
  if (v === null) {
    throw new AsmError(line, 'li needs a numeric literal (use la for labels)');
  }
  if (v < LI_MIN || v > LI_MAX) {
    throw new AsmError(line, `li value ${v} does not fit in 32 bits`);
  }
  requireAligned(it);
  return liSize(v);
}

function instructionSize(it: Item): number {
  const { line, mnem } = it;
  if (mnem.startsWith('.')) {
    throw new AsmError(line, `unknown directive '${mnem}'`);
  }
  if (!isa.SPEC_BY_NAME.has(mnem) && !PSEUDO_NAMES.has(mnem)) {
    throw new AsmError(line, `unknown instruction '${mnem}'`);
  }
  requireAligned(it);
  return 4;
}

function sizeOf(it: Item): number {
  switch (it.mnem) {
    case '.string': {
      return stringSize(it);
    }
    case '.byte': {
      return it.ops.length;
    }
    case '.word': {
      requireAligned(it);
      return 4 * it.ops.length;
    }
    case '.align': {
      return (4 - (it.off % 4)) % 4;
    }
    case 'li': {
      return loadImmediateSize(it);
    }
    case 'la': {
      requireAligned(it);
      return 8;
    }
    default: {
      return instructionSize(it);
    }
  }
}

/** Take the leading labels off a line and give each the address `at.addr`. Returns the rest of the line. */
function takeLabels(source: string, at: { line: number; addr: number }, symbols: Map<string, number>): string {
  let text = source;
  for (;;) {
    const label = /^(?<name>[A-Za-z_.][\w.]*)\s*:\s*(?<rest>.*)$/u.exec(text)?.groups;
    if (label === undefined) {
      return text;
    }
    const { name = '', rest = '' } = label;
    if (symbols.has(name)) {
      throw new AsmError(at.line, `duplicate label '${name}'`);
    }
    symbols.set(name, at.addr);
    text = rest;
  }
}

/** The statement a line holds (its labels already taken off). */
function readItem(text: string, line: number, off: number): Item {
  const sp = text.search(/\s/u);
  const mnem = (sp < 0 ? text : text.slice(0, sp)).toLowerCase();
  const ops = sp < 0 ? [] : splitOps(text.slice(sp + 1).trim());
  return { line, off, mnem, ops };
}

export function layout(src: string, origin: number): Layout {
  const symbols = new Map<string, number>();
  const items: Item[] = [];
  let off = 0;
  for (const [n, source] of src.split(/\r?\n/u).entries()) {
    const line = n + 1;
    const text = takeLabels(stripComment(source).trim(), { line, addr: origin + off }, symbols);
    if (text === '') {
      continue;
    }
    const item = readItem(text, line, off);
    off += sizeOf(item);
    items.push(item);
  }
  return { items, symbols, size: off };
}
