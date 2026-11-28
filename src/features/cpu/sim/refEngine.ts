// Placeholder engine: the reference interpreter at one instruction per CPU tick, going through the Machine bus.

import { BusMemory } from './busMemory';
import { must } from './must';
import { RefCpu } from './ref/ref';
import type { Core } from './core';
import type { Engine } from '@/core/sim/engine';
import type { Machine } from '@/core/sim/machine';

export class RefEngine implements Engine {
  private cpu: RefCpu | null = null;

  reset(machine: Machine, program: Uint32Array, core: Core = must(machine.cores[0], 'core 0')): void {
    machine.loadProgram(program, core);
    const cpu = new RefCpu(new BusMemory(machine));
    // Share the core's register file (readonly is TS-only).
    (cpu as { regs: Int32Array }).regs = core.regs;
    cpu.pc = core.entry;
    cpu.intc = core.intc;
    this.cpu = cpu;
  }

  step(): void {
    this.cpu?.step();
  }

  /** Between instructions all the time: an interrupt is taken at once. */
  readonly drained = true;
  // oxlint-disable-next-line eslint/class-methods-use-this, eslint/no-empty-function -- an `Engine` that takes interrupts has it; there is no fetch to hold
  holdFetch(_on: boolean): void {}
  redirect(pc: number): void {
    if (this.cpu) {
      this.cpu.pc = pc >>> 0;
    }
  }

  get halted(): boolean {
    return this.cpu?.halted ?? true;
  }
  get pc(): number {
    return this.cpu?.pc ?? 0;
  }
  get cycle(): number {
    return this.cpu?.steps ?? 0;
  }
}
