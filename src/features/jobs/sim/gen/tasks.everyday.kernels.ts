// The kernels of the everyday jobs (`tasks.everyday.ts`). Same call convention as the library (`kernels.ts`).

import { k as defineKernel } from './kernels';
import type * as kernelTypes from './kernels';

type Kernel = kernelTypes.Kernel;

// ---------- fib: a chain where every step needs the one before ----------

/** a2 steps of (x, y) <- (y, x + y) from x = a0, y = a1; the answer is x in a0. Only additions, each waiting for the last: a wide CPU gains nothing, forwarding does. */
export const fibLoop = (ns: string): Kernel =>
  defineKernel({ name: 'fib_loop', ns, mix: ['alu', 'branch'] }, [
    `${ns}_loop:`,
    'add t0, a0, a1',
    'mv a0, a1',
    'mv a1, t0',
    'addi a2, a2, -1',
    `bne a2, zero, ${ns}_loop`,
    'ret',
  ]);

// ---------- gcd: subtract the smaller from the larger, the branch goes either way ----------

/** The sum of the greatest common divisors of the a1 pairs of words at a0, by repeated subtraction (no divide): which branch is taken depends on the data. */
export const gcdSum = (ns: string): Kernel =>
  defineKernel({ name: 'gcd_sum', ns, mix: ['alu', 'mem', 'branch'] }, [
    'li t0, 0',
    `${ns}_pair:`,
    'lw t1, 0(a0)',
    'lw t2, 4(a0)',
    `${ns}_step:`,
    `beq t1, t2, ${ns}_found`,
    `blt t1, t2, ${ns}_less`,
    'sub t1, t1, t2',
    `j ${ns}_step`,
    `${ns}_less:`,
    'sub t2, t2, t1',
    `j ${ns}_step`,
    `${ns}_found:`,
    'add t0, t0, t1',
    'addi a0, a0, 8',
    'addi a1, a1, -1',
    `bne a1, zero, ${ns}_pair`,
    'mv a0, t0',
    'ret',
  ]);

// ---------- popcount: shift and test, once per bit ----------

/** Count the set bits of the a1 words at a0: a loop of shifts that ends when the word is empty, so its length follows the data. */
export const popCount = (ns: string): Kernel =>
  defineKernel({ name: 'pop_count', ns, mix: ['alu', 'mem', 'branch'] }, [
    'li t0, 0',
    `${ns}_word:`,
    'lw t1, 0(a0)',
    `${ns}_bit:`,
    `beq t1, zero, ${ns}_next`,
    'andi t2, t1, 1',
    'add t0, t0, t2',
    'srli t1, t1, 1',
    `j ${ns}_bit`,
    `${ns}_next:`,
    'addi a0, a0, 4',
    'addi a1, a1, -1',
    `bne a1, zero, ${ns}_word`,
    'mv a0, t0',
    'ret',
  ]);

// ---------- sort: loads and stores that move data around ----------

/** Copy the a2 words at a1 to a0, insertion-sort them there, and return the sum of (position + 1) times value: it only comes out right if every word is in place. */
export const insertSort = (ns: string): Kernel =>
  defineKernel({ name: 'insert_sort', ns, mix: ['mem', 'mul', 'alu', 'branch'] }, [
    'mv t0, a0',
    'mv t1, a1',
    'mv t2, a2',
    `${ns}_copy:`,
    'lw t3, 0(t1)',
    'sw t3, 0(t0)',
    'addi t0, t0, 4',
    'addi t1, t1, 4',
    'addi t2, t2, -1',
    `bne t2, zero, ${ns}_copy`,
    'li t0, 1',
    `${ns}_outer:`,
    `bge t0, a2, ${ns}_sum`,
    'slli t1, t0, 2',
    'add t1, t1, a0',
    'lw t2, 0(t1)',
    'mv t3, t0',
    `${ns}_inner:`,
    `beq t3, zero, ${ns}_place`,
    'lw t4, -4(t1)',
    `bge t2, t4, ${ns}_place`,
    'sw t4, 0(t1)',
    'addi t1, t1, -4',
    'addi t3, t3, -1',
    `j ${ns}_inner`,
    `${ns}_place:`,
    'sw t2, 0(t1)',
    'addi t0, t0, 1',
    `j ${ns}_outer`,
    `${ns}_sum:`,
    'li t0, 0',
    'li t1, 1',
    'mv t2, a0',
    `${ns}_add:`,
    'lw t3, 0(t2)',
    'mul t3, t3, t1',
    'add t0, t0, t3',
    'addi t2, t2, 4',
    'addi t1, t1, 1',
    'addi a2, a2, -1',
    `bne a2, zero, ${ns}_add`,
    'mv a0, t0',
    'ret',
  ]);

// ---------- matmul: three loops of multiply-and-add ----------

/** The sum of every element of the product of the n x n matrices at a0 and a1 (n in a2), computed element by element. All nine working registers are in use. */
export const matMul = (ns: string): Kernel =>
  defineKernel({ name: 'mat_mul', ns, mix: ['mul', 'mem', 'alu', 'branch'] }, [
    'li a3, 0',
    'li t0, 0',
    `${ns}_i:`,
    'li t1, 0',
    `${ns}_j:`,
    'li t2, 0',
    `${ns}_k:`,
    'mul t3, t0, a2',
    'add t3, t3, t2',
    'slli t3, t3, 2',
    'add t3, t3, a0',
    'lw t3, 0(t3)',
    'mul t4, t2, a2',
    'add t4, t4, t1',
    'slli t4, t4, 2',
    'add t4, t4, a1',
    'lw t4, 0(t4)',
    'mul t3, t3, t4',
    'add a3, a3, t3',
    'addi t2, t2, 1',
    `bne t2, a2, ${ns}_k`,
    'addi t1, t1, 1',
    `bne t1, a2, ${ns}_j`,
    'addi t0, t0, 1',
    `bne t0, a2, ${ns}_i`,
    'mv a0, a3',
    'ret',
  ]);

// ---------- reverse: bytes written backwards, straight onto the display ----------

/** Write the a2 bytes at a1 to the display starting at a0, last byte first. One word per row, a row per unit of scale. */
export const reverseCopy = (ns: string): Kernel =>
  defineKernel({ name: 'reverse_copy', ns, mix: ['mem', 'alu', 'branch', 'io'] }, [
    'add t0, a0, a2',
    'addi t0, t0, -1',
    `${ns}_loop:`,
    'lbu t1, 0(a1)',
    'sb t1, 0(t0)',
    'addi a1, a1, 1',
    'addi t0, t0, -1',
    'addi a2, a2, -1',
    `bne a2, zero, ${ns}_loop`,
    'ret',
  ]);

// ---------- crc: a loop over the bits, a branch on each ----------

/** The CRC-32 (reflected, polynomial 0xEDB88320) of the a1 words at a0, a bit at a time: 32 shifts per word, and whether the polynomial is mixed in follows the bit. */
export const crc32 = (ns: string): Kernel =>
  defineKernel({ name: 'crc32', ns, mix: ['alu', 'mem', 'branch'] }, [
    'li t0, -1',
    'li t1, 3988292384',
    `${ns}_word:`,
    'lw t2, 0(a0)',
    'xor t0, t0, t2',
    'li t3, 32',
    `${ns}_bit:`,
    'andi t4, t0, 1',
    'srli t0, t0, 1',
    `beq t4, zero, ${ns}_skip`,
    'xor t0, t0, t1',
    `${ns}_skip:`,
    'addi t3, t3, -1',
    `bne t3, zero, ${ns}_bit`,
    'addi a0, a0, 4',
    'addi a1, a1, -1',
    `bne a1, zero, ${ns}_word`,
    'xori a0, t0, -1',
    'ret',
  ]);
