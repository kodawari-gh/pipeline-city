// 32-bit values in the assembler: their range, and how `li` and `la` split one over two instructions.
import * as isa from '../isa/isa';

/** The values a 32-bit word holds, signed or unsigned. */
export const LI_MIN = -(2 ** 31);
export const LI_MAX = 2 ** 32 - 1;

/** `v` wrapped to a signed 32-bit number. */
// oxlint-disable-next-line unicorn/prefer-math-trunc -- the OR wraps to 32 bits, Math.trunc does not
export const toInt32 = (v: number): number => v | 0;

/** Split v into hi (21 bits, for lui/auipc) and signed 11-bit lo so that (hi << 11) + lo == v mod 2^32. */
export function splitHiLo(v: number): { hi: number; lo: number } {
  const lo = ((v & 0x7_ff) ^ 0x4_00) - 0x4_00;
  const hi = (((v - lo) >>> 0) >>> 11) & 0x1f_ff_ff;
  return { hi, lo };
}

/** The bytes `li` takes for a value: one instruction when it fits, or when the low part is zero. */
export function liSize(v: number): number {
  if (isa.fitsImm17(v)) {
    return 4;
  }
  return splitHiLo(toInt32(v)).lo === 0 ? 4 : 8;
}
