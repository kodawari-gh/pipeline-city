// The boot screen (index.html `#boot`, docs/render/load.md): it covers the page from the first paint until the board can be seen, then fades
// out over the live picture, and the title and the menu show. The 3D board's mount says its stages and how far along it is; the 2D board is
// ready at once.
import { signal } from '@preact/signals';

/** The boot screen has gone, or is going: the title and the menu may show. */
export const booted = signal(false);

let share = 0;

/** The boot's stage label and how far along it is (0 to 1), for the loading screen (menu 03, `MainMenu`). */
export const bootProgress = signal({ label: 'Loading', share: 0 });

/** The boot screen, or null (no page, or the screen has gone). */
const bootScreen = (): HTMLElement | null =>
  // oxlint-disable-next-line unicorn/prefer-query-selector -- an id lookup is what this means, and the tests' page stubs only `getElementById`
  typeof document === 'undefined' ? null : document.getElementById('boot');

/** The stage the boot is at (said under the bar) and how far along it is, 0 to 1: the bar only grows. */
export function bootStage(label: string, at: number): void {
  share = Math.max(share, Math.min(1, at));
  bootProgress.value = { label, share };
  const el = bootScreen();
  if (!el) {
    return;
  }
  el.style.setProperty('--boot', share.toFixed(3));
  const t = el.querySelector('.boot-stage');
  if (t && t.textContent !== label) {
    t.textContent = label;
  }
  logStage(el, label);
}

const LOG_LINES = 4;
const done: string[] = [];

/** The stages so far, as a short boot log under the bar: the older ones done, the newest lit. */
function logStage(el: HTMLElement, label: string): void {
  const log = el.querySelector('.boot-log');
  if (!log || done.at(-1) === label) {
    return;
  }
  done.push(label);
  log.replaceChildren(
    ...done.slice(-LOG_LINES).map((l, i, all) => {
      const row = document.createElement(i === all.length - 1 ? 'em' : 'span');
      row.textContent = `${i === all.length - 1 ? '[ .. ]' : '[ ok ]'} ${l.toLowerCase()}`;
      row.style.display = 'block';
      return row;
    }),
  );
}

const STILL_KEY = 'pc.bootStill';

/** Keeps a small still of the canvas for the next boot screen. Call right after a draw, in the same task: the buffer is not kept. */
export function saveStill(src: HTMLCanvasElement): void {
  try {
    if (!src.width || !src.height) {
      return;
    }
    const w = 480,
      c = document.createElement('canvas');
    c.width = w;
    c.height = Math.max(1, Math.round((w * src.height) / src.width));
    const g = c.getContext('2d');
    if (!g) {
      return;
    }
    g.drawImage(src, 0, 0, c.width, c.height);
    const url = c.toDataURL('image/jpeg', 0.62);
    if (url.length > 20 && url.startsWith('data:image/jpeg')) {
      localStorage.setItem(STILL_KEY, url);
    }
  } catch {
    /* no storage, or a tainted canvas: the next boot has no still */
  }
}

/**
 * The 3D world could not start (no WebGL, or the renderer threw): the boot screen stays and says so, with a way to try again. Before this the screen
 * went on its way and the game started on a black view with a HUD and no board.
 */
export function bootFail(error: unknown): void {
  const el = bootScreen();
  if (!el) {
    return;
  }
  const text = error instanceof Error ? error.message : String(error);
  const webgl = /webgl/iu.test(text);
  // (the screen covers the menu again: a game started now could never show)
  el.classList.remove('menu');
  el.classList.add('fail');
  const stage = el.querySelector('.boot-stage'),
    help = el.querySelector('.boot-help');
  if (stage) {
    stage.textContent = webgl ? 'WebGL is not available' : 'The 3D world could not start';
  }
  if (help) {
    help.textContent = webgl
      ? 'Pipeline City draws its world with WebGL 2. Your browser has it switched off, or does not support it. Turn on hardware acceleration in the browser settings, or try another browser.'
      : 'Reload the page to try again. If it fails again, try another browser.';
  }
}

/**
 * The menu stands over the boot screen while the world loads (`#boot.menu`, index.html): the title and the buttons are the page's own, so the
 * screen keeps its picture and a thin line of progress at its foot. A game chosen now starts when the screen goes (`startSim`).
 */
export function bootMenu(): void {
  bootScreen()?.classList.add('menu');
}

/** The board can be seen: the boot screen fades out and goes. */
export function bootDone(): void {
  if (booted.peek()) {
    return;
  }
  booted.value = true;
  const el = bootScreen();
  if (!el) {
    return;
  }
  bootStage('Ready', 1);
  el.classList.add('done');
  // Reduced motion: no fade, so no transition ends; the screen goes at once.
  let calm = false;
  try {
    calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    calm = false;
  }
  if (calm) {
    el.remove();
    return;
  }
  // (the bar's own transition ends inside it)
  el.addEventListener('transitionend', (e) => {
    if (e.target === el && e.propertyName === 'opacity') {
      el.remove();
    }
  });
  setTimeout(() => {
    el.remove();
  }, 2000);
}
