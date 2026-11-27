// The checks of `tools/audio-check.mjs`: each one drives a page and reports PASS or FAIL through `check`.
import {
  contextRunning,
  decodeCount,
  heard,
  recordContexts,
  recordDecodes,
  recordStarts,
  resetTap,
  spamCues,
  stemDecoded,
  tapOutput,
} from './audio-check-page.mjs';

/** @typedef {(name: string, ok: boolean, detail: string) => void} Check */

// record every decode, context, and source start: one script, so the parts run in this order, before the game's scripts
const INSTRUMENT = [recordDecodes, recordContexts, tapOutput, recordStarts].map((f) => `(${String(f)})();`).join('\n');

/**
 * Opens a page with the audio record in place. Its page errors and console errors go into `errors`.
 * @param {import('playwright-core').BrowserContext} context
 * @param {string[]} errors
 */
export async function instrumentedPage(context, errors) {
  const page = await context.newPage();
  await page.addInitScript({ content: INSTRUMENT });
  page.on('pageerror', (e) => {
    errors.push(`pageerror: ${e.message}`);
  });
  page.on('console', (m) => {
    if (m.type() === 'error') {
      errors.push(`console: ${m.text().slice(0, 300)}`);
    }
  });
  return page;
}

/**
 * Waits until the decodes stop (3 s with no new one), for at most 240 looks.
 * @param {import('playwright-core').Page} page
 */
export async function settleDecodes(page) {
  let last = -1,
    still = 0;
  for (let i = 0; i < 240 && still < 6; i++) {
    await page.waitForTimeout(500);
    const n = await page.evaluate(decodeCount);
    if (n === last) {
      still++;
    } else {
      still = 0;
      last = n;
    }
  }
}

/**
 * No sound before the first gesture. The context runs after it, and sources start then.
 * @param {import('playwright-core').Page} p
 * @param {Check} check
 */
export async function checkGesture(p, check) {
  const pre = await p.evaluate(heard);
  check(
    'no sound before the first gesture',
    pre.contexts === 0 && pre.starts === 0,
    `before a click: ${String(pre.contexts)} AudioContext, ${String(pre.starts)} source starts`,
  );

  await p.mouse.click(4, 4);
  let unlocked = false;
  for (let i = 0; i < 30 && !unlocked; i++) {
    await p.waitForTimeout(300);
    unlocked = await p.evaluate(contextRunning);
  }
  // the menu stem starts after the unlock, and its decode can take longer than a short wait: poll up to 20 s for a stem
  for (let i = 0; i < 40; i++) {
    if (await p.evaluate(stemDecoded)) {
      break;
    }
    await p.waitForTimeout(500);
  }
  await p.waitForTimeout(1000);
  const post = await p.evaluate(heard);
  check(
    'unlock after the first gesture',
    unlocked && post.contexts === 1 && post.starts > pre.starts,
    `context ${post.state}, ${String(post.contexts)} context(s), ${String(post.starts - pre.starts)} source start(s) after the click`,
  );
}

/**
 * Each ambience loop decodes to its manifest count; each music stem is at least its padded length.
 * @param {AudioRecord['decodes']} decodes
 * @param {{ amb: Record<string, number>, loop: number, menuLoop: number, pad: number }} counts
 * @param {Check} check
 */
export function checkDecodes(decodes, { amb, loop, menuLoop, pad }, check) {
  /** @type {string[]} */
  const ambLines = [];
  let ambOk = true;
  for (const [id, want] of Object.entries(amb)) {
    const got = decodes.filter((d) => d.url.includes(`/ambience/${id}.ogg`));
    const [first] = got;
    if (first === undefined) {
      ambOk = false;
      ambLines.push(`${id} not decoded`);
      continue;
    }
    if (got.some((d) => d.length !== want)) {
      ambOk = false;
    }
    ambLines.push(`${id} ${String(first.length)}/${String(want)}`);
  }
  check('decode ambience = manifest (exact)', ambOk, ambLines.join('; '));

  const stems = decodes.filter((d) => d.url.includes('/music/stems/'));
  const stemBad = stems.filter((d) => d.length < (d.url.includes('/music_menu_') ? menuLoop : loop) + 2 * pad);
  check(
    'decode stems >= padded length',
    stems.length > 0 && stemBad.length === 0,
    `${String(stems.length)} stem(s) decoded, ${String(stemBad.length)} short (padded: ${String(loop + 2 * pad)} game, ${String(menuLoop + 2 * pad)} menu)`,
  );
}

/**
 * 64x spam on a page with the cue board (`?debug`). Its buttons call playCue: the real admission and voice pool.
 * @param {import('playwright-core').Page} q
 * @param {string} url
 * @param {Check} check
 */
export async function checkSpam(q, url, check) {
  await q.goto(`${url}?debug`);
  await q.waitForSelector('.pl-menu.mainmenu .pl-spine', { timeout: 150_000 });
  await q.waitForSelector('#cue-board button', { timeout: 60_000 });
  await q.mouse.click(4, 4);
  await q.waitForFunction(contextRunning, null, { timeout: 20_000 });
  // the cue board loads every cue file: let the decodes settle so the cues are ready to play
  await settleDecodes(q);
  await q.evaluate(resetTap);
  const spam = await q.evaluate(spamCues, ['install', 'cable_connect', 'cable_disconnect']);
  check(
    '64x spam: voices never above 24',
    !spam.missing && spam.starts > 0 && spam.max <= 24,
    spam.missing
      ? 'cue board buttons not found'
      : `${String(spam.calls)} cue calls in 8 s, ${String(spam.starts)} source starts, most voices at once ${String(spam.max)} (cap 24)`,
  );
  check(
    '64x spam: master peak under 1.0',
    !spam.missing && spam.blocks > 0 && spam.peak < 1,
    spam.missing ? 'no run' : `peak ${spam.peak.toFixed(3)} over ${String(spam.blocks)} render blocks`,
  );
}
