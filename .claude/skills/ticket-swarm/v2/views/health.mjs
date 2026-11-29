// The Health view of HUD v2: the score, one sentence, and the checks by group. SPEC section 5.8.
import { h, icon, s } from '../dom.mjs';
import { fixLine, needsValue } from '../fix.mjs';
import { healthSentence } from '../status.mjs';
import { ask } from '../ticket-actions.mjs';

const GROUPS = {
  context: 'Agent context',
  search: 'Code search',
  standards: 'Standards on main',
  tracker: 'Tracker and board',
  runtime: 'Swarm runtime',
  git: 'Git hygiene',
  custom: 'Custom checks',
};
const STATUS = {
  pass: { word: 'Pass', icon: 'pass', tone: 'green' },
  warn: { word: 'Warning', icon: 'need', tone: 'amber' },
  fail: { word: 'Fail', icon: 'died', tone: 'red' },
  skip: { word: 'Skipped', icon: 'skip', tone: 'grey' },
};

/** The view's navigation of the last draw: a dialog posts through it. */
const state = { nav: null };

/** Shows the exact command; it runs only after the owner confirms it. */
function confirmFix({ id, title, fix }) {
  const line = fixLine(fix);
  const blocked = Boolean(fix.command) && needsValue(line);
  const note = blocked
    ? 'Replace each <value> and run the command in a terminal.'
    : 'The command runs in the repo folder. Its output shows in the panel (Ctrl J).';
  ask(`Fix: ${title}`, [h('pre', { class: 'fix-command' }, line), h('p', {}, note)], {
    label: 'Run',
    disabled: blocked,
    submit: () => void state.nav.post('/action', { action: 'health-fix', id }),
  });
}

async function openFile({ id, title }) {
  let detail;
  try {
    const response = await fetch(`/health-file?id=${encodeURIComponent(id)}`);
    detail = await response.json();
  } catch (error) {
    detail = { error: error.message };
  }
  const body = detail.error ? h('p', {}, detail.error) : h('pre', { class: 'fix-file' }, detail.text);
  ask(detail.file ?? title, [body], {});
}

/** The one action of a check: Fix runs a command or a skill, Open shows the file. Null for none. */
function actionOf(check) {
  if (fixLine(check.fix)) {
    return { word: 'Fix', run: () => confirmFix(check) };
  }
  return check.fix?.open ? { word: 'Open', run: () => void openFile(check) } : null;
}

function button(text, mark, { primary = false, click }) {
  const props = { type: 'button', class: primary ? 'solid' : null, 'data-item': mark };
  const el = h('button', props, text);
  el.addEventListener('click', click);
  return el;
}

function row(check) {
  const status = STATUS[check.status];
  const action = actionOf(check);
  const blocks = check.blocking && check.status === 'fail';
  const word = h('span', { class: 'sr-only' }, ` (${status.word})`);
  const title = h('h3', {}, check.title, word);
  const facts = h('p', {}, blocks ? `${check.detail} · blocks Start` : check.detail);
  return h(
    'li',
    { class: 'check', 'data-check': check.id, 'data-status': check.status, tabindex: '-1' },
    h('span', { class: 'check-icon', 'data-tone': status.tone, title: status.word }, icon(status.icon)),
    h('div', {}, title, facts),
    action ? button(action.word, check.id, { primary: blocks, click: action.run }) : null,
  );
}

function group(id, checks) {
  const counted = checks.filter((c) => c.status !== 'skip');
  const passed = counted.filter((c) => c.status === 'pass').length;
  return h(
    'section',
    { class: 'health-group', 'data-group': id },
    h('header', {}, h('h2', {}, GROUPS[id] ?? id), h('span', {}, `${passed} of ${counted.length}`)),
    h('ul', {}, ...checks.map((check) => row(check))),
  );
}

/** The score in a ring: one arc per status, as long as its share of the counted checks. */
function ring({ checks, score }) {
  const total = checks.filter((c) => c.status !== 'skip').length;
  let start = 0;
  const arcs = ['pass', 'warn', 'fail'].map((status) => {
    const share = (100 * checks.filter((c) => c.status === status).length) / (total || 1);
    const arc = s('circle', {
      cx: 32,
      cy: 32,
      r: 28,
      pathLength: 100,
      'data-tone': STATUS[status].tone,
      'stroke-dasharray': `${Math.max(0, share - 1)} ${100 - Math.max(0, share - 1)}`,
      'stroke-dashoffset': -start,
    });
    start += share;
    return share > 0 ? arc : null;
  });
  const chart = s('svg', { viewBox: '0 0 64 64', 'aria-hidden': 'true' }, ...arcs);
  return h(
    'div',
    { class: 'ring', role: 'img', 'aria-label': `Health score ${score}` },
    chart,
    h('strong', {}, String(score)),
  );
}

/** The button of the first check that blocks: its action, else it brings its row into view. */
function blockingButton(checks) {
  const check = checks.find((c) => c.blocking && c.status === 'fail');
  if (!check) {
    return null;
  }
  const action = actionOf(check);
  const click =
    action?.run ??
    (() => {
      const target = document.querySelector(`[data-check="${CSS.escape(check.id)}"]`);
      target?.scrollIntoView({ block: 'center' });
      target?.focus();
    });
  return button(`${action?.word ?? 'Show'} the blocking check`, `hero:${check.id}`, { primary: true, click });
}

function hero(health) {
  const others = health.checks.filter((c) => c.status === 'warn' || (c.status === 'fail' && !c.blocking)).length;
  const many = others > 0 ? `${others} other checks need work and do not block.` : 'No other check needs work.';
  const sub = others === 1 ? '1 other check needs work and does not block.' : many;
  const words = h('div', {}, h('h2', {}, healthSentence(health)), h('p', {}, sub));
  return h('section', { class: 'health-hero' }, ring(health), words, blockingButton(health.checks));
}

export function render(el, model, nav) {
  state.nav = nav;
  const health = model?.health;
  const head = h(
    'header',
    { class: 'health-head' },
    h('h1', {}, 'Health'),
    h('p', {}, 'What must be green for agents to work well in this repo.'),
  );
  if (!health) {
    el.replaceChildren(head, h('p', { class: 'health-wait' }, 'The checks have no result yet.'));
    return;
  }
  const ids = [...new Set(health.checks.map((c) => c.group))];
  const groups = ids.map((id) =>
    group(
      id,
      health.checks.filter((c) => c.group === id),
    ),
  );
  el.replaceChildren(
    head,
    h('div', { class: 'health' }, hero(health), h('div', { class: 'health-groups' }, ...groups)),
  );
}
