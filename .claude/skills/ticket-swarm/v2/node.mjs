// The full node of a ticket on the Feature view: its phase track, phase line, tier badge, pips, cost and foot
// line. SPEC sections 4.4 and 4.5. The import has no DOM access, so Node can test it.
import { h } from './dom.mjs';
import { nodeLabel } from './graph.mjs';
import { isDone, ticketState } from './lanes.mjs';
import { orb, pips, stateMark, tierBadge } from './marks.mjs';

/** The segments of the phase track. */
const PHASES = ['build', 'merge', 'gates', 'review', 'land'];

/** The segment of each runner step. */
const STEP_PHASE = { code: 0, test: 0, 'code+test': 0, merge: 1, merger: 1, gates: 2, review: 3, squash: 4 };

/** Segments before `at` are done; the one at `at` is active when `running`. */
const track = (at, running = false) =>
  PHASES.map((_, i) => {
    if (i < at) {
      return 'done';
    }
    return running && i === at ? 'active' : 'todo';
  });

const MINUTE = 60e3;

/** `3m`, `1h 12m`; empty for no date. */
export function elapsed(at, now = Date.now()) {
  const minutes = Math.floor((now - Date.parse(at)) / MINUTE);
  if (!Number.isFinite(minutes) || minutes < 0) {
    return '';
  }
  return minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

const isHuman = (ticket) => String(ticket.planned).toLowerCase() === 'human';

function doneLine({ round }) {
  if (!round) {
    return 'landed';
  }
  return `landed in ${round} round${round === 1 ? '' : 's'}`;
}

/**
 * Why the run of `ticket` cannot work on it now: its runner died, or a pause holds it with no agent. Null when
 * the run can.
 * @returns {string | null}
 */
export function haltOf(ticket, model) {
  const run = model.runs?.find((r) => r.key === ticket.run);
  if (run?.died) {
    return 'waits for you: runner died';
  }
  if (!run?.pause || agentsOf(ticket, model).length > 0) {
    return null;
  }
  // The runner ends an auto pause itself.
  return run.pause.by === 'auto' ? 'paused: waits for a slot' : 'paused: waits for you';
}

/** The track and line of a ticket where no agent and no runner works on it. */
function idle(ticket, { state, at, halt }) {
  if (state === 'stopped') {
    return { segments: track(at), line: 'stopped · waits for you' };
  }
  if (state === 'need' || isHuman(ticket)) {
    return { segments: track(at), line: 'waits for you' };
  }
  const open = ticket.openBlockers ?? ticket.blockedBy ?? [];
  if (open.length > 0) {
    return { segments: track(at), line: `blocked by ${open.map((n) => `#${n}`).join(' ')}` };
  }
  const line = halt ?? (state === 'blocked' ? 'held: waits for you' : 'ready: waits for a free slot');
  return { segments: track(at), line };
}

/**
 * The phase track of a ticket and the line below it: the active phase and its time, or why nothing runs.
 * @param {{ state?: string | null, status?: string | null, phase?: string | null, step?: string | null,
 *   stepAt?: string | null, round?: number, planned?: string | null, blockedBy?: number[],
 *   openBlockers?: number[] }} ticket
 * @param {number} [now] the time the line counts to
 * @param {string | null} [halt] why the run cannot work on the ticket, from `haltOf`
 * @returns {{ segments: ('done' | 'active' | 'todo')[], line: string }}
 */
export function phaseOf(ticket, now = Date.now(), halt = null) {
  if (isDone(ticket)) {
    return { segments: track(PHASES.length), line: doneLine(ticket) };
  }
  const state = ticketState(ticket);
  const at = STEP_PHASE[ticket.step] ?? (state === 'review' ? PHASES.indexOf('review') : 0);
  const waits = ticket.phase === 'resume' || ticket.state === 'resume';
  const works = !waits && (state === 'progress' || state === 'review');
  if (works && !halt) {
    const line = [PHASES[at], elapsed(ticket.stepAt, now)].filter(Boolean).join(' · ');
    return { segments: track(at, true), line };
  }
  return idle(ticket, { state: waits || works ? 'ready' : state, at, halt });
}

/**
 * The look of a node, one per row of the table of SPEC 4.5.
 * @returns {'blocked' | 'held' | 'ready' | 'progress' | 'review' | 'done' | 'needs' | 'stopped'}
 */
export function lookOf(ticket, siblings) {
  const state = ticketState(ticket, siblings);
  if (state === 'need') {
    return 'needs';
  }
  const own = ticket.phase === 'resume' ? 'ready' : state;
  if (own === 'progress' && ticket.step === 'review') {
    return 'review';
  }
  if (own !== 'ready') {
    return own;
  }
  // A blocker outside the feature is no sibling.
  if (ticket.openBlockers?.length > 0) {
    return 'blocked';
  }
  return isHuman(ticket) && ticket.phase !== 'resume' ? 'held' : 'ready';
}

/** The agents at work on `ticket`, the reviewer first. */
export function agentsOf(ticket, model) {
  const mine = ticket.agents ?? (model.hive?.agents ?? []).filter((a) => a.ticket === ticket.n && a.key === ticket.run);
  return mine.toSorted((a, b) => Number(b.role === 'reviewer') - Number(a.role === 'reviewer'));
}

/** The orb of the agent while a model works on the ticket, else the state mark. */
function stateIcon(ticket, { look, agents, model }) {
  const [first] = agents;
  if (!first?.model || !['progress', 'review'].includes(look)) {
    return stateMark(look);
  }
  const selected = model.hud?.selected === ticket.run ? model.run?.agents : null;
  const state = selected?.find((a) => a.ticket === ticket.n && a.role === first.role)?.state;
  const paused = Boolean(model.runs?.find((r) => r.key === ticket.run)?.pause);
  return orb({
    model: first.model,
    role: state === 'lock' ? 'lock' : first.role,
    still: paused || state === 'lock' || state === 'paused',
  });
}

/** The agents at work, else the runner step, else why the ticket needs the owner. */
function footLine(ticket, { look, agents, halt }) {
  if (agents.length > 0) {
    const cells = agents.map(({ role, tool }) => {
      const call = tool ? `${tool.name} ${tool.target}` : 'no tool call yet';
      return h('span', { class: 'cut', title: `${role}: ${call}` }, h('b', {}, role), ' ', h('code', {}, call));
    });
    return h('div', { class: 'node-foot' }, ...cells);
  }
  if (look === 'needs' || look === 'stopped') {
    const reason = ticket.reason ?? (look === 'stopped' ? 'stopped' : 'waits for you');
    return h('div', { class: 'node-foot note', title: reason }, h('span', { class: 'cut' }, reason));
  }
  const runs = !halt && ['progress', 'review'].includes(look) && ticket.step;
  return runs ? h('div', { class: 'node-foot' }, h('span', { class: 'cut' }, `runner · ${ticket.step}`)) : null;
}

/** The node of ticket `ticket` of `feature`, a link that selects it. */
export function ticketNode(ticket, { feature, model, selected }) {
  const look = lookOf(ticket, feature.tickets);
  const halt = haltOf(ticket, model);
  // A dead runner has no agent at work.
  const agents = halt ? [] : agentsOf(ticket, model);
  const { segments, line } = phaseOf(ticket, Date.now(), halt);
  const title = ticket.title ?? '';
  const cells = segments.map((segment) => h('i', { class: segment }));
  const bar = h('span', { class: 'phases', 'aria-hidden': 'true' }, ...cells);
  const name = h('span', { class: 'node-name' }, h('b', {}, `#${ticket.n}`), ' ', title);
  const cost = ticket.costUsd ? h('span', {}, `$${ticket.costUsd.toFixed(2)}`) : null;
  const rounds = ticket.round ? [h('span', {}, `R${ticket.round}`), pips(ticket.history)] : [];
  return h(
    'a',
    {
      class: 'node',
      'data-n': ticket.n,
      'data-state': look,
      href: `#feature/${feature.n}?sel=${ticket.n}`,
      title: `#${ticket.n} ${title}`,
      'aria-label': `${nodeLabel(ticket, feature.tickets)}, ${line}`,
      'aria-current': selected === ticket.n ? 'true' : null,
    },
    h('span', { class: 'node-title' }, stateIcon(ticket, { look, agents, model }), name),
    h('span', { class: 'node-phase' }, bar, line),
    h(
      'span',
      { class: 'node-meta' },
      tierBadge(ticket.tier, ticket.planned),
      h('span', { class: 'grow' }),
      ...rounds,
      cost,
    ),
    footLine(ticket, { look, agents, halt }),
  );
}
