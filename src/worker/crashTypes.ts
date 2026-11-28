// The shape of a crash report. `crash.ts` builds it.

import type { GameEvent } from './game/types';
import type { SaveV1 } from './protocol';

export interface CrashCore {
  core: number;
  /** The next instruction the engine fetches, or null when the engine has none. */
  pc: number | null;
  /** The physical address the pc translates to now (translation on), or null. A pc in the kernel that does not map to itself is a stale or wrong table. */
  pcPa: number | null;
  regs: number[];
  epc: number;
  cause: number;
  vector: number;
  mask: number;
  pending: number;
  timerInterval: number;
  mpu: boolean;
  mmu: boolean;
  mmuTable: number;
}

export interface CrashWindow {
  label: string;
  base: number;
  /** Hex words, eight to a line, each line starting with its address. */
  hex: string;
}

export interface CrashReport {
  version: 1;
  /** One sentence a player can read: what failed and where. */
  headline: string;
  /** The whole report as text for a bug report (no save, no register dump beyond the cores'). */
  text: string;
  error: { name: string; message: string; stack?: string };
  /** Wall-clock time of the crash (ISO). */
  at: string;
  tick: number;
  phase: string;
  cycles: number;
  /** The address the error names, or core 0's pc, and what lives there. */
  fault: { pc: number | null; where: string };
  /** The core the machine was stepping when it threw (the one that faulted). */
  faultCore: number;
  /** The TPM's protected mode: when on, the range it guards and the address space (page table, -1 = physical) it guards it for. */
  tpm: {
    protected: boolean;
    range: { lo: number; hi: number } | null;
    space: number;
    guardedAccesses: number;
    lastViolation: number;
  } | null;
  os: { id: string; name: string; tier: number } | null;
  /** The machine's core bookkeeping: `busCore` outside `0..cores-1` is a stale index left by a CPU swap or a core-count change. */
  machine: { cores: number; hardwareCores: number; busCore: number; engines: string[] } | null;
  /** The installed parts, as `slot: spec`. */
  parts: string[];
  cores: CrashCore[];
  /** The kernel's job table: slot, state, key id. */
  jobs: { slot: number; state: number; key: number }[];
  /** Where the keys are: the plugged one, the spool and the tray. */
  keys: { plugged: number | null; spool: number[]; tray: number };
  regions: { name: string; lo: number; hi: number }[];
  windows: CrashWindow[];
  events: GameEvent[];
  /** The game as saved right after the crash: load it to replay (the state is mid-tick, so it can differ from the last autosave). */
  save?: SaveV1;
}
