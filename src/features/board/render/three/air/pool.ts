// The store of the air's particles: structure of arrays, no allocation per step. A particle that goes is replaced by the last one.
import { elem } from './elem';
import type { V3 } from './grid';
import { AIR, EXHAUST, INTAKE, TRAIL } from './partConst';

export class ParticlePool {
  count = 0;
  /** Each particle's trail: `TRAIL` points of x, y, z, the head first. */
  readonly P: Float32Array;
  readonly T: Float32Array;
  /** The fade of each (0 to 1). */
  readonly A: Float32Array;
  readonly K: Uint8Array;
  protected readonly age: Float32Array;
  protected readonly life: Float32Array;
  protected readonly tick: Float32Array;
  protected readonly eddy: Float32Array;
  /** A jet: the speed it left at. A draw-in: the speed at its intake. */
  protected readonly at: Float32Array;
  /** A jet: its direction. A draw-in: the point on the wall it is drawn to. */
  protected readonly aux: Float32Array;
  /** How many particles there are of each kind (by its number). */
  protected readonly held = new Int32Array(INTAKE + 1);
  private seed: number;

  constructor(
    readonly cap: number,
    seed: number,
  ) {
    this.P = new Float32Array(cap * TRAIL * 3);
    this.T = new Float32Array(cap);
    this.A = new Float32Array(cap);
    this.K = new Uint8Array(cap);
    this.age = new Float32Array(cap);
    this.life = new Float32Array(cap);
    this.tick = new Float32Array(cap);
    this.eddy = new Float32Array(cap * 3);
    this.at = new Float32Array(cap);
    this.aux = new Float32Array(cap * 3);
    this.seed = seed >>> 0 || 1;
  }

  protected rand(): number {
    // mulberry32
    this.seed = (this.seed + 0x6d_2b_79_f5) >>> 0;
    let t = this.seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  }

  protected gauss(): number {
    return (this.rand() + this.rand() + this.rand() - 1.5) * 2;
  }

  private tally(kind: number, by: number): void {
    if (kind === AIR || kind === EXHAUST || kind === INTAKE) {
      this.held[kind] = elem(this.held, kind) + by;
    }
  }

  /** Make particle `i` another kind. */
  protected become(i: number, kind: number): void {
    this.tally(elem(this.K, i), -1);
    this.K[i] = kind;
    this.tally(kind, 1);
  }

  protected drop(kind: number): void {
    for (let i = this.count - 1; i >= 0; i--) {
      if (this.K[i] === kind) {
        this.remove(i);
      }
    }
  }

  /** A new particle's place in the arrays, or -1 with the pool full. */
  protected slot(kind: number, life: number, T: number): number {
    if (this.count >= this.cap) {
      return -1;
    }
    const i = this.count++;
    this.K[i] = kind;
    this.T[i] = T;
    this.age[i] = 0;
    this.life[i] = life;
    this.tick[i] = 0;
    this.A[i] = 0;
    this.eddy.fill(0, 3 * i, 3 * i + 3);
    this.tally(kind, 1);
    return i;
  }

  protected remove(i: number): void {
    this.tally(elem(this.K, i), -1);
    const last = --this.count;
    if (i !== last) {
      this.K.copyWithin(i, last, last + 1);
      this.T.copyWithin(i, last, last + 1);
      this.A.copyWithin(i, last, last + 1);
      this.age.copyWithin(i, last, last + 1);
      this.life.copyWithin(i, last, last + 1);
      this.tick.copyWithin(i, last, last + 1);
      this.at.copyWithin(i, last, last + 1);
      this.eddy.copyWithin(3 * i, 3 * last, 3 * last + 3);
      this.aux.copyWithin(3 * i, 3 * last, 3 * last + 3);
      this.P.copyWithin(i * TRAIL * 3, last * TRAIL * 3, (last + 1) * TRAIL * 3);
    }
  }

  /** Set a particle's whole trail on one point. */
  protected put(i: number, [x, y, z]: Readonly<V3>): void {
    const o = i * TRAIL * 3;
    for (let k = 0; k < TRAIL; k++) {
      this.P[o + 3 * k] = x;
      this.P[o + 3 * k + 1] = y;
      this.P[o + 3 * k + 2] = z;
    }
  }
}
