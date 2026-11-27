// The page side of `tools/scene-coverage.mjs`: which grid points sit on a painted part of the scene.

/**
 * Runs in the page: one flag per point, true when the element on top is a painted part of the root. Self-contained (serialised).
 * `null` when the page has no root.
 * A painted part is a control, or a box with a background, a border, a shadow or glass. The stage (an element that holds the 3D
 * canvas) is not UI, whatever it paints; so are bare texts, which sit on a panel or on the stage.
 * @param {{ points: [number, number][], rootSel: string }} input
 */
export const obstructedFlags = ({ points, rootSel }) => {
  const root = document.querySelector(rootSel);
  if (root === null) {
    return null;
  }
  // oxlint-disable-next-line unicorn/consistent-function-scoping -- the page gets the source of `obstructedFlags` alone
  const bgAlpha = (/** @type {string} */ s) => {
    if (s === '' || s === 'transparent') {
      return 0;
    }
    if (s.includes(',') && s.startsWith('rgba(')) {
      return Number(s.slice(0, -1).split(',').pop());
    }
    return s.includes('/') ? Number(s.slice(0, -1).split('/').pop()) : 1;
  };
  /** @type {Map<Element, boolean>} */
  const cache = new Map();
  const paints = (/** @type {Element} */ el) => {
    const known = cache.get(el);
    if (known !== undefined) {
      return known;
    }
    let p = false;
    if (el.querySelector('canvas') === null && el.tagName !== 'CANVAS') {
      const cs = getComputedStyle(el);
      p =
        el.matches('button, input, select, textarea, a[href], [role="tab"], [role="button"]') ||
        cs.backgroundImage !== 'none' ||
        bgAlpha(cs.backgroundColor) > 0 ||
        // oxlint-disable-next-line unicorn/prefer-number-coercion -- the value has a unit ("1px"): `Number` gives NaN
        (cs.borderTopStyle !== 'none' && Number.parseFloat(cs.borderTopWidth) > 0) ||
        cs.boxShadow !== 'none' ||
        cs.backdropFilter !== 'none';
    }
    cache.set(el, p);
    return p;
  };
  return points.map(([x, y]) => {
    const hit = document.elementFromPoint(x, y);
    if (hit === null || !root.contains(hit)) {
      return false;
    }
    for (let e = /** @type {Element | null} */ (hit); e !== null && e !== root; e = e.parentElement) {
      if (paints(e)) {
        return true;
      }
    }
    return false;
  });
};
