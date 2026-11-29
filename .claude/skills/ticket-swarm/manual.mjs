// The commands of manual mode: the owner drives a run with them, from the CLI or from the HUD.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { debug } from './debug.mjs';
import { readJson, runnerLive } from './hud-files.mjs';

const stateDir = (root) => path.join(root, '.claude', 'swarm');

/** Ask the runner of run `key` to start no new ticket: it takes the file at its next queue scan. */
export function requestDrain(root, key) {
  const dir = stateDir(root);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, `${key}.drain.json`), JSON.stringify({ t: new Date().toISOString() }));
}

function drain(cfg, [key]) {
  const alive = key ? readJson(path.join(stateDir(cfg.root), `${key}.alive`)) : null;
  if (!runnerLive(alive)) {
    throw new Error('drain needs the key of a live run, like: drain p115');
  }
  requestDrain(cfg.root, key);
  console.log(`${key}: no new ticket from the next queue scan (within 2 min); the run ends when its tickets end`);
}

export const MANUAL_COMMANDS = { drain, debug };
