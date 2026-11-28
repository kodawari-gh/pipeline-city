// The outline of an address range over a chip's grid of pages (ramview.ts draws it round a program's memory). Pure data; tested in ramlayout.test.ts.

/** The window a chip shows of a range: its first and past-the-last unit, and how many it lays to a row. */
interface ChipWindow {
  lo: number;
  hi: number;
  cols: number;
}

/**
 * The outline of the range [lo, hi) laid out `cols` to a row starting at the chip's `lo` (any unit: pages for the chip's tiles), in units of that
 * grid (x 0..cols): a rectangle for a range inside one row, otherwise the shape of a selected text block. Empty when the range misses the chip.
 */
export function spanOutline(lo: number, hi: number, chip: ChipWindow): [number, number][] {
  const { cols } = chip;
  const a = Math.max(lo, chip.lo) - chip.lo;
  const b = Math.min(hi, chip.hi) - chip.lo;
  if (b <= a) {
    return [];
  }
  const ra = Math.floor(a / cols);
  const rb = Math.floor((b - 1) / cols);
  const xa = a % cols;
  const xb = ((b - 1) % cols) + 1;
  if (ra === rb) {
    return [
      [xa, ra],
      [xb, ra],
      [xb, ra + 1],
      [xa, ra + 1],
    ];
  }
  return [
    [xa, ra],
    [cols, ra],
    [cols, rb],
    [xb, rb],
    [xb, rb + 1],
    [0, rb + 1],
    [0, ra + 1],
    [xa, ra + 1],
  ];
}
