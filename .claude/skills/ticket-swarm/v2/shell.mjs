// The shell of HUD v2: the routes, the view model stream, the bars and the bottom panel. A view is the module
// `views/<view>.mjs` with `render(el, model, nav)`; the shell needs no change for what a view shows.
import { perform } from './actions.mjs';
import { alarm, listenAudio } from './alarm.mjs';
import { diffModel } from './changes.mjs';
import * as stage from './choreography.mjs';
import { commandBox } from './command-box.mjs';
import { focusMark, listenKeys } from './keys.mjs';
import { parseHash } from './router.mjs';
import { eventTime, healthMark, inboxCount, lead, statusTexts } from './status.mjs';

const byId = (id) => document.querySelector(`#${id}`);
// `focus` is the ticket of a new route that waits for its node.
const state = { model: null, route: parseHash(location.hash), tab: 'log', actions: new Map(), focus: null };

/** What a view gets besides the model: its route, a way to another one, the inspector slot and a redraw. */
const navigation = () => ({
  ...state.route,
  go: (hash) => {
    location.hash = hash;
  },
  inspector: byId('inspector'),
  post,
  redraw: () => void renderView(),
});

async function renderView() {
  const { route } = state;
  const module = await import(`./views/${route.view}.mjs`);
  // The route may have changed while the module loaded.
  if (route !== state.route) {
    return;
  }
  const view = byId('view');
  view.dataset.view = route.view;
  // A new draw replaces the nodes: the focus stays on the same one.
  const mark = focusMark(view);
  stage.before(view);
  module.render(view, state.model, navigation());
  stage.play(view);
  const wanted = state.focus ? view.querySelector(`:is(.mini, .node)[data-n="${CSS.escape(state.focus)}"]`) : null;
  if (wanted) {
    state.focus = null;
    wanted.focus();
  } else if (mark) {
    view.querySelector(mark)?.focus({ preventScroll: true });
  }
  if (state.model?.hud.ready) {
    document.body.dataset.ready = '';
  }
}

function markActivity() {
  const { view } = state.route;
  const current = view === 'feature' ? 'map' : view;
  for (const link of document.querySelectorAll('.activity a')) {
    if (link.hash === `#${current}`) {
      link.setAttribute('aria-current', 'page');
    } else {
      link.removeAttribute('aria-current');
    }
  }
}

function badge(id, count) {
  const el = byId(id);
  el.textContent = count;
  el.hidden = count === 0;
}

function renderHealth(mark) {
  const count = byId('health-count');
  const status = byId('status-health');
  count.hidden = !mark;
  status.hidden = !mark;
  count.textContent = mark?.score ?? '';
  count.dataset.tone = mark?.tone ?? '';
  byId('status-health-text').textContent = mark ? `Health ${mark.score}` : '';
  status.title = mark?.text ?? '';
}

function renderBars() {
  const { model } = state;
  badge('inbox-count', inboxCount(model));
  renderHealth(healthMark(model));
  const first = lead(model);
  byId('lead').dataset.tone = first.tone;
  byId('lead-text').textContent = first.text;
  const { share, ...texts } = statusTexts(model);
  for (const [name, text] of Object.entries(texts)) {
    byId(`status-${name}`).textContent = text;
  }
  byId('usage').hidden = share === null;
  byId('usage-meter').value = share ?? 0;
  byId('usage-text').textContent = `${Math.round((share ?? 0) * 100)}%`;
}

const logText = () =>
  (state.model?.run?.events ?? [])
    .map(({ t, ticket, text }) => `${eventTime(t)} ${ticket ? `#${ticket} ` : ''}${text}`)
    .join('\n');

const outputText = () =>
  Array.from(state.actions.values(), ({ action, n, done, code, out }) => {
    const end = done ? `exit ${code}` : 'running';
    return `${action}${n ? ` #${n}` : ''} (${end})\n${out}`;
  }).join('\n');

function renderPanel() {
  for (const button of document.querySelectorAll('[data-tab]')) {
    button.setAttribute('aria-selected', String(button.dataset.tab === state.tab));
  }
  const text = state.tab === 'log' ? logText() : outputText();
  byId('panel-text').textContent = text || (state.tab === 'log' ? 'No log line.' : 'No output.');
}

function togglePanel() {
  const panel = byId('panel');
  panel.hidden = !panel.hidden;
}

function changeRoute() {
  state.route = parseHash(location.hash);
  state.focus = state.route.query.sel ?? null;
  stage.clear();
  byId('view').replaceChildren();
  byId('inspector').replaceChildren();
  byId('inspector').hidden = true;
  markActivity();
  void renderView();
}

/** A request of a command: true when it ran. Its output comes with the stream; a refusal shows in the Output tab. */
async function post(path, body) {
  let failure = null;
  try {
    const headers = { 'content-type': 'application/json' };
    const response = await fetch(path, { method: 'POST', headers, body: JSON.stringify(body) });
    if (!response.ok) {
      const { error } = await response.json();
      failure = { code: response.status, out: error };
    }
  } catch (error) {
    failure = { code: 1, out: error.message };
  }
  if (failure) {
    const action = body.action ?? path.slice(1);
    state.actions.set(`refused-${state.actions.size}`, { action, done: true, ...failure });
    state.tab = 'output';
    byId('panel').hidden = false;
    renderPanel();
  }
  return !failure;
}

const app = {
  go: (hash) => {
    location.hash = hash;
  },
  panel: togglePanel,
  post: (path, body) => void post(path, body),
};

function listenCommands() {
  const box = commandBox(() => state.model, app);
  byId('command').addEventListener('click', () => box.open());
  listenKeys({
    view: () => state.route.view,
    // An open dialog keeps its keys.
    busy: () => box.isOpen() || Boolean(document.querySelector('dialog[open]')),
    perform: (action) => perform(action, { model: state.model, route: state.route, app, box }),
  });
}

function listen() {
  addEventListener('hashchange', changeRoute);
  listenCommands();
  byId('panel-close').addEventListener('click', togglePanel);
  for (const button of document.querySelectorAll('[data-tab]')) {
    button.addEventListener('click', () => {
      state.tab = button.dataset.tab;
      renderPanel();
    });
  }
}

function connect() {
  const source = new EventSource('/events');
  source.addEventListener('message', (e) => {
    const prev = state.model;
    state.model = JSON.parse(e.data);
    stage.add(diffModel(prev, state.model), prev, state.model);
    alarm(state.model);
    renderBars();
    renderPanel();
    void renderView();
  });
  source.addEventListener('action', (e) => {
    const action = JSON.parse(e.data);
    state.actions.set(action.id, action);
    renderPanel();
  });
}

/** The theme choice of v1 holds here too; with no choice, the system theme. */
function applyTheme() {
  const theme = localStorage.getItem('hud.theme');
  if (theme === 'light' || theme === 'dark') {
    document.documentElement.dataset.theme = theme;
  }
}

applyTheme();
listenAudio();
listen();
changeRoute();
renderPanel();
connect();
