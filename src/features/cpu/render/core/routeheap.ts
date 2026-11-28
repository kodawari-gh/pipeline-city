// The open set of the channel router: a binary min-heap of states, equal costs in the order they were pushed.

interface Entry {
  f: number;
  seq: number;
  state: number;
}

const less = (a: Entry, b: Entry): boolean => a.f < b.f || (a.f === b.f && a.seq < b.seq);

export class RouteHeap {
  private readonly entries: Entry[] = [];
  private seq = 0;

  get size(): number {
    return this.entries.length;
  }

  push(f: number, state: number): void {
    this.entries.push({ f, seq: this.seq, state });
    this.seq += 1;
    let i = this.entries.length - 1;
    while (i > 0) {
      const parent = Math.floor((i - 1) / 2);
      if (!this.sift(i, parent)) {
        return;
      }
      i = parent;
    }
  }

  /** The cheapest state, taken off the heap; -1 when it is empty. */
  pop(): number {
    const [top] = this.entries;
    const last = this.entries.pop();
    if (top === undefined || last === undefined) {
      return -1;
    }
    if (this.entries.length > 0) {
      this.entries[0] = last;
      this.sink();
    }
    return top.state;
  }

  /** Swap entry `child` above entry `parent` when it is cheaper. */
  private sift(child: number, parent: number): boolean {
    const c = this.entries[child];
    const p = this.entries[parent];
    if (c === undefined || p === undefined || !less(c, p)) {
      return false;
    }
    this.entries[parent] = c;
    this.entries[child] = p;
    return true;
  }

  private cheaper(i: number, j: number): number {
    const a = this.entries[i];
    const b = this.entries[j];
    return a !== undefined && b !== undefined && less(a, b) ? i : j;
  }

  private sink(): void {
    let i = 0;
    for (;;) {
      const m = this.cheaper(2 * i + 2, this.cheaper(2 * i + 1, i));
      if (m === i) {
        return;
      }
      this.sift(m, i);
      i = m;
    }
  }
}
