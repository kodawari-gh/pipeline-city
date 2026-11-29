// What a run's event log says, for the HUD: events, failures, alerts, slots and tiers.
import { STOPPED } from './ladder.mjs';

const SWARM = 'node .claude/skills/ticket-swarm/swarm.mjs';
const BOARD = 'node .claude/skills/update-gh-board/board.mjs';

/** @typedef {{ t: string, ticket: number | null, text: string }} LogLine */

/**
 * The stamped lines of a log. A line with no stamp (the rest of a long message) is left out.
 * @returns {LogLine[]}
 */
export function logLines(text) {
  return text.split(/\r?\n/u).flatMap((line) => {
    const g = /^(?<t>\d\d:\d\d) (?:#(?<n>\d+):? )?(?<text>.*)$/u.exec(line)?.groups;
    return g ? [{ t: g.t, ticket: g.n ? Number(g.n) : null, text: g.text }] : [];
  });
}

// A catch-up run logs no START: it starts with `catch-up: merge <ref> into <base>` and ends with
// `catch-up DONE`.
const lastStart = (lines) => lines.findLastIndex((l) => /^(?:START |catch-up: merge .* into )/u.test(l.text));

/** The stamp of the last start line, null with none. */
export const startedAt = (lines) => lines[lastStart(lines)]?.t ?? null;

/** True when no end line follows the last start line. */
export function unfinished(lines) {
  const start = lastStart(lines);
  return !lines.slice(start + 1).some((l) => /^(?:FINISHED|catch-up DONE)/u.test(l.text));
}

const KINDS = [
  ['need', /^NEED /u],
  ['fail', /^(?:STOP |reviewer FAIL|check failed)|^\S+ attempt \d+ failed/u],
  ['pass', /^(?:reviewer PASS|check ok|DONE |squashed |catch-up DONE)/u],
];

const kindOf = (text) => KINDS.find(([, re]) => re.test(text))?.[0] ?? 'info';

/** The last 50 lines, in log order. */
export const events = (lines) =>
  lines.slice(-50).map(({ t, ticket, text }) => ({ t, ticket, text, kind: kindOf(text) }));

const FAILURES = [
  ['FAIL', /^reviewer FAIL/u],
  ['GATE', /^check failed \(/u],
  ['NEED', /^NEED /u],
  ['STOP', /^STOP /u],
];

function findingOf(f) {
  const at = f.line ? `:${f.line}` : '';
  return { role: f.role ?? null, size: f.size ?? null, text: `${f.file ?? ''}${at} ${f.problem ?? ''}`.trim() };
}

/**
 * The last 20 failures, newest first. The state keeps only a ticket's latest findings: they go to its newest
 * review or gate failure.
 */
export function failures(lines, tickets) {
  const used = new Set();
  const found = [];
  for (const l of lines.toReversed()) {
    const kind = FAILURES.find(([, re]) => re.test(l.text))?.[0];
    if (!kind) {
      continue;
    }
    let findings = [];
    if ((kind === 'FAIL' || kind === 'GATE') && !used.has(l.ticket)) {
      used.add(l.ticket);
      const list = tickets[l.ticket]?.findings;
      findings = Array.isArray(list) ? list.filter(Boolean).map((f) => findingOf(f)) : [];
    }
    found.push({ t: l.t, ticket: l.ticket, kind, text: l.text, findings });
    if (found.length === 20) {
      break;
    }
  }
  return found;
}

/** The command that starts the run again, from its last start line, else from its key. */
export function rerunCommand(key, base, lines) {
  const start = lines.findLast((l) => l.text.startsWith('START '))?.text ?? '';
  const tickets = /^START tickets (?<list>(?:#\d+ )+)/u.exec(start)?.groups.list;
  const only = tickets?.match(/\d+/gu).join(',') ?? /^t(?<list>\d+(?:-\d+)*)$/u.exec(key)?.groups.list;
  if (only) {
    return `${SWARM} ticket ${only.replaceAll('-', ',')}${base ? ` --base ${base}` : ''}`;
  }
  const p = /^p(?<n>\d+)(?<catchup>-catchup)?$/u.exec(key)?.groups;
  if (!p) {
    return null;
  }
  if (p.catchup) {
    return `${SWARM} catchup ${p.n}`;
  }
  const other = base && base !== `parent/${p.n}`;
  return `${SWARM} run ${p.n}${other ? ` --base ${base}` : ''}`;
}

/** Lines after which an earlier NEED or STOP of the same ticket needs nobody. */
const CLEARS = /^(?:round \d+|resuming |retry taken|DONE |passed review|closed outside)/u;

/** The alert kind of a log line; null when it asks for nothing. */
function alertKind(text) {
  if (text.startsWith('NEED ')) {
    return 'need';
  }
  return /^STOP (?<kind>blocked|exhausted|critical)\b/u.exec(text)?.groups.kind ?? null;
}

function alertCommand(kind, text, { key, ticket, rerun }) {
  if (text.startsWith('NEED planned model')) {
    return `${BOARD} planned ${ticket} <Haiku|Sonnet|Opus>`;
  }
  return kind === 'blocked' || kind === 'exhausted' ? `${SWARM} retry ${key} ${ticket}` : rerun;
}

/** The open NEED or STOP line of each ticket. */
function openLines(lines) {
  const open = new Map();
  for (const l of lines.filter((x) => x.ticket !== null)) {
    const kind = alertKind(l.text);
    if (kind) {
      open.set(l.ticket, { kind, text: l.text, t: l.t });
    } else if (CLEARS.test(l.text)) {
      open.delete(l.ticket);
    }
  }
  return open;
}

/** The stable id of an alert. `t` is the time of its log line; an alert from the state alone has none. */
export const alertId = (key, { t, kind, ticket }) => `${key}|${t ?? ''}|${kind}|${ticket ?? ''}`;

/** What needs the owner now: the open log lines, and each stopped ticket of the state the log says nothing of. */
export function ticketAlerts({ key, lines, tickets, rerun }) {
  const open = openLines(lines);
  for (const [n, T] of Object.entries(tickets)) {
    if (T.phase === 'done' || T.phase === 'closed') {
      open.delete(Number(n));
    } else if (STOPPED.has(T.phase) && !open.has(Number(n))) {
      const kind = T.phase === 'permission' ? 'need' : T.phase;
      const head = kind === 'need' ? 'NEED permission' : `STOP ${kind}`;
      open.set(Number(n), { kind, text: `${head}: ${T.reason ?? ''}` });
    }
  }
  return [...open].map(([ticket, { kind, text, t }]) => ({
    id: alertId(key, { t, kind, ticket }),
    kind,
    ticket,
    text,
    command: alertCommand(kind, text, { key, ticket, rerun }),
  }));
}

/** The runner's slot count: the last one the log names; a `ticket` run has at least one per ticket. */
export function slotCount(lines) {
  let slots = 2;
  for (const { text } of lines) {
    const named = /^(?:START parent .* slots|slots now) (?<k>\d+)$/u.exec(text)?.groups.k;
    if (named) {
      slots = Number(named);
    } else if (text.startsWith('START tickets ')) {
      slots = Math.max(2, text.split(' base ')[0].match(/#\d+/gu)?.length ?? 0);
    }
  }
  return slots;
}

/** The tier of ticket `n`'s last round in the log; null when it has none. */
export function loggedTier(lines, n) {
  for (const l of lines.toReversed()) {
    const g = l.ticket === n ? /^round \d+ (?<model>haiku|sonnet|opus) (?<effort>\w+):/u.exec(l.text)?.groups : null;
    if (g) {
      return { model: g.model, effort: g.effort };
    }
  }
  return null;
}
