// Words for the parts of the secure module the board draws (docs/ACCEL.md "TPM", render/board/tpmlayout.ts): the lid, and the blocks of its die. An id is
// the header slot and the part: `tpm0.regs`. Pure. It imports nothing from logic.ts (logic.ts imports this).

import * as specs from '../../board/sim/specs';
import type { Snapshot } from '@/worker/game/game';
import { TPM_HOP_TICKS, TPM_SEAL_TICKS, TpmCmd } from '@/core/sim/memmap';
import type { Description } from '@/core/ui/regions';

/** What a part's words are made from: the module's live view, its timings and its name, and how hot it is. */
interface Part {
  t: Snapshot['tpm'] | undefined;
  cfg: specs.TpmSpec['tpm'];
  name: string;
  tempC: number | undefined;
}

const ID = /^(?<slot>tpm\d+)\.(?<kind>[a-z]+)$/u;

const hex = (n: number): string => `0x${(n >>> 0).toString(16)}`;
const plural = (n: number): string => (n === 1 ? '' : 's');
const CMD = ['no command', 'measure', 'attest', 'seal', 'unseal', 'protect', 'unprotect'];

/** What the module is doing right now, in words. */
function activity(t: Snapshot['tpm'] | undefined): string {
  if (!t) {
    return 'off';
  }
  return t.phase === 'idle' ? 'idle' : `${CMD[t.cmd] ?? 'command'}, ${t.phase}`;
}

function lid({ t, name, tempC }: Part): Description {
  return {
    title: 'Secure module',
    plain:
      'A small module on the board header that measures and signs what the machine runs. Zoom in and the lid fades away to show its parts. A padlock on the lid is shut while it guards memory.',
    nerd: `${name}${t ? ` | ${activity(t)} | ${t.commands} commands so far` : ''}${tempC === undefined ? '' : ` | ${tempC.toFixed(0)} C`}`,
  };
}

function lpc({ t }: Part): Description {
  return {
    title: 'Header link',
    plain:
      'The slow connection to the chipset through the header pins. A command crosses it on the way in and the answer on the way out, one hop each, and it lights up while that happens. The module is slow on purpose.',
    nerd: `${TPM_HOP_TICKS} module ticks each way${t ? ` | now ${activity(t)}` : ''}`,
  };
}

function regs({ t }: Part): Description {
  const flags = t
    ? [t.busy ? 'busy' : '', t.error ? 'error' : '', t.done ? 'done' : '', t.range ? 'protected' : '']
    : [];
  return {
    title: 'Registers',
    plain:
      'The six words the CPU reads and writes to talk to the module: status, the command, two arguments, the result and the fault. The CPU fills the arguments, writes the command, then polls the status until it is done.',
    nerd: t
      ? `status ${flags.filter((f) => f !== '').join(' ') || 'idle'} | arg0 ${hex(t.arg0)} | arg1 ${hex(t.arg1)} | result ${hex(t.result)} | fault ${t.fault}`
      : 'status, cmd, arg0, arg1, result, fault | word access',
  };
}

function seq({ t }: Part): Description {
  return {
    title: 'Sequencer',
    plain:
      'Runs one command at a time through four states: idle, the command coming in, the work, the answer going out. It refuses a command it does not know, or a range that is not whole words, before any work starts.',
    nerd: t
      ? `${activity(t)}${t.busy ? ` | ${t.span - t.wait} of ${t.span} ticks of this state` : ''} | ${t.commands} command${plural(t.commands)} run since power-on`
      : 'idle, in, work, out | one command at a time',
  };
}

function hash({ t, cfg }: Part): Description {
  return {
    title: 'Hash engine',
    plain:
      'Measures memory: it reads a range of RAM word by word and folds every word into one number, the same hash the checksum programs use. Two programs with the same code give the same number, so the number says what is running. It is slow, so a long range takes a while.',
    nerd: `${cfg ? `${cfg.measureTicks} tick${plural(cfg.measureTicks)} per word` : 'ticks per word by tier'} | h = h * 33 ^ word, from 5381${t ? ` | ${t.measuredWords} words measured since power-on` : ''}`,
  };
}

function quote({ cfg }: Part): Description {
  return {
    title: 'Quote engine',
    plain:
      'Signs a statement that the machine is what it says it is. It takes a fresh random word, mixes in the number the asker gave (the nonce) and runs it through its signing rounds. The better module needs fewer rounds, so it answers sooner.',
    nerd: `${cfg ? `${cfg.attestTicks} ticks` : 'fixed latency'} | quote = random word xor nonce`,
  };
}

function vault({ t }: Part): Description {
  return {
    title: 'Sealed storage',
    plain:
      'A few slots where the module keeps a value under a handle. Seal puts one in, unseal gives it back, and nothing else can read it. The values survive a reset of the machine.',
    nerd: `${TPM_SEAL_TICKS} ticks to seal or unseal | ${t ? `${t.sealed.length} slot${plural(t.sealed.length)} in use` : 'handle and value'} | an unknown handle faults`,
  };
}

function ramport({ t }: Part): Description {
  return {
    title: 'Bus master',
    plain:
      'How the module reaches RAM. To measure, it puts each address on the memory bus and takes the word that comes back, so a measure costs time for every word.',
    nerd: t ? `${t.measuredWords} words read since power-on` : 'one word per read',
  };
}

function guard({ t, cfg }: Part): Description {
  return {
    title: 'Range guard',
    plain:
      'Protected mode: the module is told one stretch of RAM, and any access outside it is refused and kills the job, while every access inside it pays a small encryption cost. The ruler is all of RAM, the red window is the stretch that is allowed, the padlock is shut while the mode is on.',
    nerd: t?.range
      ? `protected ${hex(t.range.lo)} to ${hex(t.range.hi)} | +${t.surcharge} cycles per access | ${t.guardedAccesses} guarded accesses${t.fault === 4 ? ` | last refused ${hex(t.lastViolation)}` : ''}`
      : `off | ${cfg ? `+${cfg.surcharge} cycles per access once on` : 'costs cycles once on'} | ${CMD[TpmCmd.Protect]} turns it on`,
  };
}

const PARTS: ReadonlyMap<string, (p: Part) => Description> = new Map(
  Object.entries({ lid, lpc, regs, seq, hash, quote, vault, ramport, guard }),
);

/** The header slot and the describer of a part id, or null when the id is not one. */
function parseId(id: string): { slot: string; words: (p: Part) => Description } | null {
  const { slot, kind } = ID.exec(id)?.groups ?? {};
  const words = kind === undefined ? undefined : PARTS.get(kind);
  return slot !== undefined && words ? { slot, words } : null;
}

/** Is this one of the secure module's part ids? */
export const isTpmId = (id: string): boolean => parseId(id) !== null;

/** Describe a module part by its id; null when the id is not one. `s` adds what the module is doing right now. */
export function describeTpmId(id: string, s?: Snapshot | null): Description | null {
  const part = parseId(id);
  if (!part) {
    return null;
  }
  const dev = s?.devices.find((d) => d.slot === part.slot && d.kind === 'tpm');
  const found = dev ? specs.getSpec(dev.spec) : undefined;
  const spec = found?.kind === 'tpm' ? found : undefined;
  return part.words({ t: s?.tpm, cfg: spec?.tpm, name: spec ? spec.name : 'secure module', tempC: dev?.tempC });
}
