// What the job files share: the request's line on the display (the static text first, the number last) and small data helpers.

import type { Prng } from '@/core/sim/prng';
import { blankRows, emitStatic, layoutLine, pad2, renderLine, rowAddr } from './build';
import type * as buildTypes from './build';
import * as K from './kernels';

/** A request's line that is open: its static text is on the display, its number is not. */
export interface OpenLine {
  b: buildTypes.Builder;
  row: number;
  segs: buildTypes.Seg[];
  line: buildTypes.Line;
  digits: 2 | 4;
}

/** The largest power of two not above `scale` (at least 1). */
export const pow2 = (scale: number): number => 2 ** Math.floor(Math.log2(Math.max(1, scale)));

/** One step of the hash of the checksum kernel: h * 33 ^ w. */
// oxlint-disable-next-line unicorn/prefer-math-trunc -- `| 0` wraps to 32 bits, as the kernels do; Math.trunc does not
export const hash5 = (h: number, w: number): number => (((h + (h << 5)) ^ w) >>> 0) | 0;

/** A labelled block of data words. */
export const words = (label: string, ws: number[]): string[] => [`${label}:`, ...ws.map((w) => `  .word ${w >>> 0}`)];

/** A labelled block of data words, each written as it is (a negative word keeps its sign). */
export const rawWords = (label: string, ws: ArrayLike<number>): string[] => [
  `${label}:`,
  ...Array.from(ws, (w) => `  .word ${w}`),
];

/** `n` seeded words and the hash the checksum kernel gives for them. */
export function hashedWords(rng: Prng, n: number): { vals: number[]; hash: number } {
  const vals = Array.from({ length: n }, () => rng.nextU32());
  let hash = 5381;
  for (const w of vals) {
    hash = hash5(hash, w);
  }
  return { vals, hash };
}

/** The bytes packed into words, little-endian, the last word padded with zeros. */
export function packWords(bytes: number[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < bytes.length; i += 4) {
    out.push(
      ((bytes[i] ?? 0) | ((bytes[i + 1] ?? 0) << 8) | ((bytes[i + 2] ?? 0) << 16) | ((bytes[i + 3] ?? 0) << 24)) >>> 0,
    );
  }
  return out;
}

/** Print the number in a1 into the line's field, `digits` wide, with a new `print_dec` kernel. s0 holds the address of the line's row. */
export function printField(b: buildTypes.Builder, line: buildTypes.Line, digits: number): void {
  const print = b.add(K.printDec(b.ns('print_dec'), digits));
  // oxlint-disable-next-line typescript/no-non-null-assertion -- a request's line has its number field
  b.emit(`addi a0, s0, ${line.fields[0]!.off}`, `call ${print}`);
}

/**
 * Start a request `#NN label value OK`: put the static text on the display; `closeLine` puts the number in.
 * `digits` is 2 (value < 64) or 4 (the default, value < 1024).
 */
export function openLine(
  b: buildTypes.Builder,
  p: { row: number; jobId: number },
  { label, digits = 4 }: { label: string; digits?: 2 | 4 },
): OpenLine {
  const segs: buildTypes.Seg[] = [`#${pad2(p.jobId)} ${label}`, { dyn: digits }, ' OK'];
  const line = layoutLine(segs);
  b.emit(`li s0, ${rowAddr(p.row)}`);
  emitStatic(b, line, 0);
  return { b, row: p.row, segs, line, digits };
}

/** The result is in a0: show its low bits and end. `value` is the expected result. */
export function closeLine(o: OpenLine, header: string, value: number): buildTypes.Built {
  const mask = o.digits === 2 ? 63 : 1023;
  o.b.emit(`andi a1, a0, ${mask}`);
  printField(o.b, o.line, o.digits);
  return o.b.finish(header, blankRows(o.row) + renderLine(o.segs, [value & mask]));
}
