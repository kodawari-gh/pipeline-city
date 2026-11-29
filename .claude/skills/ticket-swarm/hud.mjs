#!/usr/bin/env node
// The swarm HUD: a local server and a live page of the swarm runs.
// Usage: node hud.mjs [--port 4471] [--no-open] [--root <dir>]
//   [--shot <out.png> [--view <name>] [--width N] [--theme light|dark]]
import { spawn } from 'node:child_process';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { loadConfig, repoRoot } from '../update-gh-board/board.mjs';
import { startServer } from './hud-server.mjs';
import { shoot } from './hud-shot.mjs';

export { parseWorktrees } from './hud-git.mjs';
export { startServer } from './hud-server.mjs';

const DEFAULT_PORT = 4471;

/** `swarm.hudPort` of the board config of `root`; the default when there is none. */
function configPort(root) {
  try {
    return loadConfig(root).swarm?.hudPort ?? DEFAULT_PORT;
  } catch {
    return DEFAULT_PORT;
  }
}

function openBrowser(url) {
  const [command, ...args] = { win32: ['cmd', '/c', 'start', '', url], darwin: ['open', url] }[process.platform] ?? [
    'xdg-open',
    url,
  ];
  const child = spawn(command, args, { stdio: 'ignore', detached: true });
  child.on('error', () => console.log(`Open ${url} in a browser.`));
  child.unref();
}

async function main(argv) {
  const { values } = parseArgs({
    args: argv,
    options: {
      port: { type: 'string' },
      root: { type: 'string' },
      'no-open': { type: 'boolean' },
      shot: { type: 'string' },
      view: { type: 'string' },
      width: { type: 'string', default: '1280' },
      theme: { type: 'string', default: 'light' },
    },
  });
  const root = path.resolve(values.root ?? repoRoot());
  // A screenshot takes a free port, so it runs beside an open HUD.
  const fallback = values.shot ? 0 : configPort(root);
  const server = await startServer({ root, port: Number(values.port ?? fallback) });
  console.log(`HUD: ${server.url}`);
  if (values.shot) {
    try {
      await server.loaded();
      // With a view, the shot is of HUD v2.
      const page = values.view ? `${server.url}v2#${values.view}` : server.url;
      await shoot(page, values.shot, { width: Number(values.width), theme: values.theme });
    } finally {
      server.close();
    }
  } else if (!values['no-open']) {
    openBrowser(server.url);
  }
}

if (process.argv[1] && import.meta.filename === path.resolve(process.argv[1])) {
  try {
    await main(process.argv.slice(2));
  } catch (error) {
    console.error(String(error.message ?? error));
    process.exit(1);
  }
}
