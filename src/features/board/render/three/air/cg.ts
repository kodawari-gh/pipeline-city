// The solver of the air's potential flow (`solve.ts`).
import type { Op } from './op';
import { elem } from './elem';

/** The most steps of one solve. */
const MAX_STEPS = 400;

function dot(a: Float64Array, b: Float64Array): number {
  let s = 0;
  for (let c = 0; c < a.length; c++) {
    s += elem(a, c) * elem(b, c);
  }
  return s;
}

/** z = r / diag. */
function precondition(z: Float64Array, r: Float64Array, diag: Float64Array): void {
  for (let c = 0; c < z.length; c++) {
    z[c] = elem(r, c) / elem(diag, c);
  }
}

/** A preconditioned conjugate gradient that runs a few steps at a time. */
export class Cg {
  readonly x: Float64Array;
  private readonly r: Float64Array;
  private readonly z: Float64Array;
  private readonly p: Float64Array;
  private readonly q: Float64Array;
  private rz = 0;
  private readonly bn: number;
  iters = 0;
  done = false;

  constructor(
    private readonly op: Op,
    b: Float64Array,
    private readonly tol = 1e-4,
  ) {
    const N = b.length;
    this.x = new Float64Array(N);
    this.r = Float64Array.from(b);
    this.z = new Float64Array(N);
    this.p = new Float64Array(N);
    this.q = new Float64Array(N);
    this.bn = Math.sqrt(dot(b, b));
    if (this.bn === 0) {
      this.done = true;
      return;
    }
    precondition(this.z, this.r, op.diag);
    this.p.set(this.z);
    this.rz = dot(this.r, this.z);
  }

  /** Run `n` steps (or to the end). Returns whether it is done. */
  step(n: number): boolean {
    const { x, r, z, p, q, op } = this,
      N = x.length;
    for (let it = 0; it < n && !this.done; it++) {
      op.apply(p, q);
      const alpha = this.rz / dot(p, q);
      for (let c = 0; c < N; c++) {
        x[c] = elem(x, c) + alpha * elem(p, c);
        r[c] = elem(r, c) - alpha * elem(q, c);
      }
      this.iters++;
      if (Math.sqrt(dot(r, r)) <= this.tol * this.bn || this.iters >= MAX_STEPS) {
        this.done = true;
        break;
      }
      precondition(z, r, op.diag);
      const rz = dot(r, z),
        beta = rz / this.rz;
      this.rz = rz;
      for (let c = 0; c < N; c++) {
        p[c] = elem(z, c) + beta * elem(p, c);
      }
    }
    return this.done;
  }
}
