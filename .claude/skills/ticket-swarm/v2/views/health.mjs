// The Health view of HUD v2: one row per thing that finished work left behind (`model.warnings`), with its
// command. The checks of SPEC section 5.8 are not built yet.
import { h } from '../dom.mjs';

function cleanUp(post) {
  const button = h('button', { type: 'button' }, 'Clean up');
  button.addEventListener('click', () => void post('/action', { key: null, action: 'gc', args: {} }));
  return button;
}

function row({ id, text, command }, post) {
  return h(
    'li',
    { 'data-check': id },
    h('div', {}, h('p', {}, text), command ? h('code', {}, command) : null),
    id === 'stale' ? cleanUp(post) : null,
  );
}

export function render(el, model, nav) {
  const warnings = model?.warnings ?? [];
  const seen = JSON.stringify(warnings);
  // An unchanged list stays, so that a button keeps its focus.
  if (el.querySelector(':scope > .health')?.dataset.seen === seen) {
    return;
  }
  const rows = warnings.map((warning) => row(warning, nav.post));
  const list = rows.length > 0 ? h('ul', {}, ...rows) : h('p', {}, 'Nothing is left behind.');
  const note = h('p', { class: 'health-note' }, 'The other checks are not built yet.');
  el.replaceChildren(h('div', { class: 'health', 'data-seen': seen }, h('h1', {}, 'Health'), list, note));
}
