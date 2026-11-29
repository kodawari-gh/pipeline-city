// The control API of the HUD: `POST /action` runs a `swarm.mjs` command, with no shell.
import { spawn } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import path from 'node:path';
import { loadConfig } from '../update-gh-board/board.mjs';
import { SELF } from './agents.mjs';
import { ActionError, toArgv } from './hud-actions.mjs';
import { readJson, runnerLive } from './hud-files.mjs';

/** @typedef {(argv: string[], onOut?: (text: string) => void) => Promise<{ code: number, out: string }>} Exec */

const BODY_MAX = 64 * 1024;
const OUT_MAX = 20_000;

/** A request that runs nothing, with its HTTP status. */
class RefusalError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'RefusalError';
    this.status = status;
  }
}

/**
 * Run `node swarm.mjs <argv>` in `root`. `onOut` gets the output as it arrives.
 * @returns {Exec}
 */
const swarmExec = (root) => async (argv, onOut) =>
  new Promise((resolve) => {
    const child = spawn(process.execPath, [SELF, ...argv], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    const take = (chunk) => {
      out = (out + chunk).slice(-OUT_MAX);
      onOut?.(chunk);
    };
    for (const stream of [child.stdout, child.stderr]) {
      stream.setEncoding('utf8');
      stream.on('data', take);
    }
    child.on('error', (error) => resolve({ code: 1, out: `${out}${error.message}` }));
    child.on('close', (code) => resolve({ code: code ?? 1, out }));
  });

export async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > BODY_MAX) {
      throw new RefusalError(413, 'The request is too long.');
    }
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new RefusalError(400, 'The request is no JSON.');
  }
}

/** Only the page of this server may act: a browser sends the origin of the page, and a page cannot fake it. */
export function guard(req, origin) {
  if (req.headers.origin !== origin) {
    throw new RefusalError(403, 'Only the HUD page can run an action.');
  }
  if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new RefusalError(415, 'The request must be JSON.');
  }
}

function boardConfig(root) {
  try {
    return loadConfig(root);
  } catch {
    // A root with no board config has the default limits.
    return {};
  }
}

/** The request and the `swarm.mjs` arguments that it stands for. */
async function parse(root, req) {
  const body = await readBody(req);
  const key = typeof body?.key === 'string' && /^\w[\w-]*$/u.test(body.key) ? body.key : null;
  const dir = path.join(root, '.claude', 'swarm');
  const state = key && readJson(path.join(dir, `${key}.json`));
  if (!state) {
    throw new RefusalError(400, 'No such run.');
  }
  const run = {
    tickets: Object.keys(state.tickets ?? {}).map(Number),
    live: runnerLive(readJson(path.join(dir, `${key}.alive`))),
  };
  return { body, argv: toArgv(body, run, boardConfig(root)) };
}

export function reply(res, status, value) {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(value));
}

/** Append one action to `.claude/swarm/<key>.actions.jsonl`. */
function logAction(root, key, line) {
  appendFileSync(path.join(root, '.claude', 'swarm', `${key}.actions.jsonl`), `${JSON.stringify(line)}\n`);
}

/**
 * The handler of `POST /action`. It answers when the command starts; `publish` gets its output and its end.
 * @param {{ root: string, exec?: Exec, publish: (event: object) => void }} options
 */
export function control({ root, exec = swarmExec(root), publish }) {
  /** The `<key>/<action>` of each command that runs now. */
  const running = new Set();
  let count = 0;

  const perform = async ({ key, action }, argv) => {
    const n = action === 'retry' || action === 'debug' ? Number(argv[2]) : null;
    const event = { id: `${Date.now()}-${++count}`, key, action, n, t: new Date().toISOString() };
    let out = '';
    const send = (code) => publish({ ...event, done: code !== null, code, out });
    send(null);
    let code = 1;
    try {
      const result = await exec(argv, (text) => {
        out = (out + text).slice(-OUT_MAX);
        send(null);
      });
      ({ code } = result);
      out = (result.out ?? out).slice(-OUT_MAX);
    } catch (error) {
      out = `${out}${error.message}`;
    }
    try {
      logAction(root, key, { t: event.t, action, argv, code });
    } catch (error) {
      out = `${out}\nThe action log was not written: ${error.message}`;
    }
    running.delete(`${key}/${action}`);
    send(code);
  };

  return async (req, res, origin) => {
    try {
      guard(req, origin);
      const { body, argv } = await parse(root, req);
      const kind = `${body.key}/${body.action}`;
      if (running.has(kind)) {
        throw new RefusalError(409, `A ${body.action} action of this run still runs.`);
      }
      running.add(kind);
      reply(res, 202, { argv });
      void perform(body, argv);
    } catch (error) {
      const status = error.status ?? (error instanceof ActionError ? 400 : 500);
      reply(res, status, { error: error.message });
    }
  };
}
