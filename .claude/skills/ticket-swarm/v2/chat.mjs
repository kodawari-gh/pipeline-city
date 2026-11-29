// The orchestrator chat of a parent in the inspector: its messages, its start action and a message box.
// SPEC section 5.2.
import { h } from './dom.mjs';

const message = ({ kind, text, tool }) => {
  const head = kind === 'tool' ? `${tool.name} ` : '';
  const [first] = text.trim().split('\n');
  return kind === 'user' || kind === 'assistant'
    ? h('p', { class: `msg ${kind}` }, text)
    : h('p', { class: 'msg step', title: text }, h('b', {}, head), first);
};

function draw(chat) {
  const { parts, parent, hud, data } = chat;
  const live = Boolean(hud?.orchestrators?.some((o) => o.parent === parent && o.live));
  const off = hud && !hud.chats;
  parts.turnOn.hidden = !off;
  parts.start.hidden = live;
  parts.form.hidden = off || !data || data.readOnly;
  const messages = off ? [] : (data?.messages ?? []);
  const empty = off ? 'Orchestrator chats are off.' : 'No messages yet.';
  const atEnd = parts.log.scrollHeight - parts.log.scrollTop - parts.log.clientHeight < 40;
  parts.log.replaceChildren(
    ...(messages.length > 0 ? messages.map((m) => message(m)) : [h('p', { class: 'msg step' }, empty)]),
  );
  if (atEnd) {
    parts.log.scrollTop = parts.log.scrollHeight;
  }
}

function elements(parent, post) {
  const turnOn = h('button', { type: 'button' }, 'Show orchestrator chats');
  turnOn.addEventListener('click', () => post('/settings', { chats: true }));
  const start = h('button', { type: 'button', class: 'primary' }, 'Start orchestrator');
  start.addEventListener('click', () => post('/orch', { action: 'start', parent, model: 'opus' }));
  const box = h('textarea', { rows: 2, maxlength: 8000, placeholder: 'Message the orchestrator' });
  const form = h('form', { class: 'chat-send' }, box, h('button', { type: 'submit' }, 'Send'));
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const text = box.value.trim();
    if (text) {
      box.value = '';
      post('/orch', { action: 'send', parent, text });
    }
  });
  return { turnOn, start, form, log: h('div', { class: 'chat-log', tabindex: '0', 'aria-label': 'Chat' }) };
}

/** Opens the chat of `parent` in the aside `inspector`. Its stream ends when the chat leaves the page. */
export function openChat(inspector, parent, post) {
  const parts = elements(parent, post);
  const el = h(
    'section',
    { class: 'chat' },
    h('h2', {}, `Orchestrator of #${parent}`),
    parts.turnOn,
    parts.start,
    parts.log,
    parts.form,
  );
  inspector.replaceChildren(el);
  inspector.hidden = false;
  const chat = { parts, parent, hud: null, data: null };
  const source = new EventSource(`/events?chat=p${parent}`);
  const take = (change) => (event) => {
    if (!el.isConnected || inspector.hidden) {
      source.close();
      return;
    }
    change(JSON.parse(event.data));
    draw(chat);
  };
  source.addEventListener(
    'message',
    take((model) => {
      chat.hud = model.hud;
    }),
  );
  source.addEventListener(
    'chat',
    take((data) => {
      chat.data = data;
    }),
  );
  draw(chat);
}
