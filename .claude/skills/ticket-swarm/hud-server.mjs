// The HUD server: the page, the orb engine and a Server-Sent Events stream of the view model, on 127.0.0.1.
import { mkdirSync, readFileSync, watch } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { allDecisions } from './decisions.mjs';
import { chatRoutes, ownHost } from './hud-chat.mjs';
import { control } from './hud-control.mjs';
import { dataSource } from './hud-git.mjs';
import { snapshot } from './hud-model.mjs';
import { orchestrators } from './hud-orch.mjs';

const HOST = '127.0.0.1';
const PUSH_MS = 500;
const FOLLOW_MS = 1e3;
const GIT_MS = 5e3;
const BOARD_MS = 2 * 60e3;
/** Each read asks GitHub for the state of every ticket. */
const STALE_MS = 60e3;
const FILES = {
  '/': ['hud.html', 'text/html; charset=utf-8'],
  '/alerts.mjs': ['hud-alerts.mjs', 'text/javascript; charset=utf-8'],
  '/orbs.js': ['vendor/thinking-orbs/engine.es.js', 'text/javascript; charset=utf-8'],
};

const parentOf = (base) => Number(/^parent\/(?<n>\d+)$/u.exec(base ?? '')?.groups.n) || null;

/** The stale items, read again when they are old or `force`d. A forced read waits for the one that runs. */
function staleCache(source, changed) {
  let items = null;
  let tried = 0;
  let pending = null;
  const read = async () => {
    tried = Date.now();
    try {
      items = await source.stale();
    } catch (error) {
      console.error(`stale worktrees not read: ${error.message}`);
      items ??= [];
    }
    pending = null;
    changed();
  };
  const refresh = async (force) => {
    if (force) {
      await pending;
    } else if (pending || Date.now() - tried < STALE_MS) {
      return;
    }
    pending ??= read();
    await pending;
  };
  return { refresh, items: () => items };
}

/** The git and board data, read again when it is old. `changed` runs after each read. */
function dataCache(source, changed) {
  let worktrees = null;
  let peers = [];
  let reading = false;
  const boards = new Map();
  const refreshWorktrees = async () => {
    if (reading) {
      return;
    }
    reading = true;
    try {
      [worktrees, peers] = await Promise.all([source.worktrees(), source.peers()]);
    } finally {
      reading = false;
    }
    changed();
  };
  const refreshBoard = async (n, force) => {
    const entry = boards.get(n) ?? { data: null, at: null, error: null, tried: 0, pending: false };
    boards.set(n, entry);
    if (entry.pending || (!force && Date.now() - entry.tried < BOARD_MS)) {
      return;
    }
    Object.assign(entry, { pending: true, tried: Date.now() });
    changed();
    try {
      Object.assign(entry, { data: await source.board(n), at: new Date().toISOString(), error: null });
    } catch (error) {
      entry.error = String(error.stderr || error.message).trim();
    }
    entry.pending = false;
    changed();
  };
  const board = (n) => boards.get(n) ?? null;
  const stale = staleCache(source, changed);
  return { stale, refreshWorktrees, refreshBoard, worktrees: () => worktrees, peers: () => peers, board };
}

/**
 * A clean up removed folders: the cards must show it. The stale items come first, so no read still runs in
 * the repo when the cards change.
 */
async function rereadAfter(cache, event) {
  if (event.action === 'gc' && event.done) {
    await cache.stale.refresh(true);
    await cache.refreshWorktrees();
  }
}

/** The message for a page that shows run `key`: the snapshot, and what the page needs besides it. */
function message({ root, cache, orch }, key) {
  const now = new Date();
  const git = { worktrees: cache.worktrees() ?? [], peers: cache.peers(), stale: cache.stale.items() ?? [] };
  const first = snapshot(root, now, { key, ...git });
  const selected = key ?? first.runs[0]?.key ?? null;
  const parent = parentOf(first.runs.find((r) => r.key === selected)?.base);
  const board = parent === null ? null : cache.board(parent);
  const model = board?.data ? snapshot(root, now, { key, ...git, board: board.data }) : first;
  const read = cache.worktrees() !== null && cache.stale.items() !== null;
  const ready = read && (parent === null || Boolean(board && !board.pending));
  const auto = { chats: orch.chats(), orchestrators: orch.list() };
  const decisions = allDecisions(path.join(root, '.claude', 'swarm'), now);
  return { ...model, decisions, hud: { selected, parent, ...boardState(board), ...auto, ready } };
}

function boardState(board) {
  const { data = null, at = null, pending = false, error = null } = board ?? {};
  return { cards: data?.children ?? null, boardAt: at, boardBusy: pending, boardError: error };
}

/** The followed chat of `client` as a `chat` event, while the chats are on. */
function sendChat(orch, client) {
  if (!client.chat || !orch.chats()) {
    client.chatSent = '';
    return;
  }
  const text = JSON.stringify(orch.chat(client.chat));
  if (text !== client.chatSent) {
    client.chatSent = text;
    client.res.write(`event: chat\ndata: ${text}\n\n`);
  }
}

/** A turn that ended sends the queued message: on its exit, and on each look for a process of an older HUD. */
function turns(orch, clients, schedule) {
  return {
    ended: () => {
      orch.drain();
      schedule();
    },
    // A transcript of an interactive session is outside the watched folder, so a followed chat is read again.
    follow: () => {
      orch.drain();
      if ([...clients].some((c) => c.chat)) {
        schedule();
      }
    },
  };
}

/** Sends the output of an action to each open stream. A clean up also reads the cards again. */
const publisher = (clients, cache) => (event) => {
  void rereadAfter(cache, event);
  for (const client of clients) {
    client.res.write(`event: action\ndata: ${JSON.stringify(event)}\n\n`);
  }
};

// Keeps the open event streams and sends each one its model when it changed, at most once per 500 ms.
function streams(root, makeCache, orch) {
  const clients = new Set();
  let timer = null;
  let last = 0;
  let cache = null;
  const send = (client) => {
    const model = message({ root, cache, orch }, client.key);
    const text = JSON.stringify(model);
    if (text !== client.sent) {
      client.sent = text;
      client.res.write(`data: ${text}\n\n`);
    }
    sendChat(orch, client);
    if (model.hud.parent !== null) {
      void cache.refreshBoard(model.hud.parent, false);
    }
  };
  const flush = () => {
    timer = null;
    last = Date.now();
    for (const client of clients) {
      send(client);
    }
  };
  const schedule = () => {
    timer ??= setTimeout(flush, Math.max(50, last + PUSH_MS - Date.now()));
  };
  cache = makeCache(schedule);
  const add = (res, key, chat) => {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
    const client = { res, key, chat, sent: '', chatSent: '' };
    clients.add(client);
    res.on('close', () => clients.delete(client));
    send(client);
  };
  const refreshBoards = () => {
    for (const client of clients) {
      const { parent } = message({ root, cache, orch }, client.key).hud;
      if (parent !== null) {
        void cache.refreshBoard(parent, true);
      }
    }
  };
  const publish = publisher(clients, cache);
  const close = () => clearTimeout(timer);
  return { add, schedule, ...turns(orch, clients, schedule), publish, refreshBoards, cache, close };
}

function serveFile(res, [file, type]) {
  res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' });
  res.end(readFileSync(path.join(import.meta.dirname, file)));
}

function route({ hub, act, chat }, req, res) {
  const url = new URL(req.url, `http://${HOST}`);
  if (chat(req, res, url)) {
    return;
  }
  if (req.method === 'POST' && url.pathname === '/action') {
    void act(req, res, `http://${HOST}:${req.socket.localPort}`);
  } else if (req.method === 'POST' && url.pathname === '/board') {
    hub.refreshBoards();
    res.writeHead(204).end();
  } else if (req.method !== 'GET') {
    res.writeHead(405).end();
  } else if (url.pathname === '/events') {
    // A followed chat is transcript text: only the own address gets it.
    const followed = ownHost(req) ? url.searchParams.get('chat') : null;
    hub.add(res, url.searchParams.get('key') || undefined, followed || undefined);
  } else if (Object.hasOwn(FILES, url.pathname)) {
    serveFile(res, FILES[url.pathname]);
  } else {
    res.writeHead(404).end();
  }
}

/** Calls `changed` when a file under `.claude/swarm/` changes. Returns the stop function. */
function watchSwarm(root, changed) {
  const dir = path.join(root, '.claude', 'swarm');
  mkdirSync(dir, { recursive: true });
  const watcher = watch(dir, { recursive: true }, changed);
  // A watch error (the folder was removed) must not stop the server: the timer still pushes changes.
  watcher.on('error', () => watcher.close());
  return () => watcher.close();
}

/** The orchestrators with their routes, the event streams and the control API. */
async function parts({ root, exec, spawn, kill, home }) {
  const source = await dataSource(root);
  let hub = null;
  const turnEnded = () => {
    hub.ended();
  };
  const orch = orchestrators({ root, spawn, kill, home, changed: turnEnded });
  hub = streams(root, (changed) => dataCache(source, changed), orch);
  const act = control({ root, exec, publish: hub.publish });
  return { hub, act, chat: chatRoutes(orch, hub.schedule) };
}

/**
 * Start the HUD server for the repo `root`. Port 0 takes a free port.
 * `exec` runs the `swarm.mjs` arguments of an action; the default starts the real command.
 * `spawn` and `kill` run and end the orchestrator processes; `home` holds the Claude Code projects folder.
 * @param {{ root: string, port: number, exec?: import('./hud-control.mjs').Exec,
 *   spawn?: typeof import('node:child_process').spawn, kill?: (pid: number) => void, home?: string }} options
 * @returns {Promise<{ url: string, loaded: () => Promise<void>, close: () => void }>}
 */
export async function startServer({ root, port, ...options }) {
  const { hub, act, chat } = await parts({ root, ...options });
  const server = createServer((req, res) => route({ hub, act, chat }, req, res));
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, HOST, resolve);
  });
  const stopWatch = watchSwarm(root, hub.schedule);
  const loaded = Promise.all([hub.cache.refreshWorktrees(), hub.cache.stale.refresh(true)]);
  // The tick also shows a runner whose heartbeat grew stale: no file changes then.
  const timer = setInterval(() => {
    void hub.cache.refreshWorktrees();
    void hub.cache.stale.refresh(false);
    hub.schedule();
  }, GIT_MS);
  const follow = setInterval(hub.follow, FOLLOW_MS);
  const close = () => {
    clearInterval(timer);
    clearInterval(follow);
    hub.close();
    stopWatch();
    server.close();
    server.closeAllConnections();
  };
  const done = async () => {
    await loaded;
  };
  return { url: `http://${HOST}:${server.address().port}/`, loaded: done, close };
}
