// Memory management unit (docs/VM.md): the MMU a CPU may have, with its TLB. While it is on, the CPU's instruction fetches and its loads and stores
// use virtual addresses: a 20-bit space (1 MiB) of 256-byte pages, translated through a two-level page table the OS keeps in RAM. Addresses from
// 0x4000_0000 up are devices and are never translated. A translation missing from the TLB is a table walk: two RAM reads, paid by the engine through its
// L2 and DRAM. A translation that cannot be made, or an access the page does not allow, is a page fault: the engine takes it precisely (the faulting
// instruction has done nothing, everything older has finished, everything younger is gone), the MMU leaves translation off for the OS, and `iret`
// goes back to the faulting instruction with translation on again.
//
//   virtual address: [ level 1 index (6) | level 2 index (6) | offset (8) ]
//   table entry:     bit 0 valid, bit 1 write, bit 2 execute, bits 8.. the frame (the physical address of the page or of the next table >> 8)
//
// A CPU without an MMU has `tlbEntries` 0: the unit is on the bus but cannot be switched on.

import { MMU_BASE, MMU_REG, MMU_SIZE, DEVICE_BASE, PteBit, VmFault } from '@/core/sim/memmap';
import type { Device } from '@/core/sim/hw/device';
import { leWord } from './leword';

const VA_BITS = 20;

export class Mmu implements Device {
  readonly name = 'mmu';
  readonly base = MMU_BASE;
  readonly size = MMU_SIZE;

  /** TLB entries (0: this CPU has no MMU). Set when the CPU is installed. */
  tlbEntries = 0;
  /** Translation is on (the OS switches it on to run a program; a trap or an interrupt switches it off). */
  enabled = false;
  /** Told when the page table register is written (a new address space). */
  onSpace?: (table: number) => void;
  /** Translation was on when the CPU last entered the OS: `iret` turns it back on. */
  private saved = false;
  /** Physical address of the level 1 table. */
  table = 0;
  /** Where the CPU goes on a page fault. */
  vector = 0;
  cause = 0;
  faultAddr = 0;
  /** Faults taken, TLB hits and misses since power-on. */
  faults = 0;
  hits = 0;
  misses = 0;

  // TLB: virtual page number, the entry's flags, frame, last use.
  private tVpn: Int32Array = new Int32Array(0);
  private tFlags: Uint8Array = new Uint8Array(0);
  private tFrame: Int32Array = new Int32Array(0);
  private tUsed: Float64Array = new Float64Array(0);
  private useClock = 0;

  /** Results of the last `lookup`: the physical address, whether the TLB had it, the table reads the walk needed (physical addresses), and the slot the entry sits in. */
  pa = 0;
  hit = false;
  walkN = 0;
  readonly walkAt = [0, 0];
  slot = -1;

  constructor(private readonly ram: Uint8Array) {}

  configure(tlbEntries: number): void {
    if (tlbEntries === this.tlbEntries && this.tVpn.length === tlbEntries) {
      return;
    }
    this.tlbEntries = tlbEntries;
    this.tVpn = new Int32Array(tlbEntries).fill(-1);
    this.tFlags = new Uint8Array(tlbEntries);
    this.tFrame = new Int32Array(tlbEntries);
    this.tUsed = new Float64Array(tlbEntries);
    if (tlbEntries === 0) {
      this.enabled = false;
    }
  }

  reset(): void {
    this.enabled = false;
    this.saved = false;
    this.table = 0;
    this.vector = 0;
    this.cause = 0;
    this.faultAddr = 0;
    this.faults = 0;
    this.hits = 0;
    this.misses = 0;
    this.flush();
  }

  flush(): void {
    this.tVpn.fill(-1);
    this.useClock = 0;
  }

  /** The TLB as the die shows it: the virtual page and the frame of every entry (-1: empty). */
  dump(): { vpn: number[]; frame: number[] } {
    return { vpn: [...this.tVpn], frame: Array.from(this.tFrame, (f, i) => ((this.tVpn[i] ?? -1) < 0 ? -1 : f)) };
  }

  /** Entering the OS (a trap or an interrupt): translation off, remembered. */
  enterKernel(): void {
    if (this.enabled) {
      this.saved = true;
      this.enabled = false;
    }
  }

  /** `iret`: back to the program, with translation on if it was. */
  leaveKernel(): void {
    if (this.saved && this.tlbEntries > 0) {
      this.enabled = true;
    }
    this.saved = false;
  }

  private word(pa: number): number {
    const r = this.ram;
    return pa + 4 <= r.length ? leWord(r, pa) : 0;
  }

  /**
   * Translate virtual address `va` for a read (write = false), a write, or an instruction fetch (exec). Returns 0 and sets `pa`, or a `VmFault` code.
   * Addresses at or above DEVICE_BASE pass unchanged. The TLB changes only on a successful walk; the walk's table reads are in `walkAt` (`walkN` of them).
   */
  lookup(va: number, write: boolean, exec: boolean): number {
    this.hit = true;
    this.walkN = 0;
    this.slot = -1;
    if (va >= DEVICE_BASE) {
      if (exec) {
        return VmFault.Exec; // device space holds no code: a wild jump there is the job's fault, not the machine's
      }
      this.pa = va;
      return 0;
    }
    if (va >>> VA_BITS !== 0) {
      return VmFault.Range;
    }
    const vpn = va >>> 8;
    const entry = this.tlbEntry(vpn) ?? this.walk(va);
    if (!entry) {
      return VmFault.NotPresent;
    }
    const { flags, frame } = entry;
    if (write && !(flags & PteBit.Write)) {
      return VmFault.Write;
    }
    if (exec && !(flags & PteBit.Exec)) {
      return VmFault.Exec;
    }
    this.pa = (frame * 256 + (va & 255)) >>> 0;
    return 0;
  }

  /** The TLB's entry for page `vpn`, marked used, or null on a miss. */
  private tlbEntry(vpn: number): { flags: number; frame: number } | null {
    for (let i = 0; i < this.tlbEntries; i++) {
      if (this.tVpn[i] === vpn) {
        this.slot = i;
        this.tUsed[i] = ++this.useClock;
        return { flags: this.tFlags[i] ?? 0, frame: this.tFrame[i] ?? 0 };
      }
    }
    return null;
  }

  /** The two-level table walk after a miss: fills the TLB, or null if the page is not present. */
  private walk(va: number): { flags: number; frame: number } | null {
    this.hit = false;
    const l1 = (this.table + ((va >>> 14) & 63) * 4) >>> 0;
    this.walkAt[0] = l1;
    this.walkN = 1;
    const e1 = this.word(l1);
    if (!(e1 & PteBit.Valid)) {
      return null;
    }
    const l2 = ((e1 >>> 8) * 256 + ((va >>> 8) & 63) * 4) >>> 0;
    this.walkAt[1] = l2;
    this.walkN = 2;
    const e2 = this.word(l2);
    if (!(e2 & PteBit.Valid)) {
      return null;
    }
    const entry = { flags: e2 & 0xff, frame: e2 >>> 8 };
    this.fill(va >>> 8, entry.flags, entry.frame);
    return entry;
  }

  /** Fill an empty entry, else the least recently used. */
  private fill(vpn: number, flags: number, frame: number): void {
    if (this.tlbEntries === 0) {
      return;
    }
    const v = this.victim();
    this.tVpn[v] = vpn;
    this.tFlags[v] = flags;
    this.tFrame[v] = frame;
    this.tUsed[v] = ++this.useClock;
    this.slot = v;
  }

  private victim(): number {
    let v = 0,
      best = Infinity;
    for (let i = 0; i < this.tlbEntries; i++) {
      if ((this.tVpn[i] ?? -1) < 0) {
        return i;
      }
      const used = this.tUsed[i] ?? 0;
      if (used < best) {
        best = used;
        v = i;
      }
    }
    return v;
  }

  /** A translation without side effects (the die and the game read it): the physical address of `va`, or -1. */
  peek(va: number): number {
    if (va >= DEVICE_BASE) {
      return va;
    }
    if (va >>> VA_BITS !== 0) {
      return -1;
    }
    const e1 = this.word((this.table + ((va >>> 14) & 63) * 4) >>> 0);
    if (!(e1 & PteBit.Valid)) {
      return -1;
    }
    const e2 = this.word(((e1 >>> 8) * 256 + ((va >>> 8) & 63) * 4) >>> 0);
    return e2 & PteBit.Valid ? ((e2 >>> 8) * 256 + (va & 255)) >>> 0 : -1;
  }

  /** A fault is taken: record it for the OS. */
  recordFault(cause: number, va: number): void {
    this.cause = cause;
    this.faultAddr = va >>> 0;
    this.faults++;
  }

  private reg(off: number): number {
    const values: Partial<Record<number, number>> = {
      [MMU_REG.STATUS]: (this.tlbEntries > 0 ? 1 : 0) | (this.enabled ? 2 : 0),
      [MMU_REG.TABLE]: this.table,
      [MMU_REG.VECTOR]: this.vector,
      [MMU_REG.FAULT_ADDR]: this.faultAddr,
      [MMU_REG.FAULT_CAUSE]: this.cause,
      [MMU_REG.TLB_ENTRIES]: this.tlbEntries,
      [MMU_REG.FAULTS]: this.faults,
    };
    return values[off] ?? 0;
  }

  read(off: number): number {
    return (this.reg(off & ~3) >>> (8 * (off & 3))) & 0xff;
  }

  private readonly bytes = new Map<number, number>();

  write(off: number, val: number): void {
    // a word register is written one byte at a time, low byte first: apply it on the last
    const reg = off & ~3,
      k = off & 3;
    const next = (((this.bytes.get(reg) ?? 0) & ~(0xff << (8 * k))) | ((val & 0xff) << (8 * k))) >>> 0;
    this.bytes.set(reg, next);
    if (k !== 3) {
      return;
    }
    this.bytes.delete(reg);
    switch (reg) {
      case MMU_REG.CONTROL: {
        // bit 0: translation on (ignored without an MMU); bit 1: flush the TLB
        if (this.tlbEntries > 0) {
          this.enabled = (next & 1) !== 0;
          if (this.saved) {
            this.saved = this.enabled;
          }
        }
        if (next & 2) {
          this.flush();
        }
        break;
      }
      case MMU_REG.TABLE: {
        this.table = next;
        this.flush();
        this.onSpace?.(next);
        break; // a new address space: nothing translated before holds
      }
      case MMU_REG.VECTOR: {
        this.vector = next;
        break;
      }
      default: {
        break; // the other registers are read-only
      }
    }
  }

  // oxlint-disable-next-line class-methods-use-this, no-empty-function -- the Device interface needs tick; the MMU has no clocked work
  tick(): void {}
}
