// The kernels of the network jobs (`tasks.web.ts`). Same call convention as the library (`kernels.ts`).

import { k as defineKernel } from './kernels';
import type * as kernelTypes from './kernels';

type Kernel = kernelTypes.Kernel;

// ---------- api ----------

/** The sum of a[i] * b[i] over a2 pairs (a0 = a, a1 = b): the total of an order, price times quantity. */
export const dotWords = (ns: string): Kernel =>
  defineKernel({ name: 'dot_words', ns, mix: ['mem', 'mul', 'alu', 'branch'] }, [
    'li t0, 0',
    `${ns}_loop:`,
    'lw t1, 0(a0)',
    'lw t2, 0(a1)',
    'mul t1, t1, t2',
    'add t0, t0, t1',
    'addi a0, a0, 4',
    'addi a1, a1, 4',
    'addi a2, a2, -1',
    `bne a2, zero, ${ns}_loop`,
    'mv a0, t0',
    'ret',
  ]);

// ---------- dns ----------

/** Look the a3 keys at a2 up in the sorted table of `size` words at a0 by halving; returns the sum of the positions it found them at. Which way each step goes depends on the key. */
export const bsearch = (ns: string, size: number): Kernel =>
  defineKernel({ name: 'bsearch', ns, mix: ['mem', 'alu', 'branch'] }, [
    'li a1, 0',
    `${ns}_key:`,
    'lw t0, 0(a2)',
    'li t1, 0',
    `li t2, ${size - 1}`,
    `${ns}_step:`,
    `blt t2, t1, ${ns}_next`,
    'add t3, t1, t2',
    'srli t3, t3, 1',
    'slli t4, t3, 2',
    'add t4, t4, a0',
    'lw t4, 0(t4)',
    `beq t4, t0, ${ns}_found`,
    `blt t4, t0, ${ns}_right`,
    'addi t2, t3, -1',
    `j ${ns}_step`,
    `${ns}_right:`,
    'addi t1, t3, 1',
    `j ${ns}_step`,
    `${ns}_found:`,
    'add a1, a1, t3',
    `${ns}_next:`,
    'addi a2, a2, 4',
    'addi a3, a3, -1',
    `bne a3, zero, ${ns}_key`,
    'mv a0, a1',
    'ret',
  ]);

// ---------- form ----------

/** Over a1 bytes from a0, the number of digits plus twice the number of capital letters: two range tests per byte with no branch but the loop's. */
export const formCheck = (ns: string): Kernel =>
  defineKernel({ name: 'form_check', ns, mix: ['mem', 'alu', 'branch'] }, [
    'li t0, 0',
    'li t1, 0',
    `${ns}_loop:`,
    'lbu t2, 0(a0)',
    'addi t3, t2, -48',
    'sltiu t3, t3, 10',
    'add t0, t0, t3',
    'addi t3, t2, -65',
    'sltiu t3, t3, 26',
    'add t1, t1, t3',
    'addi a0, a0, 1',
    'addi a1, a1, -1',
    `bne a1, zero, ${ns}_loop`,
    'slli t1, t1, 1',
    'add a0, t0, t1',
    'ret',
  ]);

// ---------- search ----------

/** Count the places in the a1 bytes at a0 where the byte pair (a2, a3) occurs: two compares per position, the second only when the first matched. */
export const pairCount = (ns: string): Kernel =>
  defineKernel({ name: 'pair_count', ns, mix: ['mem', 'alu', 'branch'] }, [
    'li t0, 0',
    `${ns}_loop:`,
    'lbu t1, 0(a0)',
    `bne t1, a2, ${ns}_next`,
    'lbu t1, 1(a0)',
    `bne t1, a3, ${ns}_next`,
    'addi t0, t0, 1',
    `${ns}_next:`,
    'addi a0, a0, 1',
    'addi a1, a1, -1',
    `bne a1, zero, ${ns}_loop`,
    'mv a0, t0',
    'ret',
  ]);

// ---------- upload ----------

/** Count the a1 words at a0 whose bits under the mask a2 equal a3: one load, one and, one compare for each. */
export const sigScan = (ns: string): Kernel =>
  defineKernel({ name: 'sig_scan', ns, mix: ['mem', 'alu', 'branch'] }, [
    'li t0, 0',
    `${ns}_loop:`,
    'lw t1, 0(a0)',
    'and t1, t1, a2',
    `bne t1, a3, ${ns}_next`,
    'addi t0, t0, 1',
    `${ns}_next:`,
    'addi a0, a0, 4',
    'addi a1, a1, -1',
    `bne a1, zero, ${ns}_loop`,
    'mv a0, t0',
    'ret',
  ]);

// ---------- video ----------

/** The sum over a1 words from a0 of (3 * w + 1) / 2: a multiply, an add and a shift for every sample. */
export const mapSum = (ns: string): Kernel =>
  defineKernel({ name: 'map_sum', ns, mix: ['mem', 'mul', 'alu', 'branch'] }, [
    'li t0, 0',
    'li t3, 3',
    `${ns}_loop:`,
    'lw t1, 0(a0)',
    'mul t1, t1, t3',
    'addi t1, t1, 1',
    'srli t1, t1, 1',
    'add t0, t0, t1',
    'addi a0, a0, 4',
    'addi a1, a1, -1',
    `bne a1, zero, ${ns}_loop`,
    'mv a0, t0',
    'ret',
  ]);

// ---------- image ----------

/** Shrink the a1 x a1 byte image at a0 to half the size, averaging each 2 x 2 block, and return the sum of the new pixels. Byte loads, adds and a shift. */
export const downsample = (ns: string): Kernel =>
  defineKernel({ name: 'downsample', ns, mix: ['mem', 'alu', 'branch'] }, [
    'srli t0, a1, 1',
    'li a3, 0',
    `${ns}_row:`,
    'add t2, a0, a1',
    'mv t3, a0',
    `${ns}_col:`,
    'lbu a2, 0(t3)',
    'lbu t4, 1(t3)',
    'add a2, a2, t4',
    'add t1, t3, a1',
    'lbu t4, 0(t1)',
    'add a2, a2, t4',
    'lbu t4, 1(t1)',
    'add a2, a2, t4',
    'srli a2, a2, 2',
    'add a3, a3, a2',
    'addi t3, t3, 2',
    `bne t3, t2, ${ns}_col`,
    'slli t1, a1, 1',
    'add a0, a0, t1',
    'addi t0, t0, -1',
    `bne t0, zero, ${ns}_row`,
    'mv a0, a3',
    'ret',
  ]);
