// The Map view of HUD v2: `main` as a trunk, one lane per feature, the loose tickets and the shipped features.
// SPEC section 5.1.
import { h, icon } from '../dom.mjs';
import { hiveBar } from '../hive.mjs';
import { age, FILTERS, laneInfo, STATES, ticketState } from '../lanes.mjs';
import { featureGraph, looseNodes } from '../mini-graph.mjs';

const LEGEND = ['blocked', 'ready', 'progress', 'review', 'done', 'need'];

/** What stays between two draws: the filter, the last draw, and the start request of each parent. */
const view = { filter: 'all', draw: null, sent: new Map() };

const money = (usd) => `$${(usd ?? 0).toFixed(2)}`;

const plural = (n, one) => `${n} ${n === 1 ? one : `${one}s`}`;

/** Starts the orchestrator of `parent`: the start action of v1. A start also restarts a runner that died. */
async function start(parent) {
  view.sent.set(parent, { busy: true });
  view.draw();
  try {
    const response = await fetch('/orch', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'start', parent, model: 'opus' }),
    });
    if (response.ok) {
      view.sent.delete(parent);
    } else {
      const { error } = await response.json();
      view.sent.set(parent, { error });
    }
  } catch (error) {
    view.sent.set(parent, { error: error.message });
  }
  view.draw();
}

function actionOf(feature, action) {
  if (action === 'review') {
    const { url } = feature.pr;
    const href = /^https?:/u.test(url) ? url : null;
    return h('a', { class: 'button accent', href, target: '_blank', rel: 'noopener' }, 'Review PR');
  }
  const sent = view.sent.get(feature.n);
  const button = h(
    'button',
    { type: 'button', class: action === 'start' ? 'primary' : null, disabled: sent?.busy },
    action === 'start' ? 'Start swarm' : 'Restart runner',
  );
  button.addEventListener('click', () => void start(feature.n));
  return [button, sent?.error ? h('span', { class: 'lane-error', role: 'alert' }, sent.error) : null];
}

function stateBar(tickets) {
  const states = tickets.map((t) => ticketState(t, tickets));
  const parts = Object.entries(STATES).flatMap(([id, { word, color }]) => {
    const count = states.filter((state) => state === id).length;
    if (count === 0) {
      return [];
    }
    const part = h('i', { title: `${count} ${word}` });
    part.style.flex = String(count);
    part.style.background = `var(--${color})`;
    return [part];
  });
  return h('div', { class: 'state-bar', role: 'img', 'aria-label': parts.map((p) => p.title).join(', ') }, ...parts);
}

function laneHead(feature, info) {
  const { n, title, done, total, costUsd, base } = feature;
  const numbers = [`${done} of ${total} done`, money(costUsd), info.agents ? plural(info.agents, 'agent') : null];
  return h(
    'div',
    { class: 'lane-head' },
    h(
      'a',
      { class: 'lane-title', href: `#feature/${n}` },
      icon(info.kind),
      h('b', {}, `#${n}`),
      h('span', {}, title ?? ''),
    ),
    h(
      'div',
      { class: 'chips' },
      h('span', { class: 'chip', 'data-tone': info.chip.tone }, info.chip.text),
      info.needs ? h('span', { class: 'chip', 'data-tone': 'amber' }, `${info.needs} needs you`) : null,
    ),
    stateBar(feature.tickets),
    h('div', { class: 'lane-numbers' }, `${numbers.filter(Boolean).join(' · ')} · `, h('code', {}, base)),
  );
}

function lane(feature, info, nav) {
  const action = info.action ? [actionOf(feature, info.action)].flat() : [];
  const el = h(
    'section',
    { class: 'lane', 'data-n': feature.n, 'data-kind': info.kind, 'data-needs': info.needs > 0 },
    laneHead(feature, info),
    featureGraph(feature),
    h('div', { class: 'lane-go' }, ...action),
  );
  el.addEventListener('click', (event) => {
    if (!event.target.closest('a, button')) {
      nav.go(`#feature/${feature.n}`);
    }
  });
  return el;
}

function looseLane(tickets) {
  const mark = icon('planned');
  const name = h('span', {}, 'Loose tickets');
  const base = h('code', {}, 'main');
  const head = h(
    'div',
    { class: 'lane-head' },
    h('div', { class: 'lane-title' }, mark, name),
    h('div', { class: 'lane-numbers' }, 'Tickets with no parent feature. Base: ', base),
  );
  return h('section', { class: 'lane', 'data-kind': 'loose' }, head, looseNodes(tickets));
}

function shippedLine({ n, title, total, rounds, costUsd, closedAt }) {
  const merged = age(closedAt);
  const numbers = [plural(total, 'ticket'), plural(rounds, 'round'), money(costUsd), merged && `merged ${merged}`];
  return h(
    'a',
    { class: 'commit', 'data-n': n, href: `#feature/${n}` },
    h('code', {}, `#${n}`),
    h('b', {}, title ?? ''),
    h('span', {}, numbers.filter(Boolean).join(' · ')),
  );
}

function header(counts) {
  const filters = FILTERS.map(({ id, name }) => {
    const button = h(
      'button',
      { type: 'button', 'data-filter': id, 'aria-pressed': String(view.filter === id) },
      `${name} ${counts[id]}`,
    );
    button.addEventListener('click', () => {
      view.filter = id;
      view.draw();
    });
    return button;
  });
  const legend = LEGEND.map((id) => {
    const dot = h('i');
    dot.style.background = `var(--${STATES[id].color})`;
    return h('span', {}, dot, STATES[id].word);
  });
  return h(
    'header',
    { class: 'map-head' },
    h('h1', {}, 'Map'),
    h('div', { class: 'seg', role: 'group', 'aria-label': 'Filters' }, ...filters),
    h('div', { class: 'legend' }, ...legend),
  );
}

const noFeature = () =>
  h(
    'div',
    { class: 'no-feature' },
    h('h2', {}, 'No feature yet'),
    h('a', { class: 'primary', href: '#plan' }, 'New feature'),
  );

/** The lanes the filter keeps, then the loose tickets and the shipped lines. */
function trunk(model, lanes, nav) {
  const { features = [], loose = [], shipped = [] } = model;
  const { filter } = view;
  const { keeps } = FILTERS.find((f) => f.id === filter);
  const kept = lanes.filter(([feature, info]) => keeps(feature, info));
  const lines = ['all', 'shipped'].includes(filter) ? shipped : [];
  return h(
    'div',
    { class: 'trunk' },
    h('div', { class: 'trunk-head' }, h('span', { class: 'ref' }, 'main')),
    features.length === 0 ? noFeature() : null,
    ...kept.map(([feature, info]) => lane(feature, info, nav)),
    filter === 'all' && loose.length > 0 ? looseLane(loose) : null,
    lines.length > 0 ? h('h2', { class: 'caps' }, 'Shipped') : null,
    ...lines.map((line) => shippedLine(line)),
  );
}

/** The number each filter shows: its lanes, and for `shipped` the shipped features. */
function countsOf(lanes, shipped) {
  const counts = {};
  for (const { id, keeps } of FILTERS) {
    counts[id] = lanes.filter(([feature, info]) => keeps(feature, info)).length;
  }
  return { ...counts, shipped };
}

function draw(el, model, nav) {
  // Before the first read of the server, an empty list means nothing.
  const waits = !model || (model.hud?.ready === false && !model.features?.length);
  const features = model?.features ?? [];
  const lanes = features.map((feature) => [feature, laneInfo(feature, model)]);
  const counts = countsOf(lanes, model?.shipped?.length ?? 0);
  const body = waits ? h('p', { class: 'no-feature' }, 'Loading') : trunk(model, lanes, nav);
  const map = h('div', { class: 'map' }, header(counts), body);
  // The hive bar stays in place: a moved or new one would drop the focus of its stepper.
  const old = el.querySelector(':scope > .map');
  if (old) {
    old.replaceWith(map);
  } else {
    el.replaceChildren(map);
  }
  hiveBar(el, model);
}

export function render(el, model, nav) {
  view.draw = () => draw(el, model, nav);
  view.draw();
}
