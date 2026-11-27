// The page side of `tools/build-tabs-check.mjs`: what one state of the "Build my PC" screen looks like.

/**
 * Page side: the pieces on screen, the pairs that overlap (a piece inside another is not a pair), the pieces that leave the screen.
 * @param {string[]} chrome
 */
export const facts = (chrome) => {
  // oxlint-disable-next-line unicorn/consistent-function-scoping -- the page gets the source of `facts` alone: a helper outside it does not exist there
  const shown = (/** @type {Element} */ e) => {
    if (getComputedStyle(e).display === 'none') {
      return false;
    }
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  /** @type {{ q: string, e: Element, x: number, y: number, r: number, b: number }[]} */
  const items = [];
  for (const q of chrome) {
    for (const e of document.querySelectorAll(q)) {
      if (shown(e)) {
        const r = e.getBoundingClientRect();
        items.push({ q, e, x: r.left, y: r.top, r: r.right, b: r.bottom });
      }
    }
  }
  /** @type {string[]} */
  const overlaps = [];
  /** @type {string[]} */
  const offscreen = [];
  for (const [i, a] of items.entries()) {
    if (a.x < -0.5 || a.y < -0.5 || a.r > innerWidth + 0.5 || a.b > innerHeight + 0.5) {
      offscreen.push(a.q);
    }
    for (const b of items.slice(i + 1)) {
      const nested = a.e.contains(b.e) || b.e.contains(a.e);
      if (!nested && Math.min(a.r, b.r) - Math.max(a.x, b.x) > 1 && Math.min(a.b, b.b) - Math.max(a.y, b.y) > 1) {
        overlaps.push(`${a.q} x ${b.q}`);
      }
    }
  }
  const build = document.querySelector('.build');
  const data = build instanceof HTMLElement ? build.dataset : null;
  const panes = document.querySelector('.bld-panes');
  return {
    layout: data?.['layout'] ?? null,
    machine: data?.['machine'] ?? null,
    overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    paneTabsShown: panes !== null && shown(panes),
    overlaps,
    offscreen,
    boxes: items.map(
      (a) => `  ${a.q} at ${Math.round(a.x)},${Math.round(a.y)} size ${Math.round(a.r - a.x)}x${Math.round(a.b - a.y)}`,
    ),
  };
};
