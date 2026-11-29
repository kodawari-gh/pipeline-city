// The everyday jobs beyond the first three (log, calc, checksum): small programs that need nothing but the CPU and the display, each leaning on
// something different (a dependency chain, unpredictable branches, a shift loop, loads and stores, the multiplier, bytes written backwards, a bit loop).
// docs/JOBS.md lists them with the level each arrives at. Every one prints `#NN label value OK` and computes its answer in TypeScript independently.
// Their kernels are in `tasks.everyday.kernels.ts`.

import { DISPLAY_COLS, DISPLAY_ROWS } from '@/core/sim/memmap';
import { toInt32 } from '../../../cpu/sim/asm/imm32';
import { must } from '../../../cpu/sim/must';
import { Builder, blankRows, emitStatic, layoutLine, pad2, rowAddr, BUF_BASE } from './build';
import type * as buildTypes from './build';
import { closeLine, openLine, packWords, words } from './lines';
import { crc32, fibLoop, gcdSum, insertSort, matMul, popCount, reverseCopy } from './tasks.everyday.kernels';

// ---------- fib ----------

const cliFib: buildTypes.TemplateFn = (rng, p) => {
  const b = new Builder();
  const x0 = rng.nextInt(5),
    y0 = 1 + rng.nextInt(5),
    steps = 8 * p.scale + rng.nextInt(5);
  let x = x0,
    y = y0;
  for (let i = 0; i < steps; i++) {
    [x, y] = [y, toInt32(x + y)];
  }
  const o = openLine(b, p, { label: 'fib=', digits: 2 });
  const fib = b.add(fibLoop(b.ns('fib')));
  b.emit(`li a0, ${x0}`, `li a1, ${y0}`, `li a2, ${steps}`, `call ${fib}`);
  return closeLine(o, 'cli.fib request', x);
};

// ---------- gcd ----------

/** The greatest common divisor by repeated subtraction, as the kernel does it. */
function gcdBySubtraction(a: number, c: number): number {
  let x = a,
    y = c;
  while (x !== y) {
    if (x < y) {
      y -= x;
    } else {
      x -= y;
    }
  }
  return x;
}

const cliGcd: buildTypes.TemplateFn = (rng, p) => {
  const b = new Builder();
  const pairs = 2 * p.scale,
    vals: number[] = [];
  let sum = 0;
  for (let i = 0; i < pairs; i++) {
    const x = 1 + rng.nextInt(60),
      y = 1 + rng.nextInt(60);
    vals.push(x, y);
    sum += gcdBySubtraction(x, y);
  }
  const data = b.ns('data');
  const o = openLine(b, p, { label: 'gcd=', digits: 2 });
  const gcd = b.add(gcdSum(b.ns('gcd')), 8 * pairs);
  b.emit(`la a0, ${data}`, `li a1, ${pairs}`, `call ${gcd}`);
  b.addData(words(data, vals));
  return closeLine(o, 'cli.gcd request', sum);
};

// ---------- popcount ----------

const cliPopcount: buildTypes.TemplateFn = (rng, p) => {
  const b = new Builder();
  const n = 2 * p.scale,
    vals: number[] = [];
  let bits = 0;
  for (let i = 0; i < n; i++) {
    const w = 1 + rng.nextInt(65_535);
    vals.push(w);
    for (let v = w; v; v >>>= 1) {
      bits += v & 1;
    }
  }
  const data = b.ns('data');
  const o = openLine(b, p, { label: 'bits=', digits: 2 });
  const pop = b.add(popCount(b.ns('pop')), 4 * n);
  b.emit(`la a0, ${data}`, `li a1, ${n}`, `call ${pop}`);
  b.addData(words(data, vals));
  return closeLine(o, 'cli.popcount request', bits);
};

// ---------- sort ----------

const cliSort: buildTypes.TemplateFn = (rng, p) => {
  const b = new Builder();
  const n = 6 + 2 * p.scale,
    vals = Array.from({ length: n }, () => rng.nextInt(100));
  const sorted = [...vals].toSorted((x, y) => x - y);
  const check = sorted.reduce((s, v, i) => s + (i + 1) * v, 0);
  const data = b.ns('data');
  const o = openLine(b, p, { label: 'sort ' });
  const sort = b.add(insertSort(b.ns('sort')), 4 * n);
  b.emit(`li a0, ${BUF_BASE}`, `la a1, ${data}`, `li a2, ${n}`, `call ${sort}`);
  b.addData(words(data, vals));
  return closeLine(o, 'cli.sort request', check);
};

// ---------- matmul ----------

/** The sum of every element of the product of two n x n matrices. */
function productSum(left: number[], right: number[], n: number): number {
  let total = 0;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      for (let kk = 0; kk < n; kk++) {
        total += must(left[i * n + kk], 'left element') * must(right[kk * n + j], 'right element');
      }
    }
  }
  return total;
}

const cliMatmul: buildTypes.TemplateFn = (rng, p) => {
  const b = new Builder();
  const n = Math.min(6, 2 + p.scale);
  const A = Array.from({ length: n * n }, () => rng.nextInt(10)),
    B = Array.from({ length: n * n }, () => rng.nextInt(10));
  const total = productSum(A, B, n);
  const dA = b.ns('a'),
    dB = b.ns('b');
  const o = openLine(b, p, { label: `mm${n} ` });
  const mm = b.add(matMul(b.ns('mm')), 8 * n * n);
  b.emit(`la a0, ${dA}`, `la a1, ${dB}`, `li a2, ${n}`, `call ${mm}`);
  b.addData([...words(dA, A), ...words(dB, B)]);
  return closeLine(o, 'cli.matmul request', total);
};

// ---------- reverse ----------

const REVERSE_WORDS = [
  'pipeline',
  'registers',
  'bitstream',
  'scheduler',
  'mnemonic',
  'overflow',
  'firmware',
  'backplane',
  'interrupt',
  'predictor',
];

const cliReverse: buildTypes.TemplateFn = (rng, p) => {
  if (p.row + p.scale > DISPLAY_ROWS) {
    throw new RangeError('scale does not fit on the display');
  }
  const b = new Builder();
  const first = rng.nextInt(REVERSE_WORDS.length),
    prefix = `#${pad2(p.jobId)} rev `;
  const kernel = b.add(reverseCopy(b.ns('rev')));
  const rows: string[] = [],
    data: string[] = [];
  b.emit(`li s0, ${rowAddr(p.row)}`);
  for (let r = 0; r < p.scale; r++) {
    const word = must(REVERSE_WORDS[(first + r) % REVERSE_WORDS.length], 'word'),
      label = b.ns('data');
    const bytes = Array.from(word, (c) => must(c.codePointAt(0), 'character'));
    emitStatic(b, layoutLine([prefix]), r * DISPLAY_COLS);
    b.emit(
      `addi a0, s0, ${r * DISPLAY_COLS + prefix.length}`,
      `la a1, ${label}`,
      `li a2, ${bytes.length}`,
      `call ${kernel}`,
    );
    data.push(...words(label, packWords(bytes)));
    let reversed = '';
    for (const c of word) {
      reversed = c + reversed;
    }
    rows.push(prefix + reversed);
  }
  b.addData(data);
  return b.finish('cli.reverse request', blankRows(p.row) + rows.join('\n'));
};

// ---------- crc ----------

/** CRC-32 (reflected, polynomial 0xEDB88320) over the words, a bit at a time, as the kernel does it. */
function crcOf(vals: number[]): number {
  let crc = 0xff_ff_ff_ff;
  for (const w of vals) {
    crc = (crc ^ w) >>> 0;
    for (let i = 0; i < 32; i++) {
      crc = (crc & 1 ? (crc >>> 1) ^ 0xed_b8_83_20 : crc >>> 1) >>> 0;
    }
  }
  return ~crc >>> 0;
}

const cliCrc: buildTypes.TemplateFn = (rng, p) => {
  const b = new Builder();
  const n = 2 * p.scale,
    vals = Array.from({ length: n }, () => rng.nextU32());
  const crc = crcOf(vals);
  const data = b.ns('data');
  const o = openLine(b, p, { label: 'crc=' });
  const call = b.add(crc32(b.ns('crc')), 4 * n);
  b.emit(`la a0, ${data}`, `li a1, ${n}`, `call ${call}`);
  b.addData(words(data, vals));
  return closeLine(o, 'cli.crc request', crc);
};

export const EVERYDAY_TEMPLATES: Record<string, buildTypes.TemplateFn> = {
  'cli.fib': cliFib,
  'cli.gcd': cliGcd,
  'cli.popcount': cliPopcount,
  'cli.sort': cliSort,
  'cli.matmul': cliMatmul,
  'cli.reverse': cliReverse,
  'cli.crc': cliCrc,
};
