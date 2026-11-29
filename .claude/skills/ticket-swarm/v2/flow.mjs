// The round flow of a ticket: the swarm loop as a small graph, with the arrows of each FAIL back to the roles
// that work again. SPEC section 4.10; the styles are in `flow.css`. The import has no DOM access, so Node can
// test it.
import { h, s } from './dom.mjs';
import { isDone } from './lanes.mjs';
import { orb } from './marks.mjs';

/** The parts of a round after the workers, in order. */
const STAGES = ['merge', 'gates', 'review'];
const FAILABLE = new Set(STAGES);

const workersOf = (ticket) => (ticket.noTests ? ['coder'] : ['coder', 'tester']);

/** The roles that the findings of `round` name. With no tester, each finding is for the coder. */
function namedRoles(ticket, round) {
  const names = new Set((round.findings ?? []).map(({ role }) => (ticket.noTests ? 'coder' : role)));
  return workersOf(ticket).filter((role) => names.has(role));
}

/**
 * The roles that work after `previous`, the last earlier round with findings (a stopped round has none): those
 * its findings name, else every worker.
 */
function launched(ticket, previous) {
  const named = previous ? namedRoles(ticket, previous) : [];
  return named.length > 0 ? named : workersOf(ticket);
}

function workerState(ticket, role) {
  const history = ticket.history ?? [];
  const round = history.at(-1);
  if (!round) {
    return isDone(ticket) ? 'done' : 'todo';
  }
  const ran = (round.agents ?? []).some((agent) => agent.role === role);
  const previous = history.slice(0, -1).findLast((r) => r.findings?.length);
  const asked = launched(ticket, previous).includes(role);
  const building = round.verdict === 'running' && (round.stage ?? 'build') === 'build';
  if (building) {
    // The runner records every attempt, also a cut or failed one: a live agent still works.
    if ((ticket.agents ?? []).some((agent) => agent.role === role)) {
      return 'active';
    }
    if (ran) {
      return 'done';
    }
    return asked ? 'active' : 'skip';
  }
  return ran || asked ? 'done' : 'skip';
}

function stageState(ticket, stage) {
  if (isDone(ticket) || ticket.step === 'squash') {
    return 'done';
  }
  const round = ticket.history?.at(-1);
  if (!round) {
    return 'todo';
  }
  if (round.verdict === 'pass') {
    return 'done';
  }
  const at = STAGES.indexOf(round.stage);
  const own = STAGES.indexOf(stage);
  if (own < at) {
    return 'done';
  }
  return own === at && round.verdict === 'running' ? 'active' : 'todo';
}

function landState(ticket) {
  if (isDone(ticket)) {
    return 'done';
  }
  return ticket.step === 'squash' ? 'active' : 'todo';
}

/** The arrows of one failed round: from the stage that failed to each role the findings name. */
function backsOf(ticket, round) {
  const failed = round.verdict === 'fail' || round.verdict === 'soft';
  if (!failed || !FAILABLE.has(round.stage)) {
    return [];
  }
  const soft = round.verdict === 'soft';
  return namedRoles(ticket, round).map((to) => ({ from: round.stage, to, round: round.round, soft }));
}

/**
 * The nodes of the loop of `ticket` with their states (`skip`: not run in this round), and the arrows of its
 * failed rounds.
 * @param {import('../hud-features.mjs').Ticket} ticket
 * @returns {{ nodes: { id: string, state: 'done' | 'active' | 'skip' | 'todo' }[],
 *   backs: { from: string, to: string, round: number, soft: boolean }[] }}
 */
export function flowModel(ticket) {
  const workers = workersOf(ticket).map((id) => ({ id, state: workerState(ticket, id) }));
  const stages = STAGES.map((id) => ({ id, state: stageState(ticket, id) }));
  return {
    nodes: [...workers, ...stages, { id: 'land', state: landState(ticket) }],
    backs: (ticket.history ?? []).flatMap((round) => backsOf(ticket, round)),
  };
}

// The geometry, in drawing units: `[x, width]` of each node. The page scales the units with the width.
const SIZES = {
  narrow: {
    width: 344,
    coder: [0, 70],
    tester: [0, 70],
    merge: [90, 56],
    gates: [158, 54],
    review: [224, 68],
    land: [304, 40],
  },
  wide: {
    width: 640,
    coder: [0, 110],
    tester: [0, 110],
    merge: [160, 100],
    gates: [294, 96],
    review: [424, 112],
    land: [570, 70],
  },
};
const HEIGHT = 112;
const NODE_HEIGHT = 22;
const MIDDLE = 56;
const ROWS = { coder: 39, tester: 73 };
/** The control height and the text baseline of the arrows above and below the nodes. */
const LOOPS = { coder: { bend: 6, text: 11 }, tester: { bend: 106, text: 110 } };

const rowOf = (ticket, id) => (ticket.noTests ? MIDDLE : (ROWS[id] ?? MIDDLE));

const EDGE_CLASS = { done: 'ok', active: 'flow', skip: 'wait', todo: 'wait' };

/** The lines from the workers to the merge, and from each part to the next. */
function edgesOf(ticket, states, size) {
  const [mergeX] = size.merge;
  const fromWorkers = workersOf(ticket).map((id) => {
    const [x, w] = size[id];
    const from = x + w;
    const mid = (from + mergeX) / 2;
    const y = rowOf(ticket, id);
    const kind = states[id] === 'done' ? 'ok' : 'wait';
    return s('path', {
      class: `flow-edge ${kind}`,
      d: `M${from},${y} C${mid},${y} ${mid},${MIDDLE} ${mergeX},${MIDDLE}`,
    });
  });
  const chain = [...STAGES, 'land'];
  const along = chain.slice(1).map((id, i) => {
    const [x, w] = size[chain[i]];
    const d = `M${x + w},${MIDDLE} H${size[id][0]}`;
    return s('path', { class: `flow-edge ${EDGE_CLASS[states[id]]}`, d });
  });
  return [...fromWorkers, ...along];
}

const markOf = ({ round, soft }) => `R${round} ${soft ? '≈' : '✕'}`;

let markers = 0;

/** The red arrows and, per role, one line of text with the rounds and their marks. */
function backArrows(ticket, backs, size) {
  const id = `flow-back-${++markers}`;
  const head = s(
    'marker',
    { id, viewBox: '0 0 6 6', refX: 5, refY: 3, markerWidth: 6, markerHeight: 6, orient: 'auto' },
    s('path', { class: 'flow-head', d: 'M0 0 6 3 0 6z' }),
  );
  const parts = [s('defs', {}, head)];
  for (const to of workersOf(ticket)) {
    const own = backs.filter((back) => back.to === to);
    if (own.length === 0) {
      continue;
    }
    const [x, w] = size[to];
    const end = x + w / 2;
    const side = to === 'tester' ? 1 : -1;
    const y = rowOf(ticket, to) + (side * NODE_HEIGHT) / 2;
    const { bend, text } = LOOPS[to];
    for (const from of new Set(own.map((back) => back.from))) {
      const [fx, fw] = size[from];
      const start = fx + fw / 2;
      parts.push(
        s('path', {
          class: 'flow-edge back',
          'data-from': from,
          'data-to': to,
          'marker-end': `url(#${id})`,
          d: `M${start},${MIDDLE + (side * NODE_HEIGHT) / 2} C${start},${bend} ${end},${bend} ${end},${y}`,
        }),
      );
    }
    const marks = [...new Set(own.map((back) => markOf(back)))].join(' · ');
    parts.push(s('text', { x: size.width * 0.43, y: text }, `${marks} back to the ${to}`));
  }
  return parts;
}

/** The role of the agent whose orb the node shows, or null: gates and land are no work of a model. */
function roleOf(ticket, id) {
  if (id === 'merge') {
    return ticket.step === 'merger' ? 'merger' : null;
  }
  if (id === 'review') {
    return 'reviewer';
  }
  return id === 'coder' || id === 'tester' ? id : null;
}

/** The orb of the agent of an active node. With a list of live agents, only an agent in it has one. */
function orbOf(ticket, id, agents) {
  const role = roleOf(ticket, id);
  if (!role) {
    return null;
  }
  if (!agents) {
    return orb({ model: ticket.history?.at(-1)?.tier?.model ?? ticket.tier?.model, role });
  }
  const agent = agents.find((a) => a.role === role);
  return agent ? orb({ model: agent.model, role }) : null;
}

const STATE_TEXT = { done: 'done', active: 'active', skip: 'not rerun', todo: 'to do' };
const STATE_MARKS = { done: '✓', skip: '⊖' };

function nodeOf(ticket, { id, state }, { size, agents }) {
  const [x, w] = size[id];
  const unit = (value) => `${(value / size.width) * 100}cqw`;
  const top = rowOf(ticket, id) - NODE_HEIGHT / 2;
  const mark = STATE_MARKS[state] ? h('span', { class: 'flow-mark', 'aria-hidden': 'true' }, STATE_MARKS[state]) : null;
  const label = `${id}: ${STATE_TEXT[state]}`;
  const agentOrb = state === 'active' ? orbOf(ticket, id, agents) : null;
  const note = state === 'skip' ? h('small', {}, STATE_TEXT.skip) : null;
  return h(
    'span',
    {
      class: 'flow-node',
      'data-node': id,
      'data-state': state,
      title: label,
      'aria-label': label,
      // The orb is an image of its own, with the name of the agent.
      role: agentOrb ? 'group' : 'img',
      style: `left:${unit(x)};top:${unit(top)};width:${unit(w)};height:${unit(NODE_HEIGHT)};font-size:${unit(note ? 10 : 11)}`,
    },
    mark,
    agentOrb,
    note ? h('span', { class: 'flow-name' }, id, note) : id,
  );
}

/**
 * The round flow of `ticket` as an element.
 * @param {import('../hud-features.mjs').Ticket} ticket
 * @param {{ wide?: boolean, agents?: { role: string, model: string | null }[] | null }} [options] `wide` fills
 * the width of its place; `agents` are those at work now, else the orbs take the model of the round
 * @returns {HTMLElement}
 */
export function roundFlow(ticket, { wide = false, agents = null } = {}) {
  const size = wide ? SIZES.wide : SIZES.narrow;
  const { nodes, backs } = flowModel(agents ? { ...ticket, agents } : ticket);
  const states = Object.fromEntries(nodes.map(({ id, state }) => [id, state]));
  const drawing = s(
    'svg',
    { viewBox: `0 0 ${size.width} ${HEIGHT}`, 'aria-hidden': 'true' },
    ...backArrows(ticket, backs, size),
    ...edgesOf(ticket, states, size),
  );
  const said = backs.map((back) => `${markOf(back)} from ${back.from} to the ${back.to}`).join(', ');
  return h(
    'div',
    {
      class: wide ? 'round-flow wide' : 'round-flow',
      role: 'group',
      'aria-label': said ? `Round flow. Back: ${said}` : 'Round flow',
    },
    h('div', { class: 'flow-canvas' }, drawing, ...nodes.map((node) => nodeOf(ticket, node, { size, agents }))),
  );
}
