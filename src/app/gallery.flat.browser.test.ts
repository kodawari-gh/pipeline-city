// Gallery flat look (ticket #71, part of #29; SPEC §1 rule 5 "no borders, cards, plates, pills or rounded panels; radius 4 px on chips only"
// and rule 6 "no backdrop-filter, box-shadow, text-shadow, glow or gradient"). Computed-style checks in the browser, at the five sizes of the
// #47 layout pass. Every rendered element under `.gallery` is judged; an element that is not drawn (display none, hidden, zero box) is skipped.
// Gated: runs only with T44_BROWSER=1 (the same gate as layout.menu.browser.test.ts), because it starts a dev server and Chrome.
// The pinned-controls check at 360 x 800, 390 x 844 and 844 x 390 and the #47 Gallery stage check are already in layout.menu.browser.test.ts.
import { afterAll, afterEach, assert, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Browser } from 'playwright-core';
import * as harness from './layout.harness';

declare const process: { stderr: { write: (s: string) => void } };
const TEST_MS = 60_000 + harness.BOOT_MS + 4 * harness.STEP_MS;
const SIZES = [
  { w: 1920, h: 1080 },
  { w: 390, h: 844 },
  { w: 360, h: 800 },
  { w: 412, h: 915 },
  { w: 844, h: 390 },
];
const MAX_RADIUS_PX = 4;

let dev: harness.Dev | null = null;
let browser: Browser | null = null;

/** Runs in the page: one line per flat-look breach among the drawn Gallery elements (the element, the property, the value). */
function flatProblems(maxRadius: number): string[] {
  const root = document.querySelector('.gallery');
  if (!root) {
    return ['no .gallery element on the page'];
  }
  const out: string[] = [];
  for (const el of [root, ...root.querySelectorAll('*')]) {
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    if (cs.display === 'none' || cs.visibility === 'hidden' || r.width === 0 || r.height === 0) {
      continue;
    }
    const name = `${el.tagName.toLowerCase()}.${(el.getAttribute('class') ?? '').trim().split(/\s+/u).join('.')}`;
    for (const side of ['Top', 'Right', 'Bottom', 'Left']) {
      const style = cs.getPropertyValue(`border-${side.toLowerCase()}-style`);
      // oxlint-disable-next-line unicorn/prefer-number-coercion -- the value has a unit ("1px"): Number() gives NaN
      const width = Number.parseFloat(cs.getPropertyValue(`border-${side.toLowerCase()}-width`));
      if (style !== 'none' && width > 0) {
        out.push(`${name}: border-${side.toLowerCase()} ${style} ${width}px`);
      }
    }
    for (const corner of ['top-left', 'top-right', 'bottom-right', 'bottom-left']) {
      const v = cs.getPropertyValue(`border-${corner}-radius`).trim();
      // oxlint-disable-next-line unicorn/prefer-number-coercion -- the value has a unit ("4px", "50%"): Number() gives NaN
      const px = Number.parseFloat(v);
      if (v.endsWith('%') ? px > 0 : px > maxRadius) {
        out.push(`${name}: border-${corner}-radius ${v}`);
      }
    }
    if (cs.boxShadow !== 'none') {
      out.push(`${name}: box-shadow ${cs.boxShadow}`);
    }
    const blur = cs.getPropertyValue('backdrop-filter') || cs.getPropertyValue('-webkit-backdrop-filter');
    if (blur && blur !== 'none') {
      out.push(`${name}: backdrop-filter ${blur}`);
    }
    if (cs.textShadow !== 'none') {
      out.push(`${name}: text-shadow ${cs.textShadow}`);
    }
    if (/gradient/iu.test(cs.backgroundImage)) {
      out.push(`${name}: background-image ${cs.backgroundImage.slice(0, 80)}`);
    }
  }
  return out;
}

/** Opens a booted page at a size in the browser and the dev server the hooks started. */
async function openAt(w: number, h: number): ReturnType<typeof harness.openBooted> {
  assert.exists(browser);
  assert.exists(dev);
  return harness.openBooted(browser, dev, { w, h, errors: [] });
}

describe.skipIf(!harness.GATE)('Gallery flat look in the browser (ticket #71)', () => {
  beforeAll(async () => {
    dev = await harness.startServer();
  }, 120_000);
  beforeEach(async () => {
    process.stderr.write(`  running: ${expect.getState().currentTestName}\n`);
    browser = await harness.launchChrome();
  }, 60_000);
  afterEach(async () => {
    await browser?.close().catch(() => {
      /* no-op */
    });
    browser = null;
  }, 60_000);
  afterAll(() => {
    harness.killTree(dev?.child);
    dev = null;
  });

  it.each(SIZES)(
    '$w x $h: no Gallery element has a border, a radius over 4 px, a box-shadow, a backdrop-filter, a text-shadow or a gradient',
    async ({ w, h }) => {
      const { page, ctxClose } = await openAt(w, h);
      try {
        await page.getByRole('button', { name: /^Gallery/u }).click();
        await page.waitForSelector('.gallery .bld-tile');
        await page.waitForTimeout(2000);
        const problems = await page.evaluate(flatProblems, MAX_RADIUS_PX);
        expect(problems.slice(0, 25), `${problems.length} flat-look breaches`).toStrictEqual([]);
      } finally {
        await ctxClose().catch(() => {
          /* no-op */
        });
      }
    },
    TEST_MS,
  );
});
