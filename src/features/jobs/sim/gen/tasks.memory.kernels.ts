// The kernels of the memory-bound jobs (`tasks.memory.ts`). Same call convention as the library (`kernels.ts`).

import { k as defineKernel } from './kernels';
import type * as kernelTypes from './kernels';

type Kernel = kernelTypes.Kernel;

// ---------- chase: every load needs the one before ----------

/** Link the a1 nodes (a power of two) of 64 bytes each from a0 into a ring: node i holds the address of node (5i + 1) mod a1. */
export const chaseBuild = (ns: string): Kernel =>
  defineKernel({ name: 'chase_build', ns, mix: ['mem', 'alu', 'branch'] }, [
    'li t0, 0',
    'addi t3, a1, -1',
    `${ns}_loop:`,
    'slli t1, t0, 2',
    'add t1, t1, t0',
    'addi t1, t1, 1',
    'and t1, t1, t3',
    'slli t2, t1, 6',
    'add t2, t2, a0',
    'slli t4, t0, 6',
    'add t4, t4, a0',
    'sw t2, 0(t4)',
    'addi t0, t0, 1',
    `bne t0, a1, ${ns}_loop`,
    'ret',
  ]);

/** Follow the ring from a0 for a1 steps; the address it ends on is the answer. The next address is the thing just loaded: nothing can run ahead. */
export const chaseWalk = (ns: string): Kernel =>
  defineKernel({ name: 'chase_walk', ns, mix: ['mem', 'branch'] }, [
    `${ns}_loop:`,
    'lw a0, 0(a0)',
    'addi a1, a1, -1',
    `bne a1, zero, ${ns}_loop`,
    'ret',
  ]);

// ---------- stream: a straight copy ----------

/** Copy a2 words from a1 to a0, one after the other: every address is the next one, so memory can stream. */
export const copyBlock = (ns: string): Kernel =>
  defineKernel({ name: 'copy_block', ns, mix: ['mem', 'alu', 'branch'] }, [
    `${ns}_loop:`,
    'lw t0, 0(a1)',
    'sw t0, 0(a0)',
    'addi a1, a1, 4',
    'addi a0, a0, 4',
    'addi a2, a2, -1',
    `bne a2, zero, ${ns}_loop`,
    'ret',
  ]);

// ---------- stencil: three loads for every output, most of them seen before ----------

/** out[i] = a[i-1] + a[i] + a[i+1] for i = 1 .. n-2 (a0 = a, a1 = out, a2 = n); returns the sum of the outputs. */
export const stencil3 = (ns: string): Kernel =>
  defineKernel({ name: 'stencil3', ns, mix: ['mem', 'alu', 'branch'] }, [
    'addi a0, a0, 4',
    'addi a1, a1, 4',
    'addi a2, a2, -2',
    'li t0, 0',
    `${ns}_loop:`,
    'lw t1, -4(a0)',
    'lw t2, 0(a0)',
    'lw t3, 4(a0)',
    'add t1, t1, t2',
    'add t1, t1, t3',
    'sw t1, 0(a1)',
    'add t0, t0, t1',
    'addi a0, a0, 4',
    'addi a1, a1, 4',
    'addi a2, a2, -1',
    `bne a2, zero, ${ns}_loop`,
    'mv a0, t0',
    'ret',
  ]);

// ---------- transpose: read along a row, write down a column ----------

/** dst[j * n + i] = src[i * n + j] for an n x n matrix (a0 = src, a1 = dst, a2 = n): the reads go in order, the writes jump a whole row each time. */
export const transposeK = (ns: string): Kernel =>
  defineKernel({ name: 'transpose', ns, mix: ['mem', 'alu', 'branch'] }, [
    'slli t4, a2, 2',
    'li t0, 0',
    `${ns}_i:`,
    'slli t1, t0, 2',
    'add t1, t1, a1',
    'li t2, 0',
    `${ns}_j:`,
    'lw t3, 0(a0)',
    'sw t3, 0(t1)',
    'addi a0, a0, 4',
    'add t1, t1, t4',
    'addi t2, t2, 1',
    `bne t2, a2, ${ns}_j`,
    'addi t0, t0, 1',
    `bne t0, a2, ${ns}_i`,
    'ret',
  ]);

/** The sum of a1 words from a0, each times (its index mod 8, plus 1): it only comes out right if every word is where it belongs. */
export const weightedSum = (ns: string): Kernel =>
  defineKernel({ name: 'weighted_sum', ns, mix: ['mem', 'mul', 'alu', 'branch'] }, [
    'li t0, 0',
    'li t1, 0',
    `${ns}_loop:`,
    'lw t2, 0(a0)',
    'andi t3, t1, 7',
    'addi t3, t3, 1',
    'mul t2, t2, t3',
    'add t0, t0, t2',
    'addi a0, a0, 4',
    'addi t1, t1, 1',
    `bne t1, a1, ${ns}_loop`,
    'mv a0, t0',
    'ret',
  ]);

// ---------- sieve: flags in bytes, crossed off in strides ----------

/** Count the primes below a1 (a0 = a byte per number): clear the flags, then for each prime cross off its multiples from its square up. */
export const sieveCount = (ns: string): Kernel =>
  defineKernel({ name: 'sieve_count', ns, mix: ['mem', 'mul', 'alu', 'branch'] }, [
    'mv t0, a0',
    'mv t1, a1',
    `${ns}_clear:`,
    'sb zero, 0(t0)',
    'addi t0, t0, 1',
    'addi t1, t1, -1',
    `bne t1, zero, ${ns}_clear`,
    'li t0, 2',
    'li a2, 0',
    'li t2, 1',
    `${ns}_outer:`,
    `bge t0, a1, ${ns}_done`,
    'add t1, a0, t0',
    'lbu t4, 0(t1)',
    `bne t4, zero, ${ns}_next`,
    'addi a2, a2, 1',
    'mul t3, t0, t0',
    `${ns}_cross:`,
    `bge t3, a1, ${ns}_next`,
    'add t4, a0, t3',
    'sb t2, 0(t4)',
    'add t3, t3, t0',
    `j ${ns}_cross`,
    `${ns}_next:`,
    'addi t0, t0, 1',
    `j ${ns}_outer`,
    `${ns}_done:`,
    'mv a0, a2',
    'ret',
  ]);

// ---------- hashtab: keys scattered over a table in the big heap ----------

/** The words of the hash table. */
export const TABLE_WORDS = 256;
/** The multiplier of the hash: the top 8 bits of key * PHI are the first slot. */
export const PHI = 2_654_435_761;

/** Zero a1 words from a0. */
export const zeroWords = (ns: string): Kernel =>
  defineKernel({ name: 'zero_words', ns, mix: ['mem', 'alu', 'branch'] }, [
    `${ns}_loop:`,
    'sw zero, 0(a0)',
    'addi a0, a0, 4',
    'addi a1, a1, -1',
    `bne a1, zero, ${ns}_loop`,
    'ret',
  ]);

/** Insert the a2 non-zero keys at a1 into the 256-word table at a0 (open addressing, step to the next slot on a clash). */
export const hashInsert = (ns: string): Kernel =>
  defineKernel({ name: 'hash_insert', ns, mix: ['mem', 'mul', 'alu', 'branch'] }, [
    `li t4, ${PHI}`,
    `${ns}_key:`,
    'lw t0, 0(a1)',
    'mul t1, t0, t4',
    'srli t1, t1, 24',
    `${ns}_probe:`,
    'slli t2, t1, 2',
    'add t2, t2, a0',
    'lw t3, 0(t2)',
    `beq t3, zero, ${ns}_put`,
    'addi t1, t1, 1',
    `andi t1, t1, ${TABLE_WORDS - 1}`,
    `j ${ns}_probe`,
    `${ns}_put:`,
    'sw t0, 0(t2)',
    'addi a1, a1, 4',
    'addi a2, a2, -1',
    `bne a2, zero, ${ns}_key`,
    'ret',
  ]);

/** Look the a2 keys at a1 up in the table at a0; returns the number of slots it looked at in all (a clash costs another). */
export const hashFind = (ns: string): Kernel =>
  defineKernel({ name: 'hash_find', ns, mix: ['mem', 'mul', 'alu', 'branch'] }, [
    'li a3, 0',
    `li t4, ${PHI}`,
    `${ns}_key:`,
    'lw t0, 0(a1)',
    'mul t1, t0, t4',
    'srli t1, t1, 24',
    `${ns}_probe:`,
    'addi a3, a3, 1',
    'slli t2, t1, 2',
    'add t2, t2, a0',
    'lw t3, 0(t2)',
    `beq t3, t0, ${ns}_found`,
    'addi t1, t1, 1',
    `andi t1, t1, ${TABLE_WORDS - 1}`,
    `j ${ns}_probe`,
    `${ns}_found:`,
    'addi a1, a1, 4',
    'addi a2, a2, -1',
    `bne a2, zero, ${ns}_key`,
    'mv a0, a3',
    'ret',
  ]);
