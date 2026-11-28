// The thread programs of the compute jobs that go in stages (`tasks.hpc.ts`): sort, bfs, fft. The registers are those of `tasks.hpc.ts`.

import { addTotal, barrier, slice } from './tasks.hpc.thread';
import { THREAD_TOTAL } from './threadtest';

// ---------- sort ----------

/** Bubble sort of this thread's share of the n words at `data`. */
export const sortRunAsm = (n: number, data: string): string[] => [
  ...slice(n, 't1', 't0'),
  'sub t0, t0, t1',
  'slli t1, t1, 2',
  'slli t0, t0, 2',
  `la s1, ${data}`,
  'add s1, s1, t1',
  'add a3, s1, t0', // s1 = my run, a3 = past it
  'addi s2, a3, -4', // s2 = the last element still to place
  'hpc_pass:',
  'bgeu s1, s2, hpc_sorted',
  'mv t1, s1',
  'hpc_cmp:',
  'lw t2, 0(t1)',
  'lw t3, 4(t1)',
  'bge t3, t2, hpc_ok',
  'sw t3, 0(t1)',
  'sw t2, 4(t1)',
  'hpc_ok:',
  'addi t1, t1, 4',
  'bne t1, s2, hpc_cmp',
  'addi s2, s2, -4',
  'j hpc_pass',
  'hpc_sorted:',
];

/** Thread 0 merges the runs: their heads live in the shared parts words; each output position takes the smallest head. */
export const sortMergeAsm = (n: number, data: string): string[] => [
  `li s3, ${n}`,
  'srl s3, s3, a2',
  `li a3, ${THREAD_TOTAL + 4}`,
  'li t0, 0',
  'hpc_h:',
  'slli t4, t0, 2',
  'add t4, t4, a3',
  'mul t1, t0, s3',
  'sw t1, 0(t4)',
  'addi t0, t0, 1',
  'bne t0, a1, hpc_h',
  'li s1, 0',
  'li s2, 1',
  'hpc_out:',
  'li t1, 0x7fffffff',
  'li t2, -1',
  'li t0, 0',
  'hpc_scan:',
  'slli t4, t0, 2',
  'add t4, t4, a3',
  'lw t3, 0(t4)',
  'addi ra, t0, 1',
  'mul ra, ra, s3',
  'beq t3, ra, hpc_skip',
  'slli t3, t3, 2',
  `la t4, ${data}`,
  'add t3, t3, t4',
  'lw t3, 0(t3)',
  'bge t3, t1, hpc_skip',
  'mv t1, t3',
  'mv t2, t0',
  'hpc_skip:',
  'addi t0, t0, 1',
  'bne t0, a1, hpc_scan',
  'mul t3, t1, s2',
  'add s1, s1, t3',
  'slli t4, t2, 2',
  'add t4, t4, a3',
  'lw t3, 0(t4)',
  'addi t3, t3, 1',
  'sw t3, 0(t4)',
  'addi s2, s2, 1',
  `li t0, ${n + 1}`,
  'bne s2, t0, hpc_out',
  'mv a1, s1',
];

// ---------- bfs ----------

/** The levels: each thread settles its own vertices among the n records at `nodes`, with a barrier after each level. */
export const bfsLevelAsm = (n: number, depth: number, nodes: string): string[] => [
  'li a3, 1',
  'hpc_level:',
  ...slice(n, 't1', 't2'),
  'li t0, 12',
  'mul t1, t1, t0',
  'mul t2, t2, t0',
  `la s1, ${nodes}`,
  'add s3, s1, t2',
  'add s1, s1, t1', // s1 = my first vertex's record, s3 = past my last
  'hpc_v:',
  'lw t0, 0(s1)',
  'bge t0, zero, hpc_next',
  'addi t4, a3, -1',
  'lw t1, 4(s1)',
  `la t3, ${nodes}`,
  'add t1, t1, t3',
  'lw t1, 0(t1)',
  'beq t1, t4, hpc_set',
  'lw t1, 8(s1)',
  'add t1, t1, t3',
  'lw t1, 0(t1)',
  'bne t1, t4, hpc_next',
  'hpc_set:',
  'sw a3, 0(s1)',
  'hpc_next:',
  'addi s1, s1, 12',
  'bne s1, s3, hpc_v',
  ...barrier('hpc_bar', 'a3'),
  'addi a3, a3, 1',
  `li t0, ${depth + 1}`,
  'bne a3, t0, hpc_level',
];

/** Add the levels of this thread's vertices to the total. */
export const bfsSumAsm = (n: number, nodes: string): string[] => [
  ...slice(n, 't1', 't2'),
  'li t0, 12',
  'mul t1, t1, t0',
  'mul t2, t2, t0',
  `la s1, ${nodes}`,
  'add s3, s1, t2',
  'add s1, s1, t1',
  'li s2, 0',
  'hpc_sum:',
  'lw t0, 0(s1)',
  'add s2, s2, t0',
  'addi s1, s1, 12',
  'bne s1, s3, hpc_sum',
  ...addTotal('s2'),
];

// ---------- fft ----------

/** The stages: this thread's butterflies of the n words at `data`, with a barrier after each stage. */
export const fftStageAsm = (n: number, stages: number, data: string): string[] => [
  'li a3, 0',
  'hpc_stage:',
  ...slice(n / 2, 's1', 's3'), // my butterflies: s1 .. s3
  'li s2, 1',
  'sll s2, s2, a3',
  'addi s2, s2, -1', // the low bits of the butterfly number
  'hpc_bf:',
  'srl t0, s1, a3',
  'slli t0, t0, 1',
  'sll t0, t0, a3',
  'and t1, s1, s2',
  'or t0, t0, t1', // i
  'li t1, 1',
  'sll t1, t1, a3',
  'add t1, t1, t0', // j = i + 2^stage
  'slli t0, t0, 2',
  'slli t1, t1, 2',
  `la t2, ${data}`,
  'add t0, t0, t2',
  'add t1, t1, t2',
  'lw t2, 0(t0)',
  'lw t3, 0(t1)',
  'add t4, t2, t3',
  'sub t2, t2, t3',
  'sw t4, 0(t0)',
  'sw t2, 0(t1)',
  'addi s1, s1, 1',
  'bne s1, s3, hpc_bf',
  'addi a3, a3, 1',
  ...barrier('hpc_bar', 'a3'),
  `li t0, ${stages}`,
  'bne a3, t0, hpc_stage',
];

/** Add x[i] x (i + 1) of this thread's share of the words at `data` to the total. */
export const fftSumAsm = (n: number, data: string): string[] => [
  ...slice(n, 's1', 's3'),
  'addi s2, s1, 1',
  'slli s1, s1, 2',
  'slli s3, s3, 2',
  `la t0, ${data}`,
  'add s1, s1, t0',
  'add s3, s3, t0',
  'li a3, 0', // weights i + 1 in s2
  'hpc_sum:',
  'lw t0, 0(s1)',
  'mul t0, t0, s2',
  'add a3, a3, t0',
  'addi s1, s1, 4',
  'addi s2, s2, 1',
  'bne s1, s3, hpc_sum',
  ...addTotal('a3'),
];
