// What lives where in RAM, for the memory sticks to show (docs/DIE.md "Memory"): the boot ROM shadow, the OS (header, kernel, job table) and
// the program the CPU is running. Everything is derived from the memory map and the machine's state; nothing here changes the sim.

import { disassemble, OS_HEADER_BASE, PAGED_SHIFT, USER_BASE } from '../../cpu/sim/isa';
import { must } from '../../cpu/sim/must';
import { FRAME_FIRST, kdataEndFor, RESERVED_FRAME } from '../../os/sim/kernel';
import { leWord } from './leword';
import { osRegions } from './ramregions.os';

/** What a region is: the boot ROM, the OS (code or tables), an application (its loaded code and data), or the working memory it has claimed since (`work`). */
type RamKind = 'rom' | 'os' | 'osdata' | 'app' | 'work';

export interface RamRegion {
  id: string;
  kind: RamKind;
  /** Short name for the legend ("OS kernel", "#07 calc"). */
  name: string;
  /** Why this memory exists, one line (the legend and the hover show it). */
  note: string;
  lo: number;
  /** Exclusive. */
  hi: number;
  /** An application or its working memory: the job's key id (its colour follows its type). */
  owner?: number | undefined;
  /** An application or its working memory: its job type ("calc", "log"...), which picks the colour so one kind of program always looks the same. */
  type?: string | undefined;
  /** An application: the address where its code ends and its data begins. */
  codeEnd?: number;
}

export interface RamContext {
  /** The OS is up (kernel loaded). */
  os: null | { name: string; tier?: number };
  /** The program in RAM at USER_BASE, or null. */
  job: null | { key: number; label: string; type: string; words: number };
  /** Pages (256 bytes each, by page number) the running program has written to outside its image and the OS: memory it claimed. */
  work?: number[];
  /** The preemptive OS: its frame map, one word per frame from frame 0 (0 free, else kind << 8 | job slot + 1) and the programs by job slot. Replaces `job` and `work`. */
  frames?: number[];
  procs?: ({ key: number; label: string; type: string } | undefined)[];
}

/** Where the code of the program at `lo` ends: after its last return or ecall (what follows is its data). */
export function codeEndOf(ram: Uint8Array, lo: number, hi: number): number {
  let end = lo;
  for (let a = lo; a + 4 <= hi; a += 4) {
    const w = leWord(ram, a);
    if (w === 0) {
      continue;
    }
    const t = disassemble(w);
    if (t === 'ecall' || t.startsWith('jalr zero, ra') || t === 'iret') {
      end = a + 4;
    }
  }
  return end === lo ? hi : end;
}

const BOOT_ROM: RamRegion = {
  id: 'rom',
  kind: 'rom',
  name: 'Boot ROM',
  note: 'Power-on code shadowed at address 0: POST, the key loader and the job-done vector.',
  lo: 0,
  hi: USER_BASE,
};

/** A run of frames of one owner and kind in the frame map (`n`: how many runs came before it). */
interface FrameRun {
  kind: number;
  slot: number;
  n: number;
  lo: number;
  hi: number;
}

function frameRegion(ram: Uint8Array, run: FrameRun, p: NonNullable<RamContext['procs']>[number]): RamRegion {
  const { kind, slot, n, lo, hi } = run;
  const who = p ? p.label : `program ${slot + 1}`;
  if (kind === 2) {
    return {
      id: `ptab-${slot}-${n}`,
      kind: 'osdata',
      name: `Page tables ${who}`,
      note: 'The page tables of a running program: one level 1 table and the level 2 tables it points to.',
      lo,
      hi,
    };
  }
  if (kind === 1) {
    return {
      id: `work-${slot}-${n}`,
      kind: 'work',
      name: `${who} data`,
      note: 'Memory the program claimed while running: its stack and the data it writes.',
      lo,
      hi,
      owner: p?.key,
      type: p?.type,
    };
  }
  return {
    id: `app-${slot}-${n}`,
    kind: 'app',
    name: who,
    note: 'A program the OS has loaded from the spool: its code, then its data. Its pages are mapped into its own address space.',
    lo,
    hi,
    owner: p?.key,
    type: p?.type,
    codeEnd: codeEndOf(ram, lo, hi),
  };
}

/** The preemptive OS owns every frame by the map: runs of frames of one owner and kind are one region. */
function frameRegions(ram: Uint8Array, frames: number[], procs: RamContext['procs']): RamRegion[] {
  const out: RamRegion[] = [];
  for (let f = FRAME_FIRST, e = frames.length; f < e;) {
    const w: number = frames[f] ?? 0;
    if (w === 0 || w === RESERVED_FRAME) {
      f++;
      continue;
    }
    let g = f;
    while (g + 1 < e && frames[g + 1] === w) {
      g++;
    }
    const slot = (w & 255) - 1;
    const run = { kind: w >> 8, slot, n: out.length, lo: f * 256, hi: (g + 1) * 256 };
    out.push(frameRegion(ram, run, procs?.[slot]));
    f = g + 1;
  }
  return out;
}

/** The one loaded program of an OS without a frame map (or of no OS). */
function jobRegion(ram: Uint8Array, job: NonNullable<RamContext['job']>, tier: number): RamRegion {
  // under the paged OS the program lives at physical virtual + PAGED_SHIFT (its page table maps it back to USER_BASE)
  const lo = USER_BASE + (tier >= 2 ? PAGED_SHIFT : 0),
    hi = Math.min(lo + job.words * 4, OS_HEADER_BASE);
  return {
    id: `app-${job.key}`,
    kind: 'app',
    name: job.label,
    note: 'The program the CPU is running, loaded from the spool (or the key) at the user base: its code, then its data.',
    lo,
    hi,
    owner: job.key,
    type: job.type,
    codeEnd: codeEndOf(ram, lo, Math.min(hi, ram.length)),
  };
}

/** The working memory of the running program: one region per run of pages. */
function workRegions(job: NonNullable<RamContext['job']>, work: number[]): RamRegion[] {
  const pages = [...work].toSorted((a, b) => a - b);
  const out: RamRegion[] = [];
  for (let i = 0; i < pages.length;) {
    const first = must(pages[i], 'page');
    let j = i,
      last = first;
    while (pages[j + 1] === last + 1) {
      j++;
      last++;
    }
    out.push({
      id: `work-${job.key}-${out.length}`,
      kind: 'work',
      name: `${job.label} data`,
      note: 'Memory the program claimed while running: its stack and the data it writes.',
      lo: first * 256,
      hi: (last + 1) * 256,
      owner: job.key,
      type: job.type,
    });
    i = j + 1;
  }
  return out;
}

export function ramRegionsOf(ram: Uint8Array, ctx: RamContext): RamRegion[] {
  const tier = ctx.os?.tier ?? 1;
  const all = [
    BOOT_ROM,
    ...(ctx.os ? osRegions(ctx.os.name, tier) : []),
    ...(ctx.os && ctx.frames ? frameRegions(ram, ctx.frames, ctx.procs) : []),
    ...(ctx.job && !ctx.frames ? [jobRegion(ram, ctx.job, tier)] : []),
    ...(ctx.job && ctx.work ? workRegions(ctx.job, ctx.work) : []),
  ];
  // clamped to the RAM there is; a region outside it is left out
  return all.flatMap((r) => {
    const hi = Math.min(r.hi, ram.length),
      lo = Math.min(r.lo, hi);
    return hi > lo ? [{ ...r, lo, hi }] : [];
  });
}

/** The pages the OS owns (ROM, header, kernel, job table) and the program image: a program cannot claim these. */
export function protectedPage(page: number, imageWords: number, base = USER_BASE): boolean {
  const lo = page * 256,
    hi = lo + 256;
  if (hi <= USER_BASE) {
    return true;
  }
  if (lo < base + imageWords * 4 && hi > base) {
    return true;
  }
  return hi > OS_HEADER_BASE && lo < kdataEndFor(1);
}
