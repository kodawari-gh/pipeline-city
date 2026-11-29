// The shell of HUD v2: the routes, the view model stream, the bars and the bottom panel. A view is the module
// `views/<view>.mjs` with `render(el, model, nav)`; the shell needs no change for what a view shows.
import { parseHash } from './router.mjs';
import { eventTime, inboxCount, lead, statusTexts } from './status.mjs';

const byId = (id) => document.querySelector(`#${id}`);
const state = { model: null, route: parseHash(location.hash), tab: 'log', actions: new Map() };

/** What a view gets besides the model: its route, a way to another one, and the inspector slot. */
const navigation = () => ({
  ...state.route,
  go: (hash) => {
    location.hash = hash;
  },
  inspector: byId('inspector'),
});

async function renderView() {
  const { route } = state;
  const module = await import(`./views/${route.view}.mjs`);
  // The route may have changed while the module loaded.
  if (route !== state.route) {
    return;
  }
  module.render(byId('view'), state.model, navigation());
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

function renderBars() {
  const { model } = state;
  badge('inbox-count', inboxCount(model));
  badge('health-count', model.warnings.length);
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
  byId('view').replaceChildren();
  byId('inspector').replaceChildren();
  byId('inspector').hidden = true;
  markActivity();
  void renderView();
}

function listen() {
  addEventListener('hashchange', changeRoute);
  addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.key.toLowerCase() === 'j') {
      e.preventDefault();
      togglePanel();
    }
  });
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
    state.model = JSON.parse(e.data);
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
listen();
changeRoute();
renderPanel();
connect();
