// What `tools/flicker.mjs` runs inside the page. Playwright sends each function's source alone, so each one holds all it needs.

/**
 * Pans the view sideways by about `px` screen pixels (in the view's own units: the view's height over the screen's height).
 * @param {number} px
 */
export function panBy(px) {
  const board = globalThis.__board;
  if (board === undefined) {
    throw new Error('the page has no board hook');
  }
  const v = board.view();
  const step = (px * v.height) / innerHeight;
  board.jumpRaw({ ...v, x: v.x + step });
}
