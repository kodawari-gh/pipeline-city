// The dev server and the browser of `tools/bench3d.mjs`.
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright-core';
import { GAME_URL, LOW, NO_VSYNC_OFF, PORT } from './bench3d-config.mjs';

/** @typedef {import('node:child_process').ChildProcess} Server */

const up = async () => {
  try {
    const response = await fetch(GAME_URL);
    return response.ok;
  } catch {
    return false;
  }
};

/** Starts a dev server on PORT and waits for it. Null: one is up already. */
export async function serve() {
  if (await up()) {
    return null;
  }
  const vite = ['node_modules/vite/bin/vite.js', '--port', String(PORT), '--strictPort'];
  const server = spawn(process.execPath, vite, { stdio: 'ignore' });
  for (let i = 0; i < 100 && !(await up()); i += 1) {
    await sleep(300);
  }
  return server;
}

export async function launch() {
  return chromium.launch({
    headless: true,
    channel: 'chrome',
    // without the frame limit a frame rate over the screen's still says how much room is left
    args: [
      '--enable-gpu',
      '--use-angle=d3d11',
      '--ignore-gpu-blocklist',
      '--enable-gpu-rasterization',
      ...(NO_VSYNC_OFF ? [] : ['--disable-frame-rate-limit', '--disable-gpu-vsync']),
      ...(LOW ? ['--force_low_power_gpu'] : []),
    ],
  });
}

/** Closes the browser, then the server this run started. @param {import('playwright-core').Browser} browser @param {Server | null} server */
export async function stop(browser, server) {
  try {
    await browser.close();
  } catch {
    // (gone)
  }
  try {
    server?.kill();
  } catch {
    // (gone)
  }
}
