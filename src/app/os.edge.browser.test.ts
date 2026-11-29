// The OS sheet as an Edge tab (ticket #76; ADR 0001, SPEC 4.11, SPEC 1 rules 5 to 7). Seen in the game, at the five viewport sizes of #47:
// 1920 x 1080, 390 x 844, 360 x 800, 412 x 915 and 844 x 390.
//   - the sheet is a flat tab that touches at least one screen edge;
//   - no border, no radius (above 4 px on any element), no box-shadow, no text-shadow, no backdrop-filter and no gradient on the sheet,
//     on its controls, or on the layers between it and the page;
//   - the layer behind the sheet (the 3D view's cover) is neutral grey, not navy or blue;
//   - no control of the sheet is outside the window or overlaps another, and the page does not scroll;
//   - no page error on the way.
// Gated: runs only with T44_BROWSER=1 (like layout.browser.test.ts). It uses the shared harness (layout.harness.ts).
// Not tested here: the screenshots (npm run shot, dev and --prod) that the ticket asks for. A person looks at those.
import { afterAll, assert, beforeAll, describe, expect, it } from 'vitest';
import type { Browser, Page } from 'playwright-core';
import * as layoutRects from './layoutRects';
import * as harness from './layout.harness';

const TEST_MS = 60_000 + harness.BOOT_MS + 4 * harness.STEP_MS;
const OPEN_SETTLE_MS = 1500; // the sheet's pop-in (--d-trace) before it is measured
const VIEWPORTS = [
  { w: 1920, h: 1080, name: 'desktop' },
  { w: 390, h: 844, name: 'phone' },
  { w: 360, h: 800, name: 'phone-small' },
  { w: 412, h: 915, name: 'phone-large' },
  { w: 844, h: 390, name: 'landscape' },
];

let dev: harness.Dev | null = null;
let browser: Browser | null = null;

/** What the page shows of the OS sheet: its box, its styles and its controls. Runs in the page, so it takes no outside names. */
interface Sheet {
  found: boolean;
  box: layoutRects.Box;
  panel: { borders: string[]; radius: string; shadow: string; backdrop: string; image: string };
  descendants: { tag: string; cls: string; problems: string[] }[];
  layers: {
    tag: string;
    cls: string;
    backdropFilter: string;
    shadow: string;
    image: string;
    bg: string;
  }[];
  controls: { label: string; box: layoutRects.Box }[];
  sw: number;
  sh: number;
}

function sheetSnapshot(): Sheet {
  const panel = document.querySelector<HTMLElement>('[aria-label="Operating system"]');
  if (!panel) {
    return {
      found: false,
      box: { x: 0, y: 0, r: 0, b: 0 },
      panel: { borders: [], radius: '', shadow: '', backdrop: '', image: '' },
      descendants: [],
      layers: [],
      controls: [],
      sw: 0,
      sh: 0,
    };
  }
  // oxlint-disable-next-line unicorn/consistent-function-scoping -- sheetSnapshot runs in the page alone, so its helpers stay inside it
  const box = (e: Element): layoutRects.Box => {
    const r = e.getBoundingClientRect();
    return { x: r.left, y: r.top, r: r.right, b: r.bottom };
  };
  // oxlint-disable-next-line unicorn/consistent-function-scoping -- sheetSnapshot runs in the page alone, so its helpers stay inside it
  const firstClass = (e: Element): string => {
    const [first = ''] = (e.getAttribute('class') ?? '').split(' ');
    return first === '' ? '-' : first;
  };
  const cs = getComputedStyle(panel);
  const borders = ['Top', 'Right', 'Bottom', 'Left']
    .map((s) => {
      const side = s.toLowerCase();
      return `${s}:${cs.getPropertyValue(`border-${side}-width`)}/${cs.getPropertyValue(`border-${side}-style`)}`;
    })
    .filter((v) => !v.endsWith(':0px/none'));

  // oxlint-disable-next-line unicorn/consistent-function-scoping -- sheetSnapshot runs in the page alone, so its helpers stay inside it
  const problemsOf = (e: Element): string[] => {
    const s = getComputedStyle(e);
    const bordered = ['top', 'right', 'bottom', 'left'].some(
      (side) =>
        // oxlint-disable-next-line unicorn/prefer-number-coercion -- a CSS length has a unit: Number() gives NaN
        Number.parseFloat(s.getPropertyValue(`border-${side}-width`)) > 0 &&
        s.getPropertyValue(`border-${side}-style`) !== 'none',
    );
    const rounded = ['top-left', 'top-right', 'bottom-left', 'bottom-right'].some(
      // oxlint-disable-next-line unicorn/prefer-number-coercion -- a CSS length has a unit: Number() gives NaN
      (corner) => Number.parseFloat(s.getPropertyValue(`border-${corner}-radius`)) > 4,
    );
    const rules: [broken: boolean, problem: string][] = [
      [bordered, 'border'],
      [rounded, `radius ${s.borderTopLeftRadius}`],
      [s.boxShadow !== 'none', 'box-shadow'],
      [s.textShadow !== 'none', 'text-shadow'],
      [s.backdropFilter !== 'none' && s.backdropFilter !== '', 'backdrop-filter'],
      [/gradient/iu.test(s.backgroundImage), 'gradient'],
    ];
    return rules.filter(([broken]) => broken).map(([, problem]) => problem);
  };

  const descendants = [...panel.querySelectorAll('*')]
    .map((e) => ({
      tag: e.tagName.toLowerCase(),
      cls: firstClass(e),
      problems: problemsOf(e),
    }))
    .filter((d) => d.problems.length > 0);

  // the layers between the sheet and the body: the scrim and its wrappers, which cover the 3D view
  const layers: Sheet['layers'] = [];
  for (let a = panel.parentElement; a && a !== document.body && a !== document.documentElement; a = a.parentElement) {
    const s = getComputedStyle(a);
    layers.push({
      tag: a.tagName.toLowerCase(),
      cls: firstClass(a),
      backdropFilter: s.backdropFilter,
      shadow: s.boxShadow,
      image: s.backgroundImage,
      bg: s.backgroundColor,
    });
  }
  // the Build sheet's scrim is a sibling of the sheet (not an ancestor): it covers the 3D view the same way
  const scrim = panel.parentElement?.querySelector(':scope > .bench-scrim');
  if (scrim) {
    const s = getComputedStyle(scrim);
    layers.push({
      tag: 'div',
      cls: 'bench-scrim',
      backdropFilter: s.backdropFilter,
      shadow: s.boxShadow,
      image: s.backgroundImage,
      bg: s.backgroundColor,
    });
  }
  const own = problemsOf(panel);

  const sel = 'button, [role="tab"], input, select, textarea, a[href]';
  const controls = [...panel.querySelectorAll(sel)]
    .filter((e) => {
      const s = getComputedStyle(e);
      const r = e.getBoundingClientRect();
      return s.display !== 'none' && s.visibility === 'visible' && r.width > 0 && r.height > 0;
    })
    .map((e) => {
      // oxlint-disable-next-line unicorn/prefer-dom-node-text-content -- innerText is the visible label; textContent has the hidden text too
      const visibleText = e instanceof HTMLElement ? e.innerText : '';
      const label = [visibleText, e.getAttribute('aria-label') ?? ''].find((t) => t !== '') ?? e.tagName;
      return { label: label.trim().replaceAll(/\s+/gu, ' ').slice(0, 32), box: box(e) };
    });

  return {
    found: true,
    box: box(panel),
    panel: {
      borders,
      radius: cs.borderTopLeftRadius,
      shadow: cs.boxShadow,
      backdrop: cs.backdropFilter,
      image: cs.backgroundImage,
    },
    descendants: own.length > 0 ? [{ tag: 'panel', cls: 'ospanel', problems: own }, ...descendants] : descendants,
    layers,
    controls,
    sw: document.documentElement.scrollWidth,
    sh: document.documentElement.scrollHeight,
  };
}

/** Channel spread of an rgb(a) colour: 0 for a grey, large for navy or blue. Transparent colours count as grey. */
function spreadOf(color: string): number {
  const channels = /rgba?\((?<channels>[^)]+)\)/u.exec(color)?.groups?.['channels'];
  if (channels === undefined) {
    return 0;
  }
  const [r = Number.NaN, g = Number.NaN, b = Number.NaN, a] = channels
    .split(',')
    // oxlint-disable-next-line unicorn/prefer-number-coercion -- the same lenient parse as for a CSS length
    .map((v) => Number.parseFloat(v));
  if (a === 0) {
    return 0;
  }
  return Math.max(r, g, b) - Math.min(r, g, b);
}

/** The layers behind the sheet: no glass, no shadow, no gradient, and a neutral colour (not navy). */
function layerProblems(layers: Sheet['layers']): string[] {
  return layers.flatMap((l) => {
    const where = `${l.tag}.${l.cls}`;
    const rules: [broken: boolean, problem: string][] = [
      [l.backdropFilter !== 'none' && l.backdropFilter !== '', `${where} has backdrop-filter`],
      [l.shadow !== 'none', `${where} has box-shadow`],
      [/gradient/iu.test(l.image), `${where} has a gradient`],
      [spreadOf(l.bg) > 10, `${where} is not neutral (${l.bg})`],
    ];
    return rules.filter(([broken]) => broken).map(([, problem]) => problem);
  });
}

/** The controls that are outside the window, and the pairs of controls that overlap. */
function controlProblems(controls: Sheet['controls'], w: number, h: number): string[] {
  const outside = controls
    .filter((c) => layoutRects.outsideViewport(c.box, { w, h }))
    .map((c) => `"${c.label}" is outside the window`);
  const overlapping = controls.flatMap((a, i) =>
    controls
      .slice(i + 1)
      .filter((c) => layoutRects.overlaps(a.box, c.box))
      .map((c) => `"${a.label}" overlaps "${c.label}"`),
  );
  return [...outside, ...overlapping];
}

/** The page does not scroll. */
function scrollProblems(s: Sheet, w: number, h: number): string[] {
  return layoutRects.pageOverflows({ w: s.sw, h: s.sh }, { w, h }) ? [`the page scrolls (${s.sw} x ${s.sh})`] : [];
}

/**
 * Opens the OS sheet from Build my PC (its foot's "OS" button). A fresh game has no OS yet, so the in-game OS window (the HUD's OS button)
 * is not on screen; the Build sheet is the same `ospanel` sheet, with the same choose, run and tabs, and it opens at once.
 */
async function openSheet(page: Page): Promise<void> {
  await page.getByRole('button', { name: /^Build my PC/u }).click();
  await page.waitForSelector('.build.mode');
  // on a phone the OS button sits in the Run pane (one pane shows at a time)
  const runTab = page.getByRole('tab', { name: 'Run', exact: true });
  if (await runTab.isVisible()) {
    await runTab.click();
  }
  await page.locator('button.bld-os').click();
  await page.waitForSelector('section.bld-os-sheet');
  await page.waitForTimeout(OPEN_SETTLE_MS);
}

/** A booted main menu on a window of this size; `errors` collects the page errors. */
async function openAt(w: number, h: number, errors: string[]) {
  assert.exists(browser);
  assert.exists(dev);
  return harness.openBooted(browser, dev, { w, h, errors });
}

describe.skipIf(!harness.GATE)('OS sheet is a flat Edge tab (ticket #76)', () => {
  beforeAll(async () => {
    dev = await harness.startServer();
    browser = await harness.launchChrome();
  }, 120_000);
  afterAll(async () => {
    await browser?.close().catch(() => {
      /* no-op */
    });
    harness.killTree(dev?.child);
    dev = null;
    browser = null;
  });

  it.each(VIEWPORTS)(
    '$w x $h ($name): the sheet is flat, touches a screen edge, sits on a neutral layer and fits',
    async (vp) => {
      const errors: string[] = [];
      const { page, ctxClose } = await openAt(vp.w, vp.h, errors);
      try {
        await openSheet(page);
        const s = await page.evaluate(sheetSnapshot);

        expect(s.found, 'the OS sheet is on screen').toBe(true);

        // flat: no border, no radius, no shadow, no glass, no gradient
        expect(s.panel.borders, 'sheet borders').toStrictEqual([]);
        expect(s.panel.radius, 'sheet corner radius').toBe('0px');
        expect(s.panel.shadow, 'sheet box-shadow').toBe('none');
        expect(['none', ''], 'sheet backdrop-filter').toContain(s.panel.backdrop);
        expect(/gradient/iu.test(s.panel.image), 'sheet background-image').toBe(false);
        expect(s.descendants, 'sheet parts with a border, radius above 4 px, shadow, glass or gradient').toStrictEqual(
          [],
        );

        // a flat tab touches at least one screen edge (1 px of slack)
        const touches = Math.min(s.box.x, s.box.y, vp.w - s.box.r, vp.h - s.box.b) <= 1;
        expect(touches, `sheet box ${JSON.stringify(s.box)} touches a screen edge of ${vp.w} x ${vp.h}`).toBe(true);

        // the layers are neutral; the controls are on screen with no overlap; the page does not scroll; no page error
        const problems = [
          ...layerProblems(s.layers),
          ...controlProblems(s.controls, vp.w, vp.h),
          ...scrollProblems(s, vp.w, vp.h),
          ...errors.map((e) => `page error ${e}`),
        ];
        expect(problems, `problems:\n${problems.join('\n')}`).toStrictEqual([]);
      } finally {
        await ctxClose().catch(() => {
          /* no-op */
        });
      }
    },
    TEST_MS,
  );
});
