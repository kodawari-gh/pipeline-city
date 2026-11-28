// The blocks an instruction visits on the die, by its class and the engine's stage codes (see diemotion.ts).

import type { Block, CpuPlan } from '../core/cpuplan';
import type { Instr, OpClass, Placed } from './motiontypes';

export function opClass(op: string): OpClass {
  if (op === 'mul') {
    return 'mul';
  }
  if (op === 'lw' || op === 'lb' || op === 'lbu') {
    return 'ld';
  }
  if (op === 'sw' || op === 'sb') {
    return 'st';
  }
  if (op === 'jal' || op === 'jalr' || op.startsWith('b')) {
    return 'br';
  }
  if (op === 'ecall' || op === 'iret') {
    return 'sys';
  }
  return 'alu';
}

const placed = (block: Block | undefined, visible = true): Placed | null => (block ? { block, visible } : null);

/** The in-order stage codes: the stage frame each is in and the kind of block inside it. */
const FRAMES = new Map<string, [number, string]>([
  ['F', [0, 'fetch']],
  ['D', [1, 'decode']],
  ['X', [2, 'alu']],
  ['M', [3, 'lsu']],
  ['W', [4, 'wb']],
]);

/** The unit of the out-of-order die that runs an instruction of class `cls`. */
export function execUnit(cls: OpClass, id: number): 'MUL' | 'LSU' | 'ALU0' | 'ALU1' {
  if (cls === 'mul') {
    return 'MUL';
  }
  if (cls === 'ld' || cls === 'st') {
    return 'LSU';
  }
  return id % 2 === 0 ? 'ALU0' : 'ALU1';
}

/** The blocks an instruction visits, by the engine's stage codes. */
export class Hosts {
  private readonly byId: Map<string, Block>;
  private readonly frames = new Map<number, Block>();
  readonly ooo: boolean;

  constructor(readonly plan: CpuPlan) {
    this.byId = new Map(plan.blocks.map((b) => [b.id, b]));
    this.ooo = plan.arch === 'ooo';
    for (const b of plan.blocks) {
      // of a multicore die, the frames of the first core
      if (b.kind === 'stage' && b.stage !== undefined && (b.core ?? 0) === 0) {
        this.frames.set(b.stage, b);
      }
    }
  }

  private inFrame(stage: number, kind: string, lane: number): Block | undefined {
    const f = this.frames.get(stage);
    if (!f) {
      return undefined;
    }
    const in_ = this.plan.blocks.filter((b) => b.parent === f.id && b.kind === kind);
    return in_.find((b) => b.lane === lane) ?? in_[0];
  }

  private first(kind: string, pred: (b: Block) => boolean = () => true): Block | undefined {
    return this.plan.blocks.find((b) => b.kind === kind && pred(b));
  }

  private oooHost(ch: string, lane: number, { op, id }: Instr): Placed | null {
    switch (ch) {
      case 'F': {
        return placed(this.byId.get('fetch'));
      }
      case 'D': {
        const own = this.plan.blocks.find((x) => x.kind === 'decode' && (x.lane ?? 0) === lane);
        return placed(own ?? this.first('decode'));
      }
      case 'S': {
        return placed(this.first('sched'), false);
      }
      case 'X': {
        const unit = execUnit(opClass(op), id);
        return placed(this.plan.blocks.find((x) => x.unit === unit));
      }
      case 'R': {
        return placed(this.first('rob'), false);
      }
      case 'C': {
        return placed(this.first('regfile'));
      }
      default: {
        return null;
      }
    }
  }

  /** The block for stage code `ch` (F D X M W S R C) of an instruction in `lane`; null if the die has no such place. */
  host(ch: string, lane: number, instr: Instr): Placed | null {
    if (this.ooo) {
      return this.oooHost(ch, lane, instr);
    }
    const frame = FRAMES.get(ch);
    return frame ? placed(this.inFrame(frame[0], frame[1], lane)) : null;
  }

  /** Where a chip goes when its instruction is done: the register file. */
  get exit(): Block | undefined {
    return this.first('regfile');
  }
}
