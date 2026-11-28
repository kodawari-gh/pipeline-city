// The memory-bound jobs beyond the scan and the in-memory index: each walks memory in a different pattern (a chain of dependent loads, a straight copy, loads
// that overlap, a column write, flags in bytes, scattered probes), so each is limited by a different part of the memory system. They work in the scratch
// buffer at BUF_BASE, except the hash table, which lives in the big heap at HEAP_BASE like the index does. docs/JOBS.md lists them with their levels.
// Their kernels are in `tasks.memory.kernels.ts`.

import { Builder, BUF_BASE, BUF_LIMIT } from './build';
import type * as buildTypes from './build';
import * as K from './kernels';
import { closeLine, hash5, openLine, pow2 } from './lines';
import {
  PHI,
  TABLE_WORDS,
  chaseBuild,
  chaseWalk,
  copyBlock,
  hashFind,
  hashInsert,
  sieveCount,
  stencil3,
  transposeK,
  weightedSum,
  zeroWords,
} from './tasks.memory.kernels';

/** The heap the big jobs use: virtual 0x10000 up (the same value as `HEAP_BASE` in templates.data.ts). */
const HEAP = 0x1_00_00;

function fits(bytes: number): void {
  if (BUF_BASE + bytes > BUF_LIMIT) {
    throw new RangeError("scale too large for this job's buffer");
  }
}

// ---------- chase ----------

const memChase: buildTypes.TemplateFn = (_rng, p) => {
  const b = new Builder();
  const nodes = 32 * pow2(p.scale),
    steps = 2 * nodes + 1;
  fits(nodes * 64);
  let at = 0;
  for (let i = 0; i < steps; i++) {
    at = (5 * at + 1) & (nodes - 1);
  }
  const o = openLine(b, p, { label: 'chase ' });
  const build = b.add(chaseBuild(b.ns('build')), nodes * 64);
  b.emit(`li a0, ${BUF_BASE}`, `li a1, ${nodes}`, `call ${build}`);
  const walk = b.add(chaseWalk(b.ns('walk')), nodes * 64);
  b.emit(`li a0, ${BUF_BASE}`, `li a1, ${steps}`, `call ${walk}`);
  b.emit(`li t0, ${BUF_BASE}`, 'sub a0, a0, t0', 'srli a0, a0, 6');
  return closeLine(o, 'mem.chase request', at);
};

// ---------- stream: a straight copy, then a hash of the copy ----------

const memStream: buildTypes.TemplateFn = (rng, p) => {
  const b = new Builder();
  const words = 32 * p.scale,
    start = 1 + rng.nextInt(9);
  fits(8 * words);
  const dst = BUF_BASE + 4 * words;
  let h = 5381;
  for (let i = 0; i < words; i++) {
    h = hash5(h, start + 3 * i);
  }
  const o = openLine(b, p, { label: 'stream ' });
  const fill = b.add(K.fillStride(b.ns('fill'), 4), 4 * words);
  b.emit(`li a0, ${BUF_BASE}`, `li a1, ${words}`, `li a2, ${start}`, `call ${fill}`);
  const copy = b.add(copyBlock(b.ns('copy')), 8 * words);
  b.emit(`li a0, ${dst}`, `li a1, ${BUF_BASE}`, `li a2, ${words}`, `call ${copy}`);
  const checksum = b.add(K.checksum(b.ns('checksum')), 4 * words);
  b.emit(`li a1, ${dst}`, `li a2, ${words}`, `call ${checksum}`);
  return closeLine(o, 'mem.stream request', h);
};

// ---------- stencil ----------

const memStencil: buildTypes.TemplateFn = (rng, p) => {
  const b = new Builder();
  const n = 32 * p.scale,
    start = 1 + rng.nextInt(9);
  fits(8 * n);
  let sum = 0;
  for (let i = 1; i < n - 1; i++) {
    sum += 3 * (start + 3 * i);
  }
  const o = openLine(b, p, { label: 'stencil ' });
  const fill = b.add(K.fillStride(b.ns('fill'), 4), 4 * n);
  b.emit(`li a0, ${BUF_BASE}`, `li a1, ${n}`, `li a2, ${start}`, `call ${fill}`);
  const stencil = b.add(stencil3(b.ns('stencil')), 8 * n);
  b.emit(`li a0, ${BUF_BASE}`, `li a1, ${BUF_BASE + 4 * n}`, `li a2, ${n}`, `call ${stencil}`);
  return closeLine(o, 'mem.stencil request', sum);
};

// ---------- transpose ----------

const memTranspose: buildTypes.TemplateFn = (rng, p) => {
  const b = new Builder();
  const n = 8 * pow2(p.scale),
    cells = n * n,
    start = 1 + rng.nextInt(9);
  fits(8 * cells);
  const dst = BUF_BASE + 4 * cells;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      sum += (start + 3 * (i * n + j)) * (((j * n + i) & 7) + 1);
    }
  }
  const o = openLine(b, p, { label: 'transpose ' });
  const fill = b.add(K.fillStride(b.ns('fill'), 4), 4 * cells);
  b.emit(`li a0, ${BUF_BASE}`, `li a1, ${cells}`, `li a2, ${start}`, `call ${fill}`);
  const transpose = b.add(transposeK(b.ns('transpose')), 8 * cells);
  b.emit(`li a0, ${BUF_BASE}`, `li a1, ${dst}`, `li a2, ${n}`, `call ${transpose}`);
  const weighted = b.add(weightedSum(b.ns('weighted')), 4 * cells);
  b.emit(`li a0, ${dst}`, `li a1, ${cells}`, `call ${weighted}`);
  return closeLine(o, 'mem.transpose request', sum);
};

// ---------- sieve ----------

const memSieve: buildTypes.TemplateFn = (_rng, p) => {
  const b = new Builder();
  const n = 64 * p.scale;
  fits(n);
  const flags = new Uint8Array(n);
  let primes = 0;
  for (let i = 2; i < n; i++) {
    if (flags[i] === 0) {
      primes++;
      for (let j = i * i; j < n; j += i) {
        flags[j] = 1;
      }
    }
  }
  const o = openLine(b, p, { label: 'sieve ' });
  const sieve = b.add(sieveCount(b.ns('sieve')), n);
  b.emit(`li a0, ${BUF_BASE}`, `li a1, ${n}`, `call ${sieve}`);
  return closeLine(o, 'mem.sieve request', primes);
};

// ---------- hashtab ----------

/** The first slot the kernels try for `key`. */
const slot = (key: number): number => Math.imul(key, PHI) >>> 24;

/** The slots the kernels look at in all when they find every key of `list` in the table they filled with it. */
function slotsLooked(list: number[]): number {
  const table = Array.from({ length: TABLE_WORDS }, () => 0);
  for (const key of list) {
    let s = slot(key);
    while (table[s] !== 0) {
      s = (s + 1) & (TABLE_WORDS - 1);
    }
    table[s] = key;
  }
  let looked = 0;
  for (const key of list) {
    let s = slot(key);
    looked++;
    while (table[s] !== key) {
      s = (s + 1) & (TABLE_WORDS - 1);
      looked++;
    }
  }
  return looked;
}

const memHashtab: buildTypes.TemplateFn = (rng, p) => {
  const b = new Builder();
  const n = Math.min(64, 16 * pow2(p.scale)),
    keys = new Set<number>();
  while (keys.size < n) {
    keys.add(1 + rng.nextInt(65_535));
  }
  const list = [...keys];
  const looked = slotsLooked(list);
  const data = b.ns('keys');
  const o = openLine(b, p, { label: 'hash ' });
  const zero = b.add(zeroWords(b.ns('zero')), 4 * TABLE_WORDS);
  b.emit(`li a0, ${HEAP}`, `li a1, ${TABLE_WORDS}`, `call ${zero}`);
  const insert = b.add(hashInsert(b.ns('insert')), 4 * TABLE_WORDS);
  b.emit(`li a0, ${HEAP}`, `la a1, ${data}`, `li a2, ${n}`, `call ${insert}`);
  const find = b.add(hashFind(b.ns('find')), 4 * TABLE_WORDS);
  b.emit(`li a0, ${HEAP}`, `la a1, ${data}`, `li a2, ${n}`, `call ${find}`);
  b.addData([`${data}:`, ...list.map((w) => `  .word ${w}`)]);
  return closeLine(o, 'mem.hashtab request', looked);
};

/** The bytes the hash table job keeps in the heap (for the RAM it needs). */

export const MEMORY_TEMPLATES: Record<string, buildTypes.TemplateFn> = {
  'mem.chase': memChase,
  'mem.stream': memStream,
  'mem.stencil': memStencil,
  'mem.transpose': memTranspose,
  'mem.sieve': memSieve,
  'mem.hashtab': memHashtab,
};
