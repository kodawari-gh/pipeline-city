// Shared browser harness for the gated layout tests (ticket #47): a dev server on a free port and a Chrome that opens a booted main menu.
// Not a test file (no .test suffix). The node modules are typed in `layout.node.ts`.
import * as playwright from 'playwright-core';
import * as node from './layout.node';

export const GATE = node.isSet(node.env('T44_BROWSER'));
const ROOT: string = node.nodeUrl.fileURLToPath(new URL('../../', import.meta.url));
export const LOAD_MS = 60_000;
export const BOOT_MS = 60_000;
export const STEP_MS = 20_000;

const freePort = async (): Promise<number> =>
  new Promise((resolve, reject) => {
    const s = node.net.createServer();
    s.once('error', reject);
    s.listen(0, () => {
      const p = s.address().port;
      s.close(() => {
        resolve(p);
      });
    });
  });
const sleep = async (ms: number): Promise<void> =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });
const answers = async (url: string): Promise<boolean> => {
  try {
    const response = await fetch(url);
    return response.ok;
  } catch {
    return false;
  }
};

export function killTree(child: node.ChildProcess | undefined): void {
  if (child?.pid === undefined || child.exitCode !== null) {
    return;
  }
  if (node.nodeProcess.platform === 'win32') {
    node.childProcess.spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    child.kill();
  }
}

export interface Dev {
  child: node.ChildProcess;
  url: string;
  exited: () => number | null;
}

/** Polls `dev` until its address answers: fails when the server exits, or after 100 tries. */
async function waitForServer(dev: Dev, tries = 0): Promise<void> {
  if (await answers(dev.url)) {
    return;
  }
  const code = dev.exited();
  if (code !== null) {
    throw new Error(`the dev server exited with ${code}`);
  }
  if (tries > 100) {
    killTree(dev.child);
    throw new Error('the dev server did not start');
  }
  await sleep(300);
  await waitForServer(dev, tries + 1);
}

export async function startServer(): Promise<Dev> {
  const port = await freePort();
  const url = `http://localhost:${port}/`;
  const child = node.childProcess.spawn(
    node.nodeProcess.execPath,
    ['node_modules/vite/bin/vite.js', '--port', String(port), '--strictPort'],
    { cwd: ROOT, stdio: 'ignore' },
  );
  let code: number | null = null;
  child.on('exit', (c) => {
    code = c ?? -1;
  });
  const dev: Dev = { child, url, exited: () => code };
  await waitForServer(dev);
  return dev;
}

export const launchChrome = async (): Promise<playwright.Browser> => {
  const path = node.env('CHROME_PATH');
  return playwright.chromium.launch({
    headless: true,
    ...(node.isSet(path) ? { executablePath: path } : { channel: 'chrome' }),
    args: [
      ...(node.isSet(node.env('SOFTWARE'))
        ? ['--use-gl=swiftshader', '--enable-unsafe-swiftshader']
        : ['--enable-gpu', '--use-angle=d3d11', '--enable-gpu-rasterization']),
      '--ignore-gpu-blocklist',
    ],
  });
};

/** The page size, the error sink and an optional UI size (0.8 to 1.5) for `openBooted`. */
export interface BootOpts {
  readonly w: number;
  readonly h: number;
  readonly errors: string[];
  readonly uiScale?: number | undefined;
}

/** Opens a page at a size (with an optional UI size, 0.8 to 1.5) and waits until the main menu is booted. */
export async function openBooted(
  browser: playwright.Browser,
  dev: Dev,
  opts: BootOpts,
): Promise<{ page: playwright.Page; ctxClose: () => Promise<void> }> {
  const { w, h, errors, uiScale } = opts;
  if (dev.exited() !== null) {
    throw new Error(`the dev server is gone (exit ${dev.exited()})`);
  }
  const ctx = await browser.newContext({ viewport: { width: w, height: h } });
  if (uiScale !== undefined && uiScale !== 0) {
    await ctx.addInitScript((v: number) => {
      try {
        localStorage.setItem('pipeline-city.uiScale', String(v));
      } catch {
        /* none */
      }
    }, uiScale);
  }
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 200)));
  page.on('crash', () => errors.push('PAGE CRASHED'));
  page.setDefaultTimeout(STEP_MS);
  try {
    await page.goto(dev.url, { timeout: LOAD_MS });
    await page.waitForSelector('.pl-row', { timeout: LOAD_MS });
    await page.waitForFunction(() => document.querySelectorAll('.pl-row:disabled').length === 0, null, {
      timeout: BOOT_MS,
    });
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error);
    const said = errors.slice(-5).join(' | ');
    throw new Error(`${why}\nthe page said: ${said === '' ? 'nothing' : said}`, { cause: error });
  }
  return { page, ctxClose: async () => ctx.close() };
}
