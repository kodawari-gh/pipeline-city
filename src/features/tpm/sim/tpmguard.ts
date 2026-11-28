import { must } from '../../cpu/sim/must';
import type { Bus } from '@/core/sim/hw/bus';

// Protected mode of the TPM (tpm.ts): the RAM range a job may touch, enforced on the bus.

/** A RAM byte range [lo, hi). */
export interface TpmRange {
  lo: number;
  hi: number;
}

/** The base of the module: the module says what an access inside the range costs and what a refused one does. */
export abstract class TpmGuard {
  private range: TpmRange | null = null;
  private violated = false;
  /** Paged space: the physical frame numbers the virtual `range` maps to (null: the range is physical). */
  private frames: Set<number> | null = null;
  /** The RAM address of the last refused access (for the tests and the log). */
  lastViolation = -1;
  /** Accesses inside the protected range since power-on. */
  guardedAccesses = 0;

  constructor(protected readonly bus: Bus | null) {}

  /** Extra CPU cycles per RAM access in protected mode. */
  protected abstract surcharge(): number;
  /** An access was refused. */
  protected abstract deny(): void;

  get isProtected(): boolean {
    return this.range !== null;
  }

  /** A copy of the guarded range, or null. */
  protected guardedRange(): TpmRange | null {
    return this.range ? { ...this.range } : null;
  }

  /** Guard `range` for the address space and core that asked; `watch` puts the check on the bus. */
  protected enterProtected(
    range: TpmRange,
    { space, core, watch }: { space: number; core: number; watch: boolean },
  ): void {
    this.range = range;
    this.frames = null;
    if (space !== -1 && this.bus?.translate) {
      this.resolve(core);
    }
    if (watch && this.bus) {
      this.bus.guardSpace = space;
      this.bus.guard = this.guard;
    }
  }

  protected leaveProtected(): void {
    this.range = null;
    this.frames = null;
    if (this.bus?.guard === this.guard) {
      this.bus.guard = null;
    }
  }

  /** Forget a violation and leave protected mode. */
  protected resetGuard(): void {
    this.violated = false;
    this.leaveProtected();
  }

  /** True once if protected mode refused an access since the last call: the job must die. */
  takeViolation(): boolean {
    const v = this.violated;
    this.violated = false;
    return v;
  }

  private readonly guard = (addr: number): number => {
    const r = this.range;
    if (!r) {
      return 0;
    }
    // paged: the range is virtual, so test the frame; on a miss look again once, a page may have been mapped since Protect
    // (the access comes from the guarded space, so the core serving it has the job's table)
    const inside = this.frames
      ? this.frames.has(addr >>> 8) || this.resolve(must(this.bus, 'bus').core).has(addr >>> 8)
      : addr >= r.lo && addr < r.hi;
    if (inside) {
      this.guardedAccesses++;
      return this.surcharge();
    }
    this.violated = true;
    this.lastViolation = addr;
    this.deny();
    return -1;
  };

  /** Resolve the virtual range page by page through `core`'s table into the physical frames it covers (unmapped pages are skipped), and keep the set. Page granular. */
  private resolve(core: number): Set<number> {
    const r = must(this.range, 'guarded range'),
      frames = new Set<number>();
    for (let va = r.lo & ~255; va < r.hi; va += 256) {
      const pa = must(this.bus, 'bus').translate?.(core, va) ?? -1;
      if (pa >= 0) {
        frames.add(pa >>> 8);
      }
    }
    this.frames = frames;
    return frames;
  }
}
