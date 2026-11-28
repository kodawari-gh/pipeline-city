import { DISPLAY_BASE, DISPLAY_COLS, DISPLAY_ROWS, DISPLAY_SIZE } from '../memmap';
import type { Rate } from './clock';
import type { Device } from './device';

/**
 * Memory-mapped text framebuffer: cols x rows ASCII bytes, row-major.
 * With writeLatency > 0 each write takes that many display ticks to land, one at a time, in order.
 * Reads return what has landed so far.
 */
export class Display implements Device {
  readonly name = 'display';
  readonly base = DISPLAY_BASE;
  readonly size = DISPLAY_SIZE;
  readonly cells = new Uint8Array(DISPLAY_SIZE);
  private readonly queue: { addr: number; val: number }[] = [];
  private countdown = 0;
  /** False while no monitor is wired up: writes go nowhere (the game sets this; default true). */
  connected = true;

  readonly cols: number;
  readonly rows: number;

  readonly clock: Rate;

  constructor(
    clock?: Rate,
    readonly writeLatency = 0,
    grid: { cols?: number; rows?: number } = {},
  ) {
    this.clock = clock ?? { mul: 1, div: 1 };
    this.cols = grid.cols ?? DISPLAY_COLS;
    this.rows = grid.rows ?? DISPLAY_ROWS;
  }

  /** Rows the access in progress is moved down (the row base of the core making it, set by the machine; none by default). */
  // oxlint-disable-next-line class-methods-use-this -- the default of a hook the machine replaces
  rowShift: () => number = () => 0;

  /** The cell a bus access lands on, or -1 when the row base pushes it off the screen. */
  private at(addr: number): number {
    const a = addr + this.rowShift() * this.cols;
    return a >= 0 && a < this.cells.length ? a : -1;
  }

  read(addr: number): number {
    const a = this.at(addr);
    return a < 0 ? 0 : (this.cells[a] ?? 0);
  }

  write(addr: number, val: number): void {
    if (!this.connected) {
      return;
    }
    const a = this.at(addr);
    if (a < 0) {
      return;
    }
    if (this.writeLatency <= 0) {
      this.cells[a] = val & 0xff;
    } else {
      this.queue.push({ addr: a, val: val & 0xff });
    }
  }

  /** Writes accepted but not yet landed. */
  get pending(): number {
    return this.queue.length;
  }

  /** Blank the screen and drop queued writes (the game does this when a request starts or restarts). */
  clear(): void {
    this.cells.fill(0);
    this.queue.length = 0;
    this.countdown = 0;
  }

  tick(): void {
    if (this.queue.length === 0) {
      return;
    }
    if (++this.countdown >= this.writeLatency) {
      this.countdown = 0;
      const w = this.queue.shift();
      if (w) {
        this.cells[w.addr] = w.val;
      }
    }
  }

  /** Put text on the screen at once (the PCH's own POST error messages, no CPU involved). Replaces the contents. */
  setText(lines: string[]): void {
    this.clear();
    for (const [y, line] of lines.slice(0, this.rows).entries()) {
      for (let x = 0; x < Math.min(line.length, this.cols); x++) {
        // oxlint-disable-next-line unicorn/prefer-code-point -- a cell takes the low byte of one UTF-16 unit
        this.cells[y * this.cols + x] = line.charCodeAt(x) & 0xff;
      }
    }
  }

  /** Rows of text (NUL shown as space, trailing spaces trimmed, trailing empty rows dropped). */
  text(): string {
    const rows: string[] = [];
    for (let y = 0; y < this.rows; y++) {
      let s = '';
      for (let x = 0; x < this.cols; x++) {
        const b = this.cells[y * this.cols + x] ?? 0;
        s += b === 0 ? ' ' : String.fromCodePoint(b);
      }
      rows.push(s.trimEnd());
    }
    while (rows.length > 0 && rows.at(-1) === '') {
      rows.pop();
    }
    return rows.join('\n');
  }
}
