import { TpmCmd, TpmFault } from '@/core/sim/memmap';
import type { Bus } from '@/core/sim/hw/bus';
import type { Prng } from '@/core/sim/prng';
import { TpmGuard } from './tpmguard';
import { TPM_KEYS_SHOWN, TPM_LOG, wordHash } from './tpmtypes';
import type * as tpmtypes from './tpmtypes';

// The state of the TPM module (tpm.ts): its registers, protected mode, the sealed values, the command log and the view of them.

type TpmConfig = tpmtypes.TpmConfig;

export class TpmCore extends TpmGuard {
  protected cfg: TpmConfig | null = null;
  protected phase: tpmtypes.TpmPhase = 'idle';
  protected wait = 0;
  protected span = 0;
  protected worked = 0;
  protected measured: number[] = [];
  private seq = 0;
  private log: tpmtypes.TpmLogEntry[] = [];
  protected cmd = 0;
  protected arg0 = 0;
  protected arg1 = 0;
  protected result = 0;
  protected fault: number = TpmFault.None;
  protected done = false;
  protected error = false;
  protected readonly sealed = new Map<number, number>();
  /** The address space that wrote the command now running: protected mode guards that one only (`Bus.guardSpace`). */
  protected cmdSpace = -1;
  /** The core that wrote it: its page table resolves the command's virtual addresses. */
  protected cmdCore = 0;
  /** Totals since power-on, for the stats and the tests. */
  commands = 0;
  measuredWords = 0;

  /** `instant`: commands finish at once, with no hop, work time or bus guard (the reference interpreter's fake TPM). */
  // oxlint-disable-next-line eslint/max-params -- the machine, the reference interpreter and the tests build the module positionally
  constructor(
    bus: Bus | null,
    protected readonly ram: Uint8Array,
    protected readonly prng: Prng,
    readonly instant = false,
  ) {
    super(bus);
  }

  protected surcharge(): number {
    return this.cfg?.surcharge ?? 0;
  }

  protected deny(): void {
    this.error = true;
    this.fault = TpmFault.Violation;
  }

  /** Put a module on the header (or take it out with null). */
  configure(cfg: TpmConfig | null): void {
    if (cfg === this.cfg) {
      return;
    }
    const same =
      cfg !== null &&
      this.cfg !== null &&
      cfg.measureTicks === this.cfg.measureTicks &&
      cfg.attestTicks === this.cfg.attestTicks &&
      cfg.surcharge === this.cfg.surcharge;
    if (same) {
      return;
    }
    this.cfg = cfg;
    if (!cfg) {
      this.sealed.clear();
    }
    this.reset();
  }

  /** Power-on reset: no command in flight, protected mode off. Sealed values survive (they live in the module). */
  reset(): void {
    this.phase = 'idle';
    this.wait = 0;
    this.span = 0;
    this.worked = 0;
    this.measured = [];
    this.log = [];
    this.cmd = 0;
    this.arg0 = 0;
    this.arg1 = 0;
    this.result = 0;
    this.fault = TpmFault.None;
    this.done = false;
    this.error = false;
    this.resetGuard();
  }

  /** The module as the board view draws it, or null without a module. */
  view(): tpmtypes.TpmView | null {
    const { cfg } = this;
    if (!cfg) {
      return null;
    }
    const work = this.phase === 'work' && this.cmd === TpmCmd.Measure;
    // the hash so far: the words the module has read at `measureTicks` a word
    const hashed = work
      ? Math.min(this.measured.length, Math.floor((this.span - this.wait) / Math.max(1, cfg.measureTicks)))
      : 0;
    return {
      phase: this.phase,
      cmd: this.cmd,
      arg0: this.arg0,
      arg1: this.arg1,
      result: this.result,
      fault: this.fault,
      busy: this.phase !== 'idle',
      error: this.error,
      done: this.done,
      wait: this.wait,
      span: this.span,
      range: this.guardedRange(),
      hashed,
      partial: hashed > 0 ? wordHash(this.measured.slice(0, hashed)) : 0,
      sealed: [...this.sealed].slice(-TPM_KEYS_SHOWN).map(([handle, value]) => ({ handle, value })),
      log: this.log.map((e) => ({ ...e })),
      commands: this.commands,
      measuredWords: this.measuredWords,
      guardedAccesses: this.guardedAccesses,
      lastViolation: this.lastViolation,
      measureTicks: cfg.measureTicks,
      attestTicks: cfg.attestTicks,
      surcharge: cfg.surcharge,
      ramBytes: this.ram.length,
    };
  }

  protected note(ticks: number, cmd = this.cmd): void {
    this.log.push({
      seq: ++this.seq,
      cmd,
      arg0: this.arg0,
      arg1: this.arg1,
      result: this.result,
      fault: this.fault,
      ticks,
    });
    if (this.log.length > TPM_LOG) {
      this.log.shift();
    }
  }

  get present(): boolean {
    return this.cfg !== null;
  }

  get isBusy(): boolean {
    return this.phase !== 'idle';
  }
}
