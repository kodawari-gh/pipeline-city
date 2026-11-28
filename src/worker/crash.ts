// A crash report: what the sim was doing when it threw, as plain data the main thread can show, copy and download (docs/ARCHITECTURE.md "Crash report").
// Built in the worker from the live Game, after the throw. Every section is built on its own, so one that fails never loses the others.

import type { Game } from './game/game';
import { KERNEL_BASE, KSLOT_BYTES } from '../core/sim/memmap';
import { jobTableFor } from '../features/os/sim/kernel';
import type { CrashCore, CrashReport, CrashWindow } from './crashTypes';
import type { SaveV1 } from './protocol';
import { h, hex, pcOf, wordsHex } from './dump';

export { pcOf, wordsHex } from './dump';
export type { CrashReport } from './crashTypes';

function section<T>(f: () => T, fallback: T): T {
  try {
    return f();
  } catch {
    return fallback;
  }
}

/** What lives at `pc`: a region by name, or how far it is past the end of the nearest one before it. */
export function describePc(
  pc: number,
  regions: readonly { name: string; lo: number; hi: number }[],
  { size, word }: { size: number; word: number | null },
): string {
  if (pc < 0 || pc + 4 > size) {
    return `${h(pc)} is outside RAM (${size} bytes)`;
  }
  if (pc % 4 !== 0) {
    return `${h(pc)} is not word aligned`;
  }
  const inside = regions.find((r) => pc >= r.lo && pc < r.hi);
  const w = word === null ? '' : `, the word there is 0x${hex(word, 8)}`;
  if (inside) {
    return `${h(pc)} is inside "${inside.name}" (${h(inside.lo)} to ${h(inside.hi)})${w}`;
  }
  const [before] = regions.filter((r) => r.hi <= pc).toSorted((a, b) => b.hi - a.hi);
  if (before) {
    return `${h(pc)} is in no region, ${pc - before.hi} bytes past the end of "${before.name}" (which ends at ${h(before.hi)})${w}: empty memory, so the program counter ran off the end of the code`;
  }
  return `${h(pc)} is in no region${w}`;
}

const REG_ROWS = 4;

/** Appended to the text so a pasted report carries its own instructions. */
const DEBUG_PROMPT = [
  '--- for Claude ---',
  'Debug this crash: find the root cause from the stack and the state above (check the "machine" line for stale core indexes, the "recent events" for what changed just before, ',
  'and the parts list for the CPU/OS combination). Fix the cause, not the symptom. Then add a regression test next to the code you fixed that reproduces this exact case ',
  '(same part swap / core count / sequence from the events), confirm it fails without the fix and passes with it. Run only the touched tests and npm run typecheck, then commit.',
].join(' ');

function coreText(c: CrashCore): string[] {
  const out = [
    `core ${c.core}: pc=${c.pc === null ? '?' : h(c.pc)}${c.pcPa !== null && c.pcPa !== c.pc ? ` (pa ${h(c.pcPa)})` : ''} epc=${h(c.epc)} cause=${c.cause} vector=${h(c.vector)} mask=${h(c.mask)} pending=${h(c.pending)} timer=${c.timerInterval} mpu=${c.mpu ? 'on' : 'off'} mmu=${c.mmu ? `on table=${h(c.mmuTable)}` : 'off'}`,
  ];
  for (let i = 0; i < c.regs.length; i += REG_ROWS) {
    out.push(
      `  ${c.regs
        .slice(i, i + REG_ROWS)
        .map((v, j) => `r${i + j}=${hex(v, 8)}`)
        .join(' ')}`,
    );
  }
  return out;
}

/** The whole report as text: what to paste into a bug report. */
function crashText(r: Omit<CrashReport, 'text'>): string {
  const L: string[] = [
    `CRASH ${r.at}`,
    r.headline,
    '',
    `error: ${r.error.name}: ${r.error.message}`,
    `tick ${r.tick}, phase ${r.phase}, cycles ${r.cycles}, faulting core ${r.faultCore}`,
  ];
  if (r.tpm) {
    L.push(
      `tpm: ${r.tpm.protected && r.tpm.range ? `protected ${h(r.tpm.range.lo)}-${h(r.tpm.range.hi)} for space ${r.tpm.space}` : 'not protected'}, ${r.tpm.guardedAccesses} guarded accesses, last violation ${r.tpm.lastViolation < 0 ? 'none' : h(r.tpm.lastViolation)}`,
    );
  }
  if (r.machine) {
    L.push(
      `machine: ${r.machine.cores} logical cores (${r.machine.hardwareCores} hardware), bus serving core ${r.machine.busCore}${r.machine.busCore < 0 || r.machine.busCore >= r.machine.cores ? '  <-- OUT OF RANGE: stale core index (CPU swap or core-count change?)' : ''}, engines [${r.machine.engines.join(', ')}]`,
    );
  }
  L.push(
    `os: ${r.os ? `${r.os.name} (${r.os.id}, tier ${r.os.tier})` : 'none'}`,
    `parts: ${r.parts.join(', ') || 'none'}`,
    `keys: plugged ${r.keys.plugged ?? 'none'}, spool [${r.keys.spool.join(', ')}], tray ${r.keys.tray}`,
    `kernel jobs: ${r.jobs.length > 0 ? r.jobs.map((j) => `slot ${j.slot} state ${j.state} key ${j.key}`).join('; ') : 'none (or the kernel is not up)'}`,
    '',
    'regions:',
    ...r.regions.map((g) => `  ${h(g.lo)}-${h(g.hi)} ${g.name}`),
    '',
    'cores:',
    ...r.cores.flatMap((c) => coreText(c)),
  );
  for (const w of r.windows) {
    L.push('', `${w.label}:`, w.hex);
  }
  L.push('', 'recent events:', ...r.events.map((e) => `  [${e.tick}] ${e.kind}: ${e.text}`));
  if (r.error.stack !== undefined && r.error.stack !== '') {
    L.push('', 'stack:', r.error.stack);
  }
  L.push('', DEBUG_PROMPT);
  return L.join('\n');
}

type Core = Game['machine']['cores'][number];
type Base = Pick<CrashReport, 'version' | 'at' | 'error'>;

/** The report when there is no game: the sim had not started. */
function startReport(base: Base, message: string): CrashReport {
  const part = {
    ...base,
    headline: `The simulation failed to start: ${message}`,
    tick: 0,
    phase: 'none',
    cycles: 0,
    fault: { pc: null, where: 'no game' },
    faultCore: 0,
    machine: null,
    tpm: null,
    os: null,
    parts: [],
    cores: [],
    jobs: [],
    keys: { plugged: null, spool: [], tray: 0 },
    regions: [],
    windows: [],
    events: [],
  };
  return { ...part, text: crashText(part) };
}

/** The physical address core `c`'s pc translates to, or null (no engine, translation off, or no mapping). */
function pcPaOf(c: Core): number | null {
  if (!c.engine || !c.mmu.enabled) {
    return null;
  }
  const pa = c.mmu.peek(c.engine.pc);
  return pa < 0 ? null : pa;
}

function coreOf(c: Core, k: number): CrashCore {
  return {
    core: k,
    pc: c.engine ? c.engine.pc : null,
    pcPa: pcPaOf(c),
    regs: Array.from(c.regs, (v) => v >>> 0),
    epc: c.intc.epc,
    cause: c.intc.cause,
    vector: c.intc.vector,
    mask: c.intc.mask,
    pending: c.intc.pending,
    timerInterval: c.timer.interval,
    mpu: c.mpu.enabled,
    mmu: c.mmu.enabled,
    mmuTable: c.mmu.table,
  };
}

/** The address the error names (or core 0's pc), and what lives there. */
function faultOf(ram: Uint8Array, pc: number | null, regions: CrashReport['regions']): CrashReport['fault'] {
  if (pc === null) {
    return { pc, where: 'no address' };
  }
  const word =
    pc >= 0 && pc % 4 === 0 && pc + 4 <= ram.length
      ? new DataView(ram.buffer, ram.byteOffset, ram.byteLength).getUint32(pc, true)
      : null;
  return { pc, where: describePc(pc, regions, { size: ram.length, word }) };
}

/** The RAM around the address, the kernel's entry and vectors, and its job table. */
function windowsOf(ram: Uint8Array, pc: number | null, osTier: number): CrashWindow[] {
  const windows: CrashWindow[] = [];
  if (pc !== null) {
    const lo = Math.max(0, (pc & ~3) - 32 * 4);
    windows.push({ label: `RAM around the address (${h(lo)})`, base: lo, hex: wordsHex(ram, lo, 64) });
  }
  windows.push({
    label: `Kernel entry and vectors (${h(KERNEL_BASE)})`,
    base: KERNEL_BASE,
    hex: wordsHex(ram, KERNEL_BASE, 32),
  });
  const tab = jobTableFor(osTier);
  windows.push({
    label: `Kernel job table (${h(tab.base)})`,
    base: tab.base,
    hex: wordsHex(ram, tab.base, (Math.min(tab.slots, 16) * KSLOT_BYTES) / 4),
  });
  return windows;
}

function machineOf(g: Game): CrashReport['machine'] {
  return {
    cores: g.machine.cores.length,
    hardwareCores: g.machine.hardwareCores(),
    busCore: g.machine.bus.core,
    engines: g.machine.cores.map((c) => c.engine?.constructor.name ?? 'none'),
  };
}

function tpmOf(g: Game): CrashReport['tpm'] {
  const v = g.tpm.view();
  return v
    ? {
        protected: v.range !== null,
        range: v.range,
        space: g.machine.bus.guardSpace,
        guardedAccesses: v.guardedAccesses,
        lastViolation: v.lastViolation,
      }
    : null;
}

/** The report of a live game. */
function liveReport(g: Game, base: Base, e: Error): CrashReport {
  const { ram } = g.machine;
  const cores = section<CrashCore[]>(() => g.machine.cores.map(coreOf), []);
  const jobsRaw = section(() => g.kernelJobs(), []);
  const regions = section(() => g.ramRegions(jobsRaw).map((r) => ({ name: r.name, lo: r.lo, hi: r.hi })), []);
  const fault = faultOf(ram, pcOf(e.message) ?? cores[0]?.pc ?? null, regions);
  const { where } = fault;
  const os = g.os ? { id: g.os.spec.id, name: g.os.spec.name, tier: g.os.spec.tier } : null;
  const windows = windowsOf(ram, fault.pc, os?.tier ?? 1);
  const part = {
    ...base,
    headline: `${e.name}: ${e.message}. ${where.charAt(0).toUpperCase()}${where.slice(1)}.`,
    tick: g.baseTick,
    phase: section<string>(() => g.currentPhase(), 'unknown'),
    cycles: section(() => g.cycleNow(), 0),
    fault,
    faultCore: g.machine.bus.core,
    machine: section(() => machineOf(g), null),
    tpm: section(() => tpmOf(g), null),
    os,
    parts: section(() => g.board.devices.map((d) => `${d.slot}: ${d.spec}`), []),
    cores,
    jobs: jobsRaw.map((j) => ({ slot: j.slot, state: j.state, key: j.key })),
    keys: section(
      () => ({ plugged: g.plugged?.id ?? null, spool: g.spool.map((k) => k.id), tray: g.tray.waiting().length }),
      { plugged: null, spool: [], tray: 0 },
    ),
    regions,
    windows,
    events: g.log.slice(-40).map(({ ...x }) => x),
  };
  const save = section<SaveV1 | null>(() => g.toSave(), null);
  return { ...part, text: crashText(part), ...(save ? { save } : {}) };
}

/** Everything worth knowing about the sim right after it threw. `g` may be null (the sim had not started). */
export function crashReport(g: Game | null, err: unknown): CrashReport {
  const e = err instanceof Error ? err : new Error(String(err));
  const error = {
    name: e.name,
    message: e.message,
    ...(e.stack !== undefined && e.stack !== '' ? { stack: e.stack } : {}),
  };
  const base = { version: 1 as const, at: new Date().toISOString(), error };
  return g ? liveReport(g, base, e) : startReport(base, e.message);
}
