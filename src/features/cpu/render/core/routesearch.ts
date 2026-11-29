// The path search of the channel router: A* over (cell, heading) states, where a turn and a used cell cost extra.
import type * as cpuplan from './cpuplan';
import type { Port, RouteGrid } from './routegrid';
import { RouteHeap } from './routeheap';

const DIRS: cpuplan.Pt[] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
]; // N E S W

/** One link to route: where it may start, and the ports and the block it must reach. */
export interface Hunt {
  src: Port[];
  /** The target ports by cell. */
  target: ReadonlyMap<number, Port>;
  goal: cpuplan.Rect;
}

/** A found path: its cells in order, and the heading it leaves the first one with. */
export interface Path {
  cells: number[];
  heading: number;
}

/** Searches one grid; the scratch arrays are shared by every link. A state is `cell * 4 + heading`. */
export class RouteSearch {
  private readonly dist: Float64Array;
  private readonly prev: Int32Array;

  constructor(private readonly grid: RouteGrid) {
    this.dist = new Float64Array(grid.cols * grid.rows * 4);
    this.prev = new Int32Array(grid.cols * grid.rows * 4);
  }

  /** The cheapest path from a source port to a target port, or undefined when there is none. */
  run({ src, target, goal }: Hunt): Path | undefined {
    this.dist.fill(Infinity);
    const heap = new RouteHeap();
    for (const p of src) {
      const state = p.cell * 4 + p.side;
      this.dist[state] = 0;
      this.prev[state] = -1;
      heap.push(this.grid.distance(p.cell, goal), state);
    }
    while (heap.size > 0) {
      const state = heap.pop();
      if (target.has(Math.floor(state / 4))) {
        return this.trace(state);
      }
      this.expand(heap, state, goal);
    }
    return undefined;
  }

  /** The neighbour of a cell in direction `heading`, or undefined where it is off the grid or blocked. */
  private step(cell: number, heading: number): number | undefined {
    const { cols, rows, blocked } = this.grid;
    const [dx, dy] = DIRS[heading] ?? [0, 0];
    const i = (cell % cols) + dx;
    const j = Math.floor(cell / cols) + dy;
    if (i < 0 || j < 0 || i >= cols || j >= rows) {
      return undefined;
    }
    const next = j * cols + i;
    return blocked[next] === 1 ? undefined : next;
  }

  private expand(heap: RouteHeap, state: number, goal: cpuplan.Rect): void {
    const cell = Math.floor(state / 4);
    const d = state % 4;
    const g = this.dist[state] ?? Infinity;
    for (const heading of DIRS.keys()) {
      const next = heading === (d + 2) % 4 ? undefined : this.step(cell, heading);
      if (next === undefined) {
        continue;
      }
      const cost = g + 1 + (heading === d ? 0 : 5) + (this.grid.used[next] === 1 ? 3 : 0);
      const reached = next * 4 + heading;
      if (cost < (this.dist[reached] ?? Infinity)) {
        this.dist[reached] = cost;
        this.prev[reached] = state;
        heap.push(cost + this.grid.distance(next, goal), reached);
      }
    }
  }

  private trace(end: number): Path {
    const states: number[] = [];
    for (let state = end; state >= 0; state = this.prev[state] ?? -1) {
      states.push(state);
    }
    states.reverse();
    const [first = end] = states;
    return { cells: states.map((state) => Math.floor(state / 4)), heading: first % 4 };
  }
}
