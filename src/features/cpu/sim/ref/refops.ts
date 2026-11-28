// The reference interpreter's pure operations, by instruction name: arithmetic on two registers or on a register and an immediate, and branch conditions.

type Op = (a: number, b: number) => number;
type Condition = (a: number, b: number) => boolean;

const signedLess: Op = (a, b) => (a < b ? 1 : 0);
const unsignedLess: Op = (a, b) => (a >>> 0 < b >>> 0 ? 1 : 0);

/** `rd = op(rs1, rs2)`. */
export const REG_OPS: Partial<Record<string, Op>> = {
  add: (a, b) => a + b,
  sub: (a, b) => a - b,
  and: (a, b) => a & b,
  or: (a, b) => a | b,
  xor: (a, b) => a ^ b,
  sll: (a, b) => a << (b & 31),
  srl: (a, b) => a >>> (b & 31),
  sra: (a, b) => a >> (b & 31),
  slt: signedLess,
  sltu: unsignedLess,
  mul: (a, b) => Math.imul(a, b),
};

/** `rd = op(rs1, imm)`. */
export const IMM_OPS: Partial<Record<string, Op>> = {
  addi: (a, imm) => a + imm,
  andi: (a, imm) => a & imm,
  ori: (a, imm) => a | imm,
  xori: (a, imm) => a ^ imm,
  slli: (a, imm) => a << imm,
  srli: (a, imm) => a >>> imm,
  srai: (a, imm) => a >> imm,
  slti: signedLess,
  sltiu: unsignedLess,
};

/** Whether a branch on `rs1` and `rs2` is taken. */
export const BRANCHES: Partial<Record<string, Condition>> = {
  beq: (a, b) => a === b,
  bne: (a, b) => a !== b,
  blt: (a, b) => a < b,
  bge: (a, b) => a >= b,
  bltu: (a, b) => a >>> 0 < b >>> 0,
  bgeu: (a, b) => a >>> 0 >= b >>> 0,
};

/** What a memory instruction needs from the memory. */
interface Memory {
  load8: (addr: number) => number;
  load32: (addr: number) => number;
  store8: (addr: number, value: number) => void;
  store32: (addr: number, value: number) => void;
  isRamWord: (addr: number) => boolean;
}

/** `rd = mem[addr]; mem[addr] = old + rs2` (amoadd) or `= rs2` (amoswap). */
function atomic(mem: Memory, name: string, { addr, b }: { addr: number; b: number }): number {
  if (!mem.isRamWord(addr)) {
    throw new RangeError(`${name} needs a word-aligned RAM address, got 0x${addr.toString(16)}`);
  }
  const old = mem.load32(addr);
  mem.store32(addr, name === 'amoadd' ? old + b : b);
  return old;
}

/** A load, a store or an atomic with `a` = rs1 and `b` = rs2: the value for rd (null: none). Undefined: not a memory instruction. */
export function memOp(
  mem: Memory,
  i: { name: string; imm: number },
  { a, b }: { a: number; b: number },
): number | null | undefined {
  const addr = (a + i.imm) >>> 0;
  switch (i.name) {
    case 'lw': {
      return mem.load32(addr);
    }
    case 'lb': {
      return (mem.load8(addr) << 24) >> 24;
    }
    case 'lbu': {
      return mem.load8(addr);
    }
    case 'sw': {
      mem.store32(addr, b);
      return null;
    }
    case 'sb': {
      mem.store8(addr, b);
      return null;
    }
    case 'amoadd':
    case 'amoswap': {
      return atomic(mem, i.name, { addr: a >>> 0, b });
    }
    default: {
      return undefined;
    }
  }
}
