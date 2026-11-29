// What each GPU instruction does to the reference machine (ref.ts, which keeps the timing and the step record).

import * as isa from './isa';

/** Words of card memory a popup shows around the address an instruction touched. */
const GPU_AROUND = 9;

/** The words a vld / vst moved, as the card memory held them when it ran. */
export interface GpuMemTouch {
  /** Byte address and word moved for each active lane (same order). */
  addrs: number[];
  data: number[];
  /** The words of memory around the first address (`GPU_AROUND` of them from byte address `at`), after the instruction. */
  at: number;
  around: number[];
}

/** The machine state an instruction works on. */
interface OpState {
  readonly lanes: number;
  readonly mem: Uint32Array;
  readonly regs: Int32Array[];
  readonly stack: number[];
  /** What `lane` gives lane 0. */
  readonly laneBase: number;
  /** The mask with every lane set. */
  readonly all: number;
  readonly pc: number;
  mask: number;
  halted: boolean;
}

/** One instruction being run: `mask` is the mask it runs under, `fault` makes the error to throw. */
export interface Op {
  m: OpState;
  i: isa.GpuInstr;
  mask: number;
  fault: (msg: string) => Error;
}

/** What an instruction leaves for the machine to account: where to go next, and a vld / vst's addresses and memory view. */
export interface OpResult {
  next?: number;
  addrs?: number[];
  touch?: GpuMemTouch | undefined;
}

type Run = (o: Op) => OpResult;
type Fn = (a: number, b: number) => number;

function register(o: Op, r: number): Int32Array {
  const v = o.m.regs[r];
  if (!v) {
    throw o.fault(`no register ${r}`);
  }
  return v;
}

function activeLanes({ m, mask }: Op): number[] {
  return Array.from({ length: m.lanes }, (_, l) => l).filter((l) => ((mask >>> l) & 1) === 1);
}

/** Writes `value(lane)` to rd on the active lanes (the register keeps the low 32 bits). */
function write(o: Op, value: (l: number) => number): OpResult {
  const d = register(o, o.i.rd);
  for (const l of activeLanes(o)) {
    d[l] = value(l);
  }
  return {};
}

const withRegister =
  (f: Fn): Run =>
  (o) => {
    const a = register(o, o.i.rs1),
      b = register(o, o.i.rs2);
    return write(o, (l) => f(a[l] ?? 0, b[l] ?? 0));
  };

const withImmediate =
  (f: Fn): Run =>
  (o) => {
    const a = register(o, o.i.rs1);
    return write(o, (l) => f(a[l] ?? 0, o.i.imm));
  };

const compare =
  (cmp: (a: number, b: number) => boolean): Run =>
  (o) => {
    const a = register(o, o.i.rs1),
      b = register(o, o.i.rs2);
    let next = 0;
    for (const l of activeLanes(o)) {
      if (cmp(a[l] ?? 0, b[l] ?? 0)) {
        next |= 1 << l;
      }
    }
    o.m.mask = next >>> 0;
    return {};
  };

function addressOf(o: Op, l: number): number {
  // unsigned: a negative address wraps far past the end of memory
  const a = ((register(o, o.i.rs1)[l] ?? 0) + o.i.imm) >>> 0;
  if (a % 4 !== 0 || a / 4 >= o.m.mem.length) {
    throw o.fault(`lane ${l}: ${o.i.name} at 0x${a.toString(16)} is outside card memory or misaligned`);
  }
  return a;
}

function touched({ mem }: OpState, addrs: number[]): GpuMemTouch | undefined {
  const [head] = addrs;
  if (head === undefined) {
    return undefined;
  }
  const first = Math.max(0, Math.min((head >>> 2) - (GPU_AROUND >> 1), mem.length - GPU_AROUND));
  return {
    addrs: [...addrs],
    data: [...Int32Array.from(addrs, (a) => mem[a >>> 2] ?? 0)],
    at: first * 4,
    around: [...mem.subarray(first, first + GPU_AROUND)],
  };
}

/** A vld or vst: each active lane in turn moves its word. */
const access =
  (move: (o: Op, l: number, word: number) => void): Run =>
  (o) => {
    const addrs: number[] = [];
    for (const l of activeLanes(o)) {
      const a = addressOf(o, l);
      addrs.push(a);
      move(o, l, a >>> 2);
    }
    return { addrs, touch: touched(o.m, addrs) };
  };

const vld = access((o, l, word) => {
  register(o, o.i.rd)[l] = o.m.mem[word] ?? 0;
});

const vst = access((o, l, word) => {
  o.m.mem[word] = (register(o, o.i.rs2)[l] ?? 0) >>> 0;
});

const emptyStack = (o: Op): Error => o.fault(`${o.i.name} with an empty mask stack`);

const mpush: Run = ({ m, mask, fault }) => {
  if (m.stack.length >= isa.GPU_MASK_DEPTH) {
    throw fault('mask stack overflow');
  }
  m.stack.push(mask);
  return {};
};

const mpop: Run = (o) => {
  const t = o.m.stack.pop();
  if (t === undefined) {
    throw emptyStack(o);
  }
  o.m.mask = t;
  return {};
};

const melse: Run = (o) => {
  const t = o.m.stack.at(-1);
  if (t === undefined) {
    throw emptyStack(o);
  }
  o.m.mask = (t & ~o.mask & o.m.all) >>> 0;
  return {};
};

const add: Fn = (a, b) => a + b;
const and: Fn = (a, b) => a & b;

const OPS: Record<string, Run> = {
  vadd: withRegister(add),
  vsub: withRegister((a, b) => a - b),
  vand: withRegister(and),
  vor: withRegister((a, b) => a | b),
  vxor: withRegister((a, b) => a ^ b),
  vsll: withRegister((a, b) => a << (b & 31)),
  vsrl: withRegister((a, b) => a >>> (b & 31)),
  vsra: withRegister((a, b) => a >> (b & 31)),
  vslt: withRegister((a, b) => (a < b ? 1 : 0)),
  vmul: withRegister((a, b) => Math.imul(a, b)),
  vmin: withRegister((a, b) => Math.min(a, b)),
  vmax: withRegister((a, b) => Math.max(a, b)),
  vaddi: withImmediate(add),
  vandi: withImmediate(and),
  vslli: withImmediate((a, b) => a << b),
  vsrli: withImmediate((a, b) => a >>> b),
  vsrai: withImmediate((a, b) => a >> b),
  vli: (o) => write(o, () => o.i.imm),
  lane: (o) => write(o, (l) => l + o.m.laneBase),
  vld,
  vst,
  mseteq: compare((a, b) => a === b),
  msetne: compare((a, b) => a !== b),
  msetlt: compare((a, b) => a < b),
  msetge: compare((a, b) => a >= b),
  mpush,
  mpop,
  melse,
  bar: () => ({}),
  bany: ({ m, i, mask }) => (mask === 0 ? {} : { next: m.pc + i.imm }),
  jmp: ({ m, i }) => ({ next: m.pc + i.imm }),
  halt: ({ m }) => {
    m.halted = true;
    return { next: m.pc };
  },
};

/** Runs one decoded instruction on the machine. */
export const runOp = (o: Op): OpResult => OPS[o.i.name]?.(o) ?? {};
