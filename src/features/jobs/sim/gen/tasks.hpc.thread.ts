// What every high-performance compute job (`tasks.hpc.ts`) is made of: the program's start and end, the barrier, each thread's share and the shared total.

import { THREAD_SYNC, blankRows, emitStatic, layoutLine, pad2, renderLine, rowAddr } from './build';
import type * as buildTypes from './build';
import { printField } from './lines';
import { THREAD_TOTAL } from './threadtest';

const mask = (v: number): number => v & 1023;

/** The thread counts of the kinds, by header. */
export const THREADS_OF: Record<string, number> = {
  'hpc.reduce request': 2,
  'hpc.matmul request': 2,
  'hpc.nbody request': 2,
  'hpc.montecarlo request': 4,
  'hpc.sort request': 4,
  'hpc.bfs request': 8,
  'hpc.fft request': 8,
};

/** A program that is open: its builder and the line it shows at the end. */
export interface OpenProgram {
  b: buildTypes.Builder;
  row: number;
  segs: buildTypes.Seg[];
  line: buildTypes.Line;
}

/** The program's start: its line on the display, and a1 = T (at least 1), a2 = log2 T. */
export function open(b: buildTypes.Builder, p: { row: number; jobId: number }, label: string): OpenProgram {
  const segs: buildTypes.Seg[] = [`#${pad2(p.jobId)} ${label}=`, { dyn: 4 }, ' OK'];
  const line = layoutLine(segs);
  b.emit(
    'bne a1, zero, hpc_t',
    'li a1, 1', // no thread count: all of it, alone
    'hpc_t:',
    'li a2, 0',
    'mv t0, a1',
    'hpc_lg:',
    'li t1, 1',
    'bge t1, t0, hpc_lg_done',
    'srli t0, t0, 1',
    'addi a2, a2, 1',
    'j hpc_lg',
    'hpc_lg_done:',
  );
  return { b, row: p.row, segs, line };
}

/** Wait until `phase` (a register) x T threads have arrived at the barrier; this thread arrives first. Clobbers t0 to t2. */
export function barrier(id: string, phase: string): string[] {
  return [
    `mul t0, ${phase}, a1`,
    `li t1, ${THREAD_SYNC}`,
    'li t2, 1',
    'amoadd zero, t2, (t1)',
    `${id}:`,
    'lw t2, 0(t1)',
    `blt t2, t0, ${id}`,
  ];
}

/** The last barrier: the threads other than 0 are done once they have arrived; thread 0 waits for them all (`phases` barriers so far, this one included). */
export function join(phases: number): string[] {
  return [
    `li t0, ${phases}`,
    'mul t0, t0, a1',
    `li t1, ${THREAD_SYNC}`,
    'li t2, 1',
    'amoadd zero, t2, (t1)',
    'bne a0, zero, thread_end',
    'hpc_join:',
    'lw t2, 0(t1)',
    'blt t2, t0, hpc_join',
  ];
}

/** Add the partial in `reg` (not t1) to the shared total. */
export const addTotal = (reg: string): string[] => [`li t1, ${THREAD_TOTAL}`, `amoadd zero, ${reg}, (t1)`];

/** Thread 0 prints the value in a1 (or the shared total when `fromTotal`), the way every line is made. */
export function show(
  o: OpenProgram,
  header: string,
  { value, fromTotal = true }: { value: number; fromTotal?: boolean },
): buildTypes.Built {
  const { b } = o;
  b.emit(`li s0, ${rowAddr(o.row)}`);
  emitStatic(b, o.line, 0);
  if (fromTotal) {
    b.emit(`li t1, ${THREAD_TOTAL}`, 'lw a1, 0(t1)');
  }
  b.emit('andi a1, a1, 1023');
  printField(b, o.line, 4);
  return b.finish(header, blankRows(o.row) + renderLine(o.segs, [mask(value)]), THREADS_OF[header]);
}

/** This thread's share of `n` items (a power of two times T): `first` (an index) and `end`, into the registers given. Clobbers nothing else. */
export const slice = (n: number, first: string, end: string): string[] => [
  `li ${end}, ${n}`,
  `srl ${end}, ${end}, a2`,
  `mul ${first}, ${end}, a0`,
  `add ${end}, ${end}, ${first}`,
];
