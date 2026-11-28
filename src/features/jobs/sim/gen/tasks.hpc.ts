// The high-performance compute jobs (docs/MULTICORE.md section 7, docs/JOBS.md): one program for T threads that split the work by their number k (a0) and meet
// at barriers. Each prints `#NN hpc.<kind>=NNNN OK`. Every program is race free (a word is written by one thread or with an atomic, and read by others only after
// a barrier), so the text is the same under any timing. The thread count T is read from a1 at run time, and a program started without it (a1 = 0: the generic
// tests, the plain reference) runs as one thread that does all of it, which gives the same text.
//
// Registers: a0 = k, a1 = T (1 if none), a2 = log2 T stay as they are; the rest is free until the print. Shared words: the barrier counter (THREAD_SYNC) counts
// arrivals and never goes back, so barrier number n is passed when it reaches n x T; the total (THREAD_TOTAL) is the sum of the threads' partial results.
//
// The shared parts are in `tasks.hpc.thread.ts`, the programs in `tasks.hpc.kernels.ts` and `tasks.hpc.stages.kernels.ts`, the expected answers in
// `tasks.hpc.ref.ts`.

import { toInt32 } from '../../../cpu/sim/asm/imm32';
import { must } from '../../../cpu/sim/must';
import { Builder } from './build';
import type * as buildTypes from './build';
import { words } from './lines';
import { matmulAsm, monteCarloAsm, nbodyStepAsm, nbodySumAsm, reduceAsm } from './tasks.hpc.kernels';
import * as ref from './tasks.hpc.ref';
import { bfsLevelAsm, bfsSumAsm, fftStageAsm, fftSumAsm, sortMergeAsm, sortRunAsm } from './tasks.hpc.stages.kernels';
import { THREADS_OF, join, open, show } from './tasks.hpc.thread';

// ---------- reduce: fold a long array into one number ----------

/** Sum of f(a) = a x a + a / 8 over 64 x scale words: the fold of a column of data. */
const hpcReduce: buildTypes.TemplateFn = (rng, p) => {
  const b = new Builder();
  const n = 64 * p.scale,
    vals = Array.from({ length: n }, () => rng.nextInt(1000));
  const total = ref.reduceTotal(vals);
  const data = b.ns('data');
  const o = open(b, p, 'hpc.reduce');
  b.emit(...reduceAsm(n, data), ...join(1));
  b.addData(words(data, vals));
  return show(o, 'hpc.reduce request', { value: total });
};

// ---------- matmul: C = A x B, the rows of C split between the threads ----------

/** An 8 x K by K x 8 product (K = 8 x scale), the rows of A split between the threads; the answer is the sum of C. */
const hpcMatmul: buildTypes.TemplateFn = (rng, p) => {
  const b = new Builder();
  const Kd = 8 * p.scale;
  const A = Array.from({ length: ref.ROWS * Kd }, () => rng.nextInt(16)),
    B = Array.from({ length: Kd * ref.COLS }, () => rng.nextInt(16));
  const total = ref.matmulSum(A, B, Kd);
  const da = b.ns('a'),
    db = b.ns('b');
  const o = open(b, p, 'hpc.matmul');
  b.emit(...matmulAsm(Kd, da, db), ...join(1));
  b.addData([...words(da, A), ...words(db, B)]);
  return show(o, 'hpc.matmul request', { value: total });
};

// ---------- nbody: bodies pulling on each other, a step at a time ----------

/** 16 bodies on a line, `scale` steps: each step every body moves by (sum of (p_j - p_i) x m_j) / 256, from the positions of the step before (two buffers, a barrier between steps). */
const hpcNbody: buildTypes.TemplateFn = (rng, p) => {
  const b = new Builder();
  const n = 16,
    steps = p.scale;
  const pos = Array.from({ length: n }, () => rng.nextInt(1000)),
    mass = Array.from({ length: n }, () => 1 + rng.nextInt(4));
  const total = ref.nbodyTotal(pos, mass, steps);
  const b0 = b.ns('b0'),
    b1 = b.ns('b1');
  const o = open(b, p, 'hpc.nbody');
  const last = steps % 2 === 1 ? b1 : b0;
  b.emit(...nbodyStepAsm(n, steps, { b0, b1 }), ...nbodySumAsm(n, last), ...join(steps + 1));
  const pairs = (xs: number[]) => xs.flatMap((x, i) => [x, must(mass[i], 'mass')]);
  const zeros = pos.map(() => 0);
  const first = pairs(pos),
    second = pairs(zeros);
  b.addData([...words(b0, first), ...words(b1, second)]);
  return show(o, 'hpc.nbody request', { value: total });
};

// ---------- montecarlo: how many random points land inside the quarter circle ----------

/** 256 x scale points from a multiplicative hash of their number (so the count does not depend on how many threads split them); the answer is the count inside the circle. */
const hpcMonteCarlo: buildTypes.TemplateFn = (_rng, p) => {
  const b = new Builder();
  const n = 256 * p.scale;
  const hits = ref.monteCarloHits(n);
  const o = open(b, p, 'hpc.montecarlo');
  b.emit(...monteCarloAsm(n), ...join(1));
  return show(o, 'hpc.montecarlo request', { value: hits });
};

// ---------- sort: each thread sorts its part, thread 0 merges the runs ----------

/** 16 x scale words, bubble sort of each thread's quarter, then thread 0 merges the runs and adds up value x (position + 1). */
const hpcSort: buildTypes.TemplateFn = (rng, p) => {
  const b = new Builder();
  const n = 16 * p.scale,
    vals = Array.from({ length: n }, () => rng.nextInt(1000));
  const sorted = [...vals].toSorted((x, y) => x - y);
  const total = ref.rankSum(sorted);
  const data = b.ns('data');
  const o = open(b, p, 'hpc.sort');
  b.emit(...sortRunAsm(n, data), ...join(1), ...sortMergeAsm(n, data));
  b.addData(words(data, vals));
  return show(o, 'hpc.sort request', { value: total, fromTotal: false });
};

// ---------- bfs: levels of a graph, a barrier after each ----------

/** A graph of 32 x scale vertices, each with two in-edges (the first from a lower vertex, so all are reachable from 0): breadth-first levels, every thread settling its own vertices each level. The answer is the sum of the levels. */
const hpcBfs: buildTypes.TemplateFn = (rng, p) => {
  const b = new Builder();
  const n = 32 * p.scale;
  const pred1 = Array.from({ length: n }, (_, v) => (v === 0 ? 0 : rng.nextInt(v))),
    pred2 = Array.from({ length: n }, () => rng.nextInt(n));
  const { dist, depth } = ref.bfsLevels(pred1, pred2);
  let total = 0;
  for (const d of dist) {
    total = toInt32(total + d);
  }
  const nodes = b.ns('nodes');
  const o = open(b, p, 'hpc.bfs');
  b.emit(...bfsLevelAsm(n, depth, nodes), ...bfsSumAsm(n, nodes), ...join(depth + 1));
  const records = dist.flatMap((_, v) => [v === 0 ? 0 : -1, must(pred1[v], 'edge') * 12, must(pred2[v], 'edge') * 12]);
  b.addData(words(nodes, records));
  return show(o, 'hpc.bfs request', { value: total });
};

// ---------- fft: log n stages of butterflies, a barrier after each ----------

/** The words the fft job transforms: more at the higher scales. */
function fftSize(scale: number): number {
  if (scale >= 7) {
    return 256;
  }
  return scale >= 4 ? 128 : 64;
}

/** The Walsh-Hadamard transform (the butterflies of an FFT without the twiddles, so it stays in integers) of 64 to 256 words, each stage split between the threads; the answer is the sum of x[i] x (i + 1). */
const hpcFft: buildTypes.TemplateFn = (rng, p) => {
  const b = new Builder();
  const n = fftSize(p.scale),
    stages = Math.log2(n);
  const x = Array.from({ length: n }, () => rng.nextInt(16));
  const total = ref.rankSum(ref.walshHadamard(x));
  const data = b.ns('x');
  const o = open(b, p, 'hpc.fft');
  b.emit(...fftStageAsm(n, stages, data), ...fftSumAsm(n, data), ...join(stages + 1));
  b.addData(words(data, x));
  return show(o, 'hpc.fft request', { value: total });
};

export const HPC_TEMPLATES: Record<string, buildTypes.TemplateFn> = {
  'hpc.reduce': hpcReduce,
  'hpc.matmul': hpcMatmul,
  'hpc.nbody': hpcNbody,
  'hpc.montecarlo': hpcMonteCarlo,
  'hpc.sort': hpcSort,
  'hpc.bfs': hpcBfs,
  'hpc.fft': hpcFft,
};

/** Threads each kind runs (the OS makes this many contexts). */
export const HPC_THREADS: Readonly<Record<string, number>> = Object.fromEntries(
  Object.entries(THREADS_OF).map(([h, t]) => [h.replace(' request', ''), t]),
);
