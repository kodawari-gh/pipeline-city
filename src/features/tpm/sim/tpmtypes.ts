// The shapes of the TPM module (tpm.ts) and the word hash it measures with.

export interface TpmConfig {
  /** Module ticks per word measured. */
  measureTicks: number;
  /** Module ticks an attestation takes inside the module. */
  attestTicks: number;
  /** Extra CPU cycles per RAM access in protected mode. */
  surcharge: number;
}

/** The word hash of the checksum kernel (h = h * 33 ^ w, from 5381). */
export function wordHash(words: Iterable<number>): number {
  let h = 5381;
  for (const w of words) {
    h = (h + (h << 5)) ^ w;
  }
  return h >>> 0;
}

export type TpmPhase = 'idle' | 'in' | 'work' | 'out';

/** Commands kept in the log the board view replays. */
export const TPM_LOG = 8;
/** Sealed values the view lists. */
export const TPM_KEYS_SHOWN = 8;

/** One finished (or refused) command, for the view. `ticks` is the module's work time (0 when it was refused at the door). */
export interface TpmLogEntry {
  seq: number;
  cmd: number;
  arg0: number;
  arg1: number;
  result: number;
  fault: number;
  ticks: number;
}

/** What the module shows from the outside (docs/ACCEL.md "TPM"): where a command is, the registers, protected mode, the sealed values and the last commands. */
export interface TpmView {
  phase: TpmPhase;
  cmd: number;
  arg0: number;
  arg1: number;
  result: number;
  fault: number;
  busy: boolean;
  error: boolean;
  done: boolean;
  /** Ticks left in this phase of the command and how long the phase is. */
  wait: number;
  span: number;
  /** Protected mode: the RAM byte range [lo, hi) the job may touch, or null. */
  range: { lo: number; hi: number } | null;
  /** Words hashed so far and the running hash, while a `measure` is in its work phase (else 0). */
  hashed: number;
  partial: number;
  /** The sealed values, oldest first (at most TPM_KEYS_SHOWN). */
  sealed: { handle: number; value: number }[];
  /** The last commands, oldest first. */
  log: TpmLogEntry[];
  commands: number;
  measuredWords: number;
  guardedAccesses: number;
  lastViolation: number;
  measureTicks: number;
  attestTicks: number;
  surcharge: number;
  /** The RAM the guard's ruler stands for, in bytes. */
  ramBytes: number;
}
