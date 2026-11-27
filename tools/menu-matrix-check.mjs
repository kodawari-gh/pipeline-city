// The checks of `tools/menu-matrix.mjs`: one line per check, and the count of the failed ones.

let failed = 0;

export function check(/** @type {boolean} */ ok, /** @type {string} */ what) {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) {
    failed += 1;
  }
}

export const failures = () => failed;

export function checkNoPageError(/** @type {string[]} */ errors, /** @type {string} */ tag) {
  check(errors.length === 0, `${tag}: no page error${errors.length > 0 ? ` (${errors.join(' | ')})` : ''}`);
}
