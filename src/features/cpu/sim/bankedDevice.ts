// Per-core device banks behind one address.

import { must } from './must';
import type { Bus } from '@/core/sim/hw/bus';
import type { Device } from '@/core/sim/hw/device';

/** A device with one bank per core at the same address: an access goes to the bank of the core the bus is serving (`bus.core`). */
export class BankedDevice implements Device {
  readonly base: number;
  readonly size: number;
  constructor(
    readonly name: string,
    private readonly banks: Device[],
    private readonly bus: Bus,
  ) {
    const first = must(banks[0], 'device bank');
    this.base = first.base;
    this.size = first.size;
  }
  read(addr: number): number {
    return this.bank().read(addr);
  }
  write(addr: number, val: number): void {
    this.bank().write(addr, val);
  }
  // oxlint-disable-next-line eslint/class-methods-use-this, eslint/no-empty-function -- `Device` requires it; the banks are not clocked through this wrapper
  tick(): void {}
  private bank(): Device {
    return must(this.banks[this.bus.core], 'device bank');
  }
}
