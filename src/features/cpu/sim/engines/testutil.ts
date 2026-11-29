// Test-only helpers shared by the engine tests.

import { assemble } from '../asm';
import { disassemble } from '../isa';
import { Machine } from '@/core/sim';
import { RefCpu } from '../ref';
import * as engines from '.';
import type { EngineSettings, PipelineEngine } from './contract';
import { DATA_BASE, DATA_SIZE } from './testgen';
import { Prng } from '@/core/sim/prng';
import type * as ooo from './ooo';

export interface Config {
  name: string;
  make: (extra?: engines.InOrderSettings) => PipelineEngine;
}

export const CONFIGS: Config[] = [
  { name: 'unpipelined', make: (x) => new engines.UnpipelinedEngine(x) },
  {
    name: 'inorder fwd shared=off',
    make: (x) => new engines.InOrderEngine({ forwarding: true, sharedPort: false, ...x }),
  },
  {
    name: 'inorder fwd shared=on',
    make: (x) => new engines.InOrderEngine({ forwarding: true, sharedPort: true, ...x }),
  },
  {
    name: 'inorder nofwd shared=off',
    make: (x) => new engines.InOrderEngine({ forwarding: false, sharedPort: false, ...x }),
  },
  {
    name: 'inorder nofwd shared=on',
    make: (x) => new engines.InOrderEngine({ forwarding: false, sharedPort: true, ...x }),
  },
];

const COMPARE_BYTES = DATA_BASE + DATA_SIZE;

export interface Outcome {
  regs: number[];
  mem: Uint8Array;
  cycles: number;
  counters: number[];
}

export function runRef(src: string, data?: Uint8Array): Outcome {
  const cpu = new RefCpu();
  cpu.load(assemble(src).program);
  if (data) {
    for (const [i, b] of data.entries()) {
      cpu.mem.store8(DATA_BASE + i, b);
    }
  }
  cpu.run(1_000_000);
  return { regs: [...cpu.regs], mem: cpu.mem.ram.bytes.slice(0, COMPARE_BYTES), cycles: cpu.steps, counters: [] };
}

interface Chaos {
  seed: number;
  /** Per-cycle probability of a cache invalidation / predictor flip. */
  p: number;
}

export interface RunOptions {
  data?: Uint8Array | undefined;
  chaos?: Chaos | undefined;
  maxCycles?: number;
}

export function runEngine(engine: PipelineEngine, src: string, opts: RunOptions = {}): Outcome & { machine: Machine } {
  const { data, chaos, maxCycles = 500_000 } = opts;
  const machine = new Machine();
  machine.attach(engine, assemble(src).program);
  if (data) {
    for (const [i, b] of data.entries()) {
      machine.ram[DATA_BASE + i] = b;
    }
  }
  const r = chaos ? new Prng(chaos.seed) : null;
  while (!engine.halted) {
    if (engine.cycle >= maxCycles) {
      throw new Error('did not halt');
    }
    if (r && chaos) {
      if (r.next() < chaos.p) {
        engine.invalidateCache();
      }
      if (r.next() < chaos.p) {
        engine.flipPredictor(r.next() < 0.5 ? undefined : 4 * r.nextInt(64));
      }
    }
    engine.step();
  }
  return {
    machine,
    regs: [...machine.regs],
    mem: machine.ram.slice(0, COMPARE_BYTES),
    cycles: engine.cycle,
    counters: [...engine.view.counters],
  };
}

export function firstMemDiff(a: Uint8Array, b: Uint8Array): number {
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) {
      return i;
    }
  }
  return -1;
}

/** One instruction's line of the chart: its text and the stage letter of every cycle it was in. */
interface ChartRow {
  info: string;
  cells: string[];
}

/** Add what the timeline holds for the current cycle to the chart. */
function sample(view: engines.EngineView, cycle: number, rows: Map<number, ChartRow>): void {
  const t = view.timeline;
  for (let r = 0; r < t.rows; r++) {
    const id = t.id[r] ?? -1;
    if (id < 0) {
      continue;
    }
    let row = rows.get(id);
    if (!row) {
      const pc = (t.pc[r] ?? 0).toString(16).padStart(2, '0');
      row = { info: `${pc} ${disassemble(t.word[r] ?? 0)}`, cells: [] };
      rows.set(id, row);
    }
    const code = t.codes[r * t.cols + (cycle % t.cols)] ?? 0;
    row.cells[cycle - 1] = code === 0 ? '.' : (engines.STAGE_CODE_CHARS[code] ?? '.');
  }
}

/** Run to halt and render the per-cycle stage chart read back from the timeline ring buffer. */
export function chart(engine: PipelineEngine, src: string, summary?: (counters: Float64Array) => string): string {
  const machine = new Machine();
  machine.attach(engine, assemble(src).program);
  const v: engines.EngineView = engine.view;
  const rows = new Map<number, ChartRow>();
  while (!engine.halted && engine.cycle < 2000) {
    engine.step();
    sample(v, engine.cycle, rows);
  }
  const n = engine.cycle;
  const w = Math.max(...[...rows.values()].map((r) => r.info.length));
  const lines: string[] = [];
  for (const [, row] of [...rows].toSorted(([a], [b]) => a - b)) {
    let s = '';
    for (let i = 0; i < n; i++) {
      s += row.cells[i] ?? '.';
    }
    lines.push(`${row.info.padEnd(w)} |${s}`);
  }
  const c = v.counters;
  if (summary) {
    lines.push(summary(c));
  } else {
    lines.push(
      `cycles=${c[0]} retired=${c[1]} load=${c[2]} data=${c[3]} flush=${c[4]} struct=${c[5]} cache=${c[6]} flushes=${c[7]} hits=${c[11]} misses=${c[12]}`,
    );
  }
  return `\n${lines.join('\n')}\n`;
}

// ---- Wide engines (inorder2, ooo) ----

export interface WideConfig {
  name: string;
  make: (extra?: EngineSettings) => PipelineEngine;
}

const OOO_SIZES: Record<string, ooo.OooSettings> = {
  default: {},
  tiny: { robSize: 2, schedSize: 1, fetchQueue: 2 },
  small: { robSize: 4, schedSize: 3, fetchQueue: 2 },
  mid: { robSize: 16, schedSize: 8, fetchQueue: 6 },
  big: { robSize: 32, schedSize: 16, fetchQueue: 8 },
  wide4: { robSize: 16, schedSize: 8, fetchQueue: 8, width: 4, commitWidth: 6 },
  commit4: { robSize: 32, schedSize: 16, fetchQueue: 8, commitWidth: 4 },
  scalar: { robSize: 8, schedSize: 4, fetchQueue: 2, width: 1 },
};

export const WIDE_CONFIGS: WideConfig[] = [
  {
    name: 'inorder2 fwd shared=off',
    make: (x) => new engines.InOrderEngine({ width: 2, forwarding: true, sharedPort: false, ...x }),
  },
  {
    name: 'inorder2 fwd shared=on',
    make: (x) => new engines.InOrderEngine({ width: 2, forwarding: true, sharedPort: true, ...x }),
  },
  {
    name: 'inorder2 nofwd shared=off',
    make: (x) => new engines.InOrderEngine({ width: 2, forwarding: false, sharedPort: false, ...x }),
  },
  {
    name: 'inorder2 nofwd shared=on',
    make: (x) => new engines.InOrderEngine({ width: 2, forwarding: false, sharedPort: true, ...x }),
  },
  { name: 'inorder4', make: (x) => new engines.InOrderEngine({ width: 4, ...x }) },
  ...Object.entries(OOO_SIZES).map(([name, o]) => ({
    name: `ooo ${name}`,
    make: (x?: EngineSettings) => new engines.OooEngine({ ...o, ...x }),
  })),
];

/** Run a program on the engine to halt; returns the machine (regs, ram, display) and the engine. */
export function runProgram(engine: PipelineEngine, program: Uint32Array, opts: RunOptions = {}): Machine {
  const { chaos, maxCycles = 400_000 } = opts;
  const m = new Machine({ ramSize: 1024 * 1024 }); // as much as the reference interpreter has: the big-heap jobs reach 0x10000 up
  m.attach(engine, program);
  const r = chaos ? new Prng(chaos.seed) : null;
  while (!engine.halted) {
    if (engine.cycle >= maxCycles) {
      throw new Error('did not halt');
    }
    if (r && chaos) {
      if (r.next() < chaos.p) {
        engine.invalidateCache();
      }
      if (r.next() < chaos.p) {
        engine.flipPredictor(r.next() < 0.5 ? undefined : 4 * r.nextInt(64));
      }
    }
    engine.step();
  }
  return m;
}
