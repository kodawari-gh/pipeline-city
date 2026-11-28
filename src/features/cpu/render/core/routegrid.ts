// The grid the channel router searches: which cells of the die are blocked by a block, which a wire already uses, and a block's ports.
import type * as cpuplan from './cpuplan';

const STEP = 6;
/** How far a wire keeps off a block. */
const CLEAR = 2;
/** How far a wire keeps off the die's own border. */
const MARGIN = 18;

/** A free cell just outside a block's edge, and the side of the block it faces (the index of a direction: N E S W). */
export interface Port {
  cell: number;
  side: number;
}

interface Span {
  i0: number;
  i1: number;
  j0: number;
  j1: number;
}

/** The side of `r` a point just outside it faces, or undefined where it faces no side. */
function facing(r: cpuplan.Rect, [x, y]: cpuplan.Pt): number | undefined {
  const reach = CLEAR + STEP;
  const inX = x >= r.x + 3 && x <= r.x + r.w - 3;
  const inY = y >= r.y + 3 && y <= r.y + r.h - 3;
  if (inX && y < r.y && y >= r.y - reach) {
    return 0;
  }
  if (inX && y > r.y + r.h && y <= r.y + r.h + reach) {
    return 2;
  }
  if (inY && x > r.x + r.w && x <= r.x + r.w + reach) {
    return 1;
  }
  return inY && x < r.x && x >= r.x - reach ? 3 : undefined;
}

export class RouteGrid {
  readonly cols: number;
  readonly rows: number;
  readonly blocked: Uint8Array;
  readonly used: Uint8Array;

  constructor(private readonly die: cpuplan.Rect) {
    this.cols = Math.floor(die.w / STEP);
    this.rows = Math.floor(die.h / STEP);
    this.blocked = new Uint8Array(this.cols * this.rows);
    this.used = new Uint8Array(this.cols * this.rows);
    this.blockBorder();
  }

  /** The die position of a cell. */
  point(cell: number): cpuplan.Pt {
    const i = cell % this.cols;
    const j = Math.floor(cell / this.cols);
    return [this.die.x + 3 + i * STEP, this.die.y + 3 + j * STEP];
  }

  /** The steps between a cell and the nearest point of `r`. */
  distance(cell: number, r: cpuplan.Rect): number {
    const [x, y] = this.point(cell);
    const dx = Math.max(r.x - x, 0, x - (r.x + r.w));
    const dy = Math.max(r.y - y, 0, y - (r.y + r.h));
    return (dx + dy) / STEP;
  }

  /** Block the cells a block covers, with its clearance. */
  block(r: cpuplan.Rect): void {
    const span = {
      i0: Math.max(0, Math.floor((r.x - CLEAR - this.die.x) / STEP) - 1),
      i1: Math.min(this.cols - 1, Math.ceil((r.x + r.w + CLEAR - this.die.x) / STEP) + 1),
      j0: Math.max(0, Math.floor((r.y - CLEAR - this.die.y) / STEP) - 1),
      j1: Math.min(this.rows - 1, Math.ceil((r.y + r.h + CLEAR - this.die.y) / STEP) + 1),
    };
    for (const cell of this.cells(span)) {
      const [x, y] = this.point(cell);
      if (x > r.x - CLEAR && x < r.x + r.w + CLEAR && y > r.y - CLEAR && y < r.y + r.h + CLEAR) {
        this.blocked[cell] = 1;
      }
    }
  }

  /** The free cells just outside a block's edges, facing out, inside the span of the side. */
  ports(r: cpuplan.Rect): Port[] {
    const reach = CLEAR + STEP;
    const span = {
      i0: Math.max(0, Math.floor((r.x - reach - this.die.x) / STEP)),
      i1: Math.min(this.cols - 1, Math.ceil((r.x + r.w + reach - this.die.x) / STEP)),
      j0: Math.max(0, Math.floor((r.y - reach - this.die.y) / STEP)),
      j1: Math.min(this.rows - 1, Math.ceil((r.y + r.h + reach - this.die.y) / STEP)),
    };
    const out: Port[] = [];
    for (const cell of this.cells(span)) {
      if (this.blocked[cell] === 1) {
        continue;
      }
      const side = facing(r, this.point(cell));
      if (side !== undefined) {
        out.push({ cell, side });
      }
    }
    return out;
  }

  /** Where a port's wire meets the edge of its block. */
  onEdge(r: cpuplan.Rect, port: Port): cpuplan.Pt {
    const [x, y] = this.point(port.cell);
    switch (port.side) {
      case 0: {
        return [x, r.y];
      }
      case 2: {
        return [x, r.y + r.h];
      }
      case 1: {
        return [r.x + r.w, y];
      }
      default: {
        return [r.x, y];
      }
    }
  }

  /** The cells of a span, row by row. */
  private *cells({ i0, i1, j0, j1 }: Span): Generator<number> {
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        yield j * this.cols + i;
      }
    }
  }

  private blockBorder(): void {
    const { die } = this;
    for (const cell of this.blocked.keys()) {
      const [x, y] = this.point(cell);
      if (x < die.x + MARGIN || y < die.y + MARGIN || x > die.x + die.w - MARGIN || y > die.y + die.h - MARGIN) {
        this.blocked[cell] = 1;
      }
    }
  }
}
