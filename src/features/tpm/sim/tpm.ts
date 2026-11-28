// The TPM as a memory-mapped device on the board's header (docs/ACCEL.md "TPM"). A command goes in the registers (ARG0, ARG1, CMD),
// the CPU polls STATUS and reads RESULT. The module is slow on purpose: a command crosses the header in TPM_HOP_TICKS each way, and
// `measure` costs measureTicks per word read through the bus.
//
//   Measure    hash ARG1 words of RAM from ARG0 (the same word hash as the checksum kernel) -> RESULT
//   Attest     a quote: the machine PRNG's next word xor the nonce ARG0 -> RESULT (the PRNG is used for nothing else, so runs stay deterministic)
//   Seal       keep the value ARG1 under the key handle ARG0
//   Unseal     RESULT = the value sealed under ARG0 (FAULT NoSuchKey if none)
//   Protect    protected mode over the RAM byte range [ARG0, ARG0 + 4 * ARG1): any RAM access outside it is refused (reads give 0, writes
//              are dropped) and kills the job (`takeViolation`), and every RAM access inside it costs `surcharge` extra CPU cycles
//   Unprotect  leave protected mode

import {
  TPM_BASE,
  TPM_HOP_TICKS,
  TPM_REG,
  TPM_SEAL_TICKS,
  TPM_SIZE,
  TpmCmd,
  TpmFault,
  TpmStatus,
} from '@/core/sim/memmap';
import type { Rate } from '@/core/sim/hw/clock';
import type { Device } from '@/core/sim/hw/device';
import { must } from '../../cpu/sim/must';
import { TpmCore } from './tpmcore';
import { wordHash } from './tpmtypes';

export { TPM_KEYS_SHOWN, wordHash } from './tpmtypes';
export type { TpmConfig, TpmLogEntry, TpmView } from './tpmtypes';

export class TpmPort extends TpmCore implements Device {
  readonly name = 'tpm';
  readonly base = TPM_BASE;
  readonly size = TPM_SIZE;
  /** Starts stopped; the game runs it on a fixed slow clock while a module is installed. */
  readonly clock: Rate = { mul: 0, div: 1 };

  read(off: number): number {
    return (this.word(off & ~3) >>> (8 * (off & 3))) & 0xff;
  }

  /** The register at the word offset `reg` (0 for one that cannot be read). */
  private word(reg: number): number {
    switch (reg) {
      case TPM_REG.STATUS: {
        return (
          (this.phase === 'idle' ? 0 : TpmStatus.Busy) |
          (this.error ? TpmStatus.Error : 0) |
          (this.cfg ? TpmStatus.Present : 0) |
          (this.done ? TpmStatus.Done : 0) |
          (this.isProtected ? TpmStatus.Protected : 0)
        );
      }
      case TPM_REG.ARG0: {
        return this.arg0;
      }
      case TPM_REG.ARG1: {
        return this.arg1;
      }
      case TPM_REG.RESULT: {
        return this.result;
      }
      case TPM_REG.FAULT: {
        return this.fault;
      }
      default: {
        return 0;
      }
    }
  }

  write(off: number, val: number): void {
    const reg = off & ~3,
      sh = 8 * (off & 3);
    const put = (old: number): number => ((old & ~(0xff << sh)) | ((val & 0xff) << sh)) >>> 0;
    if (reg === TPM_REG.ARG0) {
      this.arg0 = put(this.arg0);
    } else if (reg === TPM_REG.ARG1) {
      this.arg1 = put(this.arg1);
    } else if (reg === TPM_REG.CMD && off === reg) {
      this.start(val & 0xff);
    } // fires on the low byte, after the arguments have landed
  }

  private start(cmd: number): void {
    if (!this.cfg || this.phase !== 'idle' || cmd < TpmCmd.Measure || cmd > TpmCmd.Unprotect) {
      this.refuse(TpmFault.BadCommand, cmd);
      return;
    }
    if (cmd === TpmCmd.Measure || cmd === TpmCmd.Protect) {
      const bytes = this.arg1 * 4;
      if (this.arg0 % 4 !== 0 || this.arg1 === 0 || this.arg0 + bytes > this.ram.length) {
        this.refuse(TpmFault.BadRange, cmd);
        return;
      }
    }
    this.error = false;
    this.done = false;
    this.fault = TpmFault.None;
    this.cmd = cmd;
    this.cmdSpace = this.bus?.space() ?? -1;
    this.cmdCore = this.bus?.core ?? 0;
    this.commands++;
    if (this.instant) {
      this.execute();
      this.done = true;
      return;
    }
    this.phase = 'in';
    this.countDown(TPM_HOP_TICKS);
  }

  /** Start a phase of `ticks` module ticks. */
  private countDown(ticks: number): void {
    this.wait = ticks;
    this.span = ticks;
  }

  private refuse(code: number, cmd: number): void {
    this.error = true;
    this.fault = code;
    if (this.cfg && !this.instant) {
      this.note(0, cmd);
    }
  }

  /** The command's effect. Returns the module ticks it takes. */
  private execute(): number {
    const cfg = must(this.cfg, 'tpm config');
    switch (this.cmd) {
      case TpmCmd.Measure: {
        const words: number[] = [];
        for (let k = 0; k < this.arg1; k++) {
          words.push(this.wordAt(this.arg0 + 4 * k));
        }
        this.result = wordHash(words);
        this.measured = words;
        this.measuredWords += this.arg1;
        return cfg.measureTicks * this.arg1;
      }
      case TpmCmd.Attest: {
        this.result = (this.prng.nextU32() ^ this.arg0) >>> 0;
        return cfg.attestTicks;
      }
      case TpmCmd.Seal: {
        this.sealed.set(this.arg0, this.arg1);
        return TPM_SEAL_TICKS;
      }
      case TpmCmd.Unseal: {
        const v = this.sealed.get(this.arg0);
        if (v === undefined) {
          this.error = true;
          this.fault = TpmFault.NoSuchKey;
        } else {
          this.result = v;
        }
        return TPM_SEAL_TICKS;
      }
      case TpmCmd.Protect: {
        this.enterProtected(
          { lo: this.arg0, hi: this.arg0 + 4 * this.arg1 },
          { space: this.cmdSpace, core: this.cmdCore, watch: !this.instant },
        );
        return 1;
      }
      default: {
        // Unprotect
        this.leaveProtected();
        return 1;
      }
    }
  }

  /** One word of RAM at `addr`: virtual through the command's page table in a paged space (an unmapped word reads 0), else physical. */
  private wordAt(addr: number): number {
    if (this.cmdSpace !== -1 && this.bus?.translate) {
      const pa = this.bus.translate(this.cmdCore, addr);
      return pa < 0 ? 0 : this.physWord(pa);
    }
    return this.physWord(addr);
  }

  private physWord(addr: number): number {
    const byte = (k: number): number => this.ram[addr + k] ?? 0;
    return (byte(0) | (byte(1) << 8) | (byte(2) << 16) | (byte(3) << 24)) >>> 0;
  }

  tick(): void {
    if (this.phase === 'idle' || --this.wait > 0) {
      return;
    }
    if (this.phase === 'in') {
      this.worked = this.execute();
      this.countDown(Math.max(1, this.worked));
      this.phase = 'work';
    } else if (this.phase === 'work') {
      this.phase = 'out';
      this.countDown(TPM_HOP_TICKS);
    } else {
      this.phase = 'idle';
      this.done = true;
      this.countDown(0);
      this.note(this.worked);
    }
  }
}
