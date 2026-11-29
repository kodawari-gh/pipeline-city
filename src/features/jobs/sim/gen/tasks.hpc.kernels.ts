// The thread programs of the arithmetic compute jobs (`tasks.hpc.ts`): reduce, matmul, nbody, montecarlo. The registers are those of `tasks.hpc.ts`.

import { addTotal, barrier, slice } from './tasks.hpc.thread';
import { COLS, MC_MUL, ROWS } from './tasks.hpc.ref';

// ---------- reduce ----------

/** Fold this thread's share of the n words at `data` into s2 and add it to the total. */
export const reduceAsm = (n: number, data: string): string[] => [
  ...slice(n, 't3', 't2'), // t3 = first, t2 = end
  `la s1, ${data}`,
  'slli t0, t3, 2',
  'add s1, s1, t0',
  'sub t2, t2, t3',
  'li s2, 0',
  'hpc_loop:',
  'lw t3, 0(s1)',
  'mul t4, t3, t3',
  'srli t0, t3, 3',
  'add t4, t4, t0',
  'add s2, s2, t4',
  'addi s1, s1, 4',
  'addi t2, t2, -1',
  'bne t2, zero, hpc_loop',
  ...addTotal('s2'),
];

// ---------- matmul ----------

/** This thread's rows of the product of the matrices at `da` and `db` (inner size `inner`), summed into the total. */
export const matmulAsm = (inner: number, da: string, db: string): string[] => [
  ...slice(ROWS, 't0', 'a3'),
  'sub a3, a3, t0', // a3 = rows for this thread
  `li t1, ${inner * 4}`,
  'mul t1, t1, t0',
  `la s1, ${da}`,
  'add s1, s1, t1',
  'li s2, 0',
  'hpc_row:',
  'li s3, 0',
  `la s0, ${db}`,
  'hpc_col:',
  'mv t0, s1',
  'mv t1, s0',
  `li t2, ${inner}`,
  'li t3, 0',
  'hpc_k:',
  'lw t4, 0(t0)',
  'lw ra, 0(t1)',
  'mul t4, t4, ra',
  'add t3, t3, t4',
  'addi t0, t0, 4',
  `addi t1, t1, ${COLS * 4}`,
  'addi t2, t2, -1',
  'bne t2, zero, hpc_k',
  'add s2, s2, t3',
  'addi s0, s0, 4',
  'addi s3, s3, 1',
  `li t4, ${COLS}`,
  'bne s3, t4, hpc_col',
  `addi s1, s1, ${inner * 4}`,
  'addi a3, a3, -1',
  'bne a3, zero, hpc_row',
  ...addTotal('s2'),
];

// ---------- nbody ----------

/** The steps: each moves this thread's bodies from one buffer into the other, with a barrier after it. */
export const nbodyStepAsm = (n: number, steps: number, { b0, b1 }: { b0: string; b1: string }): string[] => [
  'li a3, 0',
  'hpc_step:',
  `la s1, ${b0}`,
  `la s3, ${b1}`,
  'andi t0, a3, 1',
  'beq t0, zero, hpc_even',
  'mv t0, s1',
  'mv s1, s3',
  'mv s3, t0',
  'hpc_even:', // s1 = this step's positions, s3 = where they go
  ...slice(n, 't1', 't2'),
  'slli t1, t1, 3',
  'slli t2, t2, 3',
  'add s2, s1, t1',
  'add s0, s1, t2', // s2 = my first body, s0 = past my last
  'hpc_body:',
  'lw ra, 0(s2)',
  'mv t0, s1',
  `li t4, ${n}`,
  'li t3, 0',
  'hpc_pull:',
  'lw t1, 0(t0)',
  'lw t2, 4(t0)',
  'sub t1, t1, ra',
  'mul t1, t1, t2',
  'add t3, t3, t1',
  'addi t0, t0, 8',
  'addi t4, t4, -1',
  'bne t4, zero, hpc_pull',
  'srai t3, t3, 8',
  'add ra, ra, t3',
  'sub t0, s2, s1',
  'add t0, t0, s3',
  'sw ra, 0(t0)',
  'addi s2, s2, 8',
  'bne s2, s0, hpc_body',
  'addi a3, a3, 1',
  ...barrier('hpc_bar', 'a3'),
  `li t0, ${steps}`,
  'bne a3, t0, hpc_step',
];

/** Add this thread's bodies in the last step's buffer (`last`) to the total. */
export const nbodySumAsm = (n: number, last: string): string[] => [
  ...slice(n, 't1', 't2'),
  'slli t1, t1, 3',
  'slli t2, t2, 3',
  `la s2, ${last}`,
  'add s1, s2, t1',
  'add s0, s2, t2',
  'li s2, 0', // the last step's buffer: my bodies
  'hpc_sum:',
  'lw t0, 0(s1)',
  'add s2, s2, t0',
  'addi s1, s1, 8',
  'bne s1, s0, hpc_sum',
  ...addTotal('s2'),
];

// ---------- montecarlo ----------

/** Count this thread's share of the n points that fall inside the circle, into the total. */
export const monteCarloAsm = (n: number): string[] => [
  ...slice(n, 't1', 't0'), // t1 = first point, t0 = past the last
  `li t2, ${MC_MUL}`,
  'li s2, 0',
  'hpc_pt:',
  'addi t3, t1, 1',
  'mul t3, t3, t2',
  'srli t4, t3, 24',
  'mul t4, t4, t4',
  'srli t3, t3, 16',
  'andi t3, t3, 255',
  'mul t3, t3, t3',
  'add t4, t4, t3',
  'srli t4, t4, 16',
  'sltiu t4, t4, 1',
  'add s2, s2, t4',
  'addi t1, t1, 1',
  'bne t1, t0, hpc_pt',
  ...addTotal('s2'),
];
