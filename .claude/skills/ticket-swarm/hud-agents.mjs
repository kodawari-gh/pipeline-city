// The agents at work in a live run, from its ticket steps and agent streams, and its free slots.
import path from 'node:path';
import { loadConfig } from '../update-gh-board/board.mjs';
import { slotsMax } from './hud-actions.mjs';
import { changedMs, listFiles, readJson, readText } from './hud-files.mjs';
import { slotCount } from './hud-log.mjs';
import { overlap } from './peers.mjs';
import { readStream, streamEvents } from './stream.mjs';

export { pauseModel } from './pause.mjs';

/** The slot limit of the board config; a root with no config has the default one. */
function maxSlots(root) {
  try {
    return slotsMax(loadConfig(root));
  } catch {
    return slotsMax(null);
  }
}

/** The slot count the runner has, the one an untaken request asks for, and the limit. */
export function slotsModel(root, dir, { key, lines }) {
  const asked = readJson(path.join(dir, `${key}.slots.json`))?.slots;
  const pending = Number.isInteger(asked) && asked > 0 ? asked : null;
  return { now: slotCount(lines), pending, max: maxSlots(root) };
}

/** The roles that run in each step. */
const STEP_ROLES = {
  code: ['coder'],
  test: ['tester'],
  'code+test': ['coder', 'tester'],
  merger: ['merger'],
  review: ['reviewer'],
};

/** True when the last tool call has no result yet and is a command under `swarm.mjs lock`. */
function waitsOnLock(text) {
  let pending = null;
  for (const event of streamEvents(text)) {
    const content = Array.isArray(event.message?.content) ? event.message.content : [];
    for (const block of content) {
      if (block.type === 'tool_use') {
        pending = block;
      } else if (block.type === 'tool_result' && block.tool_use_id === pending?.id) {
        pending = null;
      }
    }
  }
  return /swarm\.mjs["']? lock /u.test(String(pending?.input?.command ?? ''));
}

/** The state of a running agent: `idle` until its stream has a tool call. */
function agentState(text, lastTool) {
  if (!lastTool) {
    return 'idle';
  }
  return waitsOnLock(text) ? 'lock' : 'working';
}

/**
 * The newest stream of `role` that has no result yet (a split review has one per part). Null when every stream
 * ended; '' when there is none.
 */
function openStream(dir, n, role) {
  const name = new RegExp(`^${n}-${role}(-\\d+)?\\.jsonl$`, 'u');
  const files = listFiles(dir)
    .filter((f) => name.test(f))
    .map((f) => path.join(dir, f))
    .toSorted((a, b) => changedMs(b) - changedMs(a));
  const open = files.map((f) => readText(f)).find((text) => !readStream(text).result);
  return open ?? (files.length > 0 ? null : '');
}

function agent({ dir, ticket }, role) {
  const text = openStream(dir, ticket.n, role);
  if (text === null) {
    return [];
  }
  const { lastTool } = readStream(text);
  return [
    {
      ticket: ticket.n,
      role,
      model: ticket.tier?.model ?? null,
      effort: ticket.tier?.effort ?? null,
      round: ticket.round,
      since: ticket.stepAt,
      state: agentState(text, lastTool),
      lastTool,
    },
  ];
}

/** The tickets that wait for a slot: resumed ones first, then the board's ready ones. */
function waiting(tickets, board) {
  const resume = tickets.filter((T) => T.phase === 'resume').map((T) => T.n);
  const busy = new Set(tickets.filter((T) => !['new', 'resume'].includes(T.phase)).map((T) => T.n));
  const ready = (board?.children ?? []).filter((c) => c.status === 'Ready' && !busy.has(c.n)).map((c) => c.n);
  return [...new Set([...resume, ...ready])];
}

/**
 * The cards of one running ticket. In a paused run, a ticket with no running agent holds at its step; a hard
 * pause cut the agents whose streams have no result.
 */
function ticketAgents({ dir, ticket, pause }) {
  const cards = (STEP_ROLES[ticket.step] ?? []).flatMap((role) => agent({ dir, ticket }, role));
  if (!pause) {
    return cards;
  }
  if (cards.length === 0) {
    const { n, step, round, stepAt } = ticket;
    return [{ ticket: n, role: null, step, round, since: stepAt, state: 'paused', lastTool: null }];
  }
  return pause.mode === 'hard' ? cards.map((c) => ({ ...c, state: 'paused' })) : cards;
}

/**
 * One entry per running role, then one per free slot with the ticket it takes next.
 * `dir` holds the run's streams; `tickets` are the model's tickets.
 */
export function agentList({ dir, tickets, slots, board, pause = null }) {
  const running = tickets.filter((T) => T.phase === 'running');
  const agents = running.flatMap((ticket) => ticketAgents({ dir, ticket, pause }));
  const next = pause ? [] : waiting(tickets, board);
  const free = Array.from({ length: Math.max(0, slots - running.length) }, (_, i) => ({
    state: 'free',
    next: next[i] ?? null,
  }));
  return [...agents, ...free];
}

/** Each live run, with the files it shares with each other live run. */
export function liveRuns(peers) {
  return peers.map(({ key, pid, running, files }) => ({
    key,
    pid,
    running,
    overlaps: peers
      .filter((p) => p.key !== key)
      .map((p) => ({ key: p.key, files: overlap(files, p.files) }))
      .filter((o) => o.files.length > 0),
  }));
}
