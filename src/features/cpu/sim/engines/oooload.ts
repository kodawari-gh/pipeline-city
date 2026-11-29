// LOAD ISSUE: a load waits for every older store of its thread to have executed (conservative disambiguation), then
// forwards from the youngest one that covers it, waits for a partial overlap to commit, or reads the cache. A device or
// faulting access waits until it is the oldest. See ooostate.ts for the class chain.

import { OooExecute } from './oooexecute';
import type { Lane } from './ooolane';
import { HIT_LAT, Os } from './ooostate';
import { F, OP_LB, OP_LW, OP_SW, toInt32 } from './ops';
import { St } from './pool';
import { Counter, SchedWhy } from './view';

function loadSize(op: number): number {
  return op === OP_LW ? 4 : 1;
}

function storeSize(op: number): number {
  return op === OP_SW ? 4 : 1;
}

/** What a load of kind `op` reads at byte `offset` of the word a store is about to write. */
function forwardedValue(op: number, word: number, offset: number): number {
  if (op === OP_LW) {
    return toInt32(word);
  }
  const byte = (word >>> (8 * offset)) & 0xff;
  return op === OP_LB ? (byte << 24) >> 24 : byte;
}

export abstract class OooLoad extends OooExecute {
  /** Why the last load that could not issue has to wait (`SchedWhy`). */
  protected why = 0;

  /**
   * Load issue for position `k` of lane `L`'s ROB: returns the unit latency, or -1 if it must wait (cause in `why`).
   * Fills `res` (and the Missing state for cache misses). Only the thread's own older stores are looked at (the other thread's land in memory when they commit).
   */
  protected issueLoad(L: Lane, k: number, s: number): number {
    if (!this.inRam(s)) {
      return this.deviceLoad(k, s);
    }
    const fwd = this.olderStore(L, k, s);
    if (fwd === null) {
      return this.mustWait(SchedWhy.Memory);
    }
    return fwd >= 0 ? this.forwardLoad(s, fwd) : this.cacheLoad(s);
  }

  private mustWait(why: number): number {
    this.why = why;
    return -1;
  }

  private inRam(s: number): boolean {
    const addr = this.pool.addr[s] ?? 0;
    return this.pool.op[s] === OP_LW ? (addr & 3) === 0 && addr + 4 <= this.ramSize : addr < this.ramSize;
  }

  /** Device / faulting access: only when it is the oldest instruction of its thread, so it is never speculative. */
  private deviceLoad(k: number, s: number): number {
    if (k !== 0) {
      return this.mustWait(SchedWhy.Head);
    }
    this.readMem(s);
    return HIT_LAT;
  }

  /** Read the load's address into its result (the board shows what the CPU reads from a device: a block from a drive, the key, a status). */
  private readMem(s: number): void {
    const addr = this.pool.addr[s] ?? 0;
    this.pool.res[s] = this.load(this.pool.op[s] ?? 0, addr);
    this.logMem(0, addr, this.pool.res[s] ?? 0);
  }

  /** The slot of the youngest older store that overlaps the load, -1 if none; null if the load must wait for one that has not executed or writes a device. */
  private olderStore(L: Lane, k: number, s: number): number | null {
    const addr = this.pool.addr[s] ?? 0;
    const end = addr + loadSize(this.pool.op[s] ?? 0);
    let fwd = -1;
    for (let j = 0; j < k; j++) {
      const js = this.robSlot(L, j);
      const f = this.flagsOf(js);
      if ((f & F.Store) === 0) {
        continue;
      }
      const sa = this.pool.addr[js] ?? 0;
      if (this.ost[js] !== Os.Done || sa >= this.ramSize) {
        return null;
      }
      // An atomic has already written RAM: read it from there, never forward its operand.
      if ((f & F.Amo) !== 0) {
        continue;
      }
      if (sa < end && addr < sa + storeSize(this.pool.op[js] ?? 0)) {
        fwd = js; // youngest overlapping older store wins
      }
    }
    return fwd;
  }

  private forwardLoad(s: number, fwd: number): number {
    const addr = this.pool.addr[s] ?? 0;
    const sa = this.pool.addr[fwd] ?? 0;
    const op = this.pool.op[s] ?? 0;
    const covers = sa <= addr && addr + loadSize(op) <= sa + storeSize(this.pool.op[fwd] ?? 0);
    if (!covers) {
      return this.mustWait(SchedWhy.Memory); // partial overlap: wait for the commit
    }
    this.pool.res[s] = forwardedValue(op, this.pool.b[fwd] ?? 0, addr - sa);
    this.bump(Counter.LoadForwards);
    return HIT_LAT;
  }

  private cacheLoad(s: number): number {
    this.readMem(s);
    const addr = this.pool.addr[s] ?? 0;
    if (this.dHit(addr)) {
      this.bump(Counter.CacheHits);
      return HIT_LAT;
    }
    this.bump(Counter.CacheMisses);
    this.pool.state[s] = (this.pool.state[s] ?? 0) | St.Missing;
    return HIT_LAT + this.missCost(addr);
  }
}
