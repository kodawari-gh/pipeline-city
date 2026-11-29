/* oxlint-disable unicorn/prefer-math-trunc -- `| 0` wraps to 32 bits, as the kernels do; Math.trunc does not */
/* oxlint-disable typescript/no-non-null-assertion -- every index stays inside its array: the loops are bounded by the sizes the data was made with */
// The answers of the high-performance compute jobs (`tasks.hpc.ts`), computed in TypeScript independently of their programs.

const { imul } = Math;

/** The rows and columns of the matmul job's result. */
export const ROWS = 8;
export const COLS = 8;

/** The multiplier of the Monte Carlo job's hash. */
export const MC_MUL = 0x9e_37_79_b1 | 0;

/** The sum of a x a + a / 8 over the words. */
export function reduceTotal(vals: number[]): number {
  let total = 0;
  for (const a of vals) {
    total = (total + imul(a, a) + (a >>> 3)) | 0;
  }
  return total;
}

/** The sum of every element of the ROWS x inner by inner x COLS product. */
export function matmulSum(left: number[], right: number[], inner: number): number {
  let total = 0;
  for (let i = 0; i < ROWS; i++) {
    for (let j = 0; j < COLS; j++) {
      for (let k = 0; k < inner; k++) {
        total = (total + imul(left[i * inner + k]!, right[k * COLS + j]!)) | 0;
      }
    }
  }
  return total;
}

/** The sum of the bodies' positions after the steps. */
export function nbodyTotal(pos: number[], mass: number[], steps: number): number {
  let cur = [...pos];
  for (let s = 0; s < steps; s++) {
    cur = nbodyStep(cur, mass);
  }
  return cur.reduce((a, v) => (a + v) | 0, 0);
}

/** One step: every body moves by a share of the pull of all the bodies. */
function nbodyStep(cur: readonly number[], mass: number[]): number[] {
  return cur.map((pi) => (pi + (cur.reduce((acc, pj, j) => (acc + imul(pj - pi, mass[j]!)) | 0, 0) >> 8)) | 0);
}

/** How many of the first n points fall inside the quarter circle. */
export function monteCarloHits(n: number): number {
  let hits = 0;
  for (let i = 0; i < n; i++) {
    const h = imul(i + 1, MC_MUL) >>> 0,
      x = h >>> 24,
      y = (h >>> 16) & 255;
    if (x * x + y * y < 65_536) {
      hits++;
    }
  }
  return hits;
}

/** The sum of x[i] x (i + 1). */
export function rankSum(xs: number[]): number {
  let total = 0;
  for (const [i, v] of xs.entries()) {
    total = (total + imul(v, i + 1)) | 0;
  }
  return total;
}

/** Breadth-first levels from vertex 0 over the two in-edges of each vertex (-1: not reached), and the deepest level. */
export function bfsLevels(pred1: number[], pred2: number[]): { dist: number[]; depth: number } {
  const n = pred1.length;
  const dist: number[] = Array.from({ length: n }, (_, v) => (v === 0 ? 0 : -1));
  let depth = 0;
  for (let level = 1; ; level++) {
    const next = [...dist];
    let any = false;
    for (let v = 0; v < n; v++) {
      if (dist[v]! < 0 && (dist[pred1[v]!] === level - 1 || dist[pred2[v]!] === level - 1)) {
        next[v] = level;
        any = true;
      }
    }
    if (!any) {
      break;
    }
    dist.splice(0, n, ...next);
    depth = level;
  }
  return { dist, depth };
}

/** The Walsh-Hadamard transform of x (a power of two long). */
export function walshHadamard(x: number[]): number[] {
  const n = x.length,
    t = [...x];
  for (let s = 0; s < Math.log2(n); s++) {
    for (let bf = 0; bf < n / 2; bf++) {
      const i = ((bf >> s) << (s + 1)) | (bf & ((1 << s) - 1)),
        j = i + (1 << s);
      const u = t[i]!,
        v = t[j]!;
      t[i] = u + v;
      t[j] = u - v;
    }
  }
  return t;
}
