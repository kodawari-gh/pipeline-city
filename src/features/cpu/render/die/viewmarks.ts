// When things last happened on the die (see dieview.ts), in game ms: the flashes of the blocks and cells fade from these clocks.

export class Marks {
  /** The last write and read of each register. */
  regWrite: number[] = [];
  regRead: number[] = [];
  /** The replay clock of the last hit or fill of each cache slot and predictor entry. */
  readonly slot = new Map<string, number>();
  /** What each TLB entry last did (0 hit, 1 filled by a walk). */
  readonly tlbKind = new Map<number, number>();
  /** When the interrupt controller, the address space and the units' registers last did something. */
  readonly sys = new Map<string, number>();
  /** The last miss, result, flush and clock beat of the whole core. */
  readonly flash = { miss: -1e9, result: -1e9, flush: -1e9, clock: -1e9 };

  /** A new plan: nothing has happened on it (the block flashes keep their clocks). */
  reset(): void {
    this.regWrite = [];
    this.regRead = [];
    this.slot.clear();
    this.sys.clear();
    this.tlbKind.clear();
  }
}
