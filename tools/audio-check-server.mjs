// The build and the preview server of `tools/audio-check.mjs`. A build, server or port problem ends the process with exit code 3.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const ROOT = path.resolve(import.meta.dirname, '..');
const VITE = 'node_modules/vite/bin/vite.js';

/** Builds the game. The result is the exit code (null: a signal ended the build). */
async function build() {
  const p = spawn(process.execPath, [VITE, 'build'], { cwd: ROOT, stdio: 'inherit' });
  await once(p, 'exit');
  return p.exitCode;
}

/**
 * True when a server answers at `url`, whatever the status.
 * @param {string} url
 */
async function answers(url) {
  try {
    await fetch(url);
    return true;
  } catch {
    return false;
  }
}

/**
 * True when `url` answers with a success status.
 * @param {string} url
 */
async function up(url) {
  try {
    const res = await fetch(url);
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Builds the game (unless `skipBuild`) and serves it with `vite preview` on `port`. The end of the process ends the server.
 * Returns `stop`.
 * @param {{ port: number, url: string, skipBuild: boolean }} o
 */
export async function serveBuild({ port, url, skipBuild }) {
  if (!skipBuild) {
    const code = await build();
    if (code !== null && code !== 0) {
      console.log('The build failed.');
      process.exit(3);
    }
  }
  if (await answers(url)) {
    console.log(`Port ${String(port)} is taken by another server: set PORT to a free port.`);
    process.exit(3);
  }
  const server = spawn(process.execPath, [VITE, 'preview', '--port', String(port), '--strictPort'], {
    cwd: ROOT,
    stdio: 'ignore',
  });
  const stop = () => {
    try {
      server.kill();
    } catch {
      /* gone */
    }
  };
  process.on('exit', stop);
  for (let i = 0; i < 100 && !(await up(url)); i++) {
    await sleep(300);
  }
  if (!(await up(url))) {
    console.log('The preview server did not start.');
    stop();
    process.exit(3);
  }
  return stop;
}
