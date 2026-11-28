// Trivial functional reference interpreter: one instruction per step, no timing.
// Ground truth for the timed engines.

import { decode, REG_COUNT, REG_SP } from '../isa/isa';
import { BRANCHES, IMM_OPS, memOp, REG_OPS } from './refops';
import { RefFault } from './fault';
import { RefMemory } from './memory';
import { RAM_BASE } from '@/core/sim/memmap';

export { RefFault } from './fault';
export { RefMemory } from './memory';

type Instr = NonNullable<ReturnType<typeof decode>>;

/** What an instruction leaves: the value for rd (null: none) and the next PC. */
interface Outcome {
  res: number | null;
  next: number;
}

export class RefCpu {
  /** Registers as signed 32-bit; x0 is kept at 0. */
  readonly regs = new Int32Array(REG_COUNT);
  pc = RAM_BASE;
  halted = false;
  steps = 0;
  readonly mem: RefMemory;
  /** Interrupt controller hook for `iret` (set by the machine's RefEngine; a bare RefCpu has none). */
  intc: { epc: number; leave: () => void } | null = null;

  constructor(mem: RefMemory = new RefMemory()) {
    this.mem = mem;
    // Stack starts at the top of RAM and grows down.
    this.regs[REG_SP] = mem.ram.base + mem.ram.bytes.length; // Int32Array wraps to 32 bits
  }

  /** Load a program at `addr` (default RAM_BASE) and point the PC at it. */
  load(program: Uint32Array, addr = RAM_BASE): void {
    this.mem.loadWords(addr, program);
    this.pc = addr;
  }

  /** Execute one instruction. No-op once halted. */
  step(): void {
    if (this.halted) {
      return;
    }
    const { pc } = this;
    try {
      this.exec(pc);
    } catch (error) {
      if (error instanceof RangeError) {
        throw new RefFault(pc, error.message);
      }
      throw error;
    }
    this.steps++;
  }

  /** Run until ecall; throws RefFault if maxSteps is exceeded. Returns instructions executed. */
  run(maxSteps = 1_000_000): number {
    const start = this.steps;
    while (!this.halted) {
      if (this.steps - start >= maxSteps) {
        throw new RefFault(this.pc, `exceeded ${maxSteps} steps`);
      }
      this.step();
    }
    return this.steps - start;
  }

  private exec(pc: number): void {
    const i = decode(this.mem.load32(pc));
    if (!i) {
      throw new RefFault(pc, `illegal instruction 0x${this.mem.load32(pc).toString(16)}`);
    }
    const R = this.regs;
    const a = R[i.rs1] ?? 0;
    const b = R[i.rs2] ?? 0;
    const regOp = REG_OPS[i.name];
    const immOp = IMM_OPS[i.name];
    const taken = BRANCHES[i.name];
    let out: Outcome = { res: null, next: (pc + 4) >>> 0 };

    if (regOp) {
      out.res = regOp(a, b);
    } else if (immOp) {
      out.res = immOp(a, i.imm);
    } else if (taken) {
      out.next = taken(a, b) ? (pc + i.imm) >>> 0 : out.next;
    } else {
      const loaded = memOp(this.mem, i, { a, b });
      if (loaded === undefined) {
        out = this.jump(i, a, pc);
      } else {
        out.res = loaded;
      }
    }
    if (out.res !== null && i.rd !== 0) {
      R[i.rd] = out.res; // Int32Array wraps to 32 bits
    }
    this.pc = out.next;
  }

  /** The instructions that build an address, move the PC by themselves or stop the machine. */
  private jump(i: Instr, a: number, pc: number): Outcome {
    const next = (pc + 4) >>> 0;
    switch (i.name) {
      case 'lui': {
        return { res: i.imm << 11, next };
      }
      case 'auipc': {
        return { res: pc + (i.imm << 11), next };
      }
      case 'jal': {
        return { res: pc + 4, next: (pc + i.imm) >>> 0 };
      }
      case 'jalr': {
        return { res: pc + 4, next: ((a + i.imm) & ~3) >>> 0 };
      }
      case 'ecall': {
        this.halted = true;
        return { res: null, next };
      }
      case 'iret': {
        return { res: null, next: this.iret(pc) };
      }
      default: {
        throw new RefFault(pc, `unimplemented '${i.name}'`);
      }
    }
  }

  private iret(pc: number): number {
    if (!this.intc) {
      throw new RefFault(pc, 'iret without an interrupt controller');
    }
    const next = this.intc.epc >>> 0;
    this.intc.leave();
    return next;
  }
}
