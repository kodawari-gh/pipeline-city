// What the drives' printed labels share (drive3d.ts, nvme3d.ts): the fonts, a seeded random run, a rounded rectangle and the codes.
export const FONT = '"Segoe UI", "Helvetica Neue", Arial, sans-serif',
  MONO = '"Consolas", "DejaVu Sans Mono", monospace';

export function roundRect(
  c: CanvasRenderingContext2D,
  box: { x: number; y: number; w: number; h: number },
  r: number,
): void {
  const { x, y, w, h } = box;
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

/** A seeded random run (the barcodes and the matrix code are the same on every copy of a stick). */
export const seeded = (s: number): (() => number) => {
  let state = s;
  return () => {
    state = (state * 16_807) % 2_147_483_647;
    return state / 2_147_483_647;
  };
};

export const hash = (t: string): number => {
  let h = 7;
  for (const ch of t) {
    h = (h * 31 + (ch.codePointAt(0) ?? 0)) % 2_147_483_646;
  }
  return h + 1;
};

/** A linear barcode in `ink` over x .. x + w (its quiet zones inside), its digits under it. */
export function barcode(
  c: CanvasRenderingContext2D,
  box: { x: number; y: number; w: number; h: number },
  print: { seed: number; ink: string; digits: string },
): void {
  const { x, y, w, h } = box,
    rnd = seeded(print.seed),
    unit = w / 110;
  c.fillStyle = print.ink;
  for (let u = 6; u < 104;) {
    const bar = 1 + Math.floor(rnd() * 3),
      gap = 1 + Math.floor(rnd() * 3);
    c.fillRect(x + u * unit, y, bar * unit, h);
    u += bar + gap;
  }
  c.font = `500 ${h * 0.28}px ${MONO}`;
  c.textAlign = 'center';
  c.textBaseline = 'top';
  c.fillText(print.digits, x + w / 2, y + h + h * 0.06);
  c.textAlign = 'left';
}

/** Whether the matrix code's cell (i, j) of n is dark: the solid L finder, the clock track, else by chance. */
function matrixCell([i, j]: readonly [number, number], n: number, rnd: () => number): boolean {
  if (i === 0 || j === n - 1) {
    return true;
  }
  if (j === 0) {
    return i % 2 === 0;
  }
  if (i === n - 1) {
    return j % 2 === 1;
  }
  return rnd() > 0.5;
}

/** A matrix code: its solid L finder on the west and south edges, its clock track on the north and east. */
export function matrix(
  c: CanvasRenderingContext2D,
  box: { x: number; y: number; s: number },
  print: { seed: number; ink: string },
): void {
  const n = 16,
    k = box.s / n,
    rnd = seeded(print.seed);
  c.fillStyle = print.ink;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (matrixCell([i, j], n, rnd)) {
        c.fillRect(box.x + i * k, box.y + j * k, k + 0.5, k + 0.5);
      }
    }
  }
}
