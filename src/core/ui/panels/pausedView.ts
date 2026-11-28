// The elements of the Paused screen's spine: the rows, the utility line and its lists (Paused.ts).

import { h } from 'preact';
import { TestPoint } from '../kit/Pipeline';
import { STAGES } from '../kit/pipelineMarks';
import type { Item } from './pausedItems';
import { UTIL } from './pausedKeys';
import type { Row } from './pausedRows';

export type Branch = 'files' | 'tools' | 'help';
const BRANCHES: Branch[] = ['files', 'tools', 'help'];
const BRANCH_LABEL: Record<Branch, string> = { files: 'Files', tools: 'Tools', help: 'Help' };

// The sound of each entry (`data-cue`, src/app/audio/uiCues.ts). Resume closes the screen like Back; the rest click. Screens that open play a transition after the click.
const ROW_CUE: Record<string, string> = { Resume: 'ui_back', 'Save now': 'ui_confirm', 'Main menu': 'ui_confirm' };
const ROW_NEXT: Record<string, string> = {
  Settings: 'ui_transition_in',
  Controls: 'ui_transition_in',
  'Main menu': 'ui_transition_out',
};
const SUB_NEXT: Record<string, string> = {
  'New game': 'ui_transition_in',
  Levels: 'ui_transition_in',
  OS: 'ui_transition_in',
};

/** What the spine draws from: the focused group, the open list, and the handlers. */
export interface ViewCtx {
  readonly at: number;
  readonly branch: Branch | null;
  readonly hold: (g: number) => void;
  readonly setBranch: (b: Branch | null) => void;
  readonly items: (b: Branch) => Item[];
}

/** The toast of a manual save. */
export function savedToast(): ReturnType<typeof h> {
  const mark = h('b', null, '[ ok ]');
  const word = h('span', null, 'Saved');
  return h('div', { class: 'card toast menu-toast', role: 'status' }, mark, word);
}

const rowEl = (r: Row, g: number, v: ViewCtx) =>
  h(
    'button',
    {
      key: r.label,
      class: `mm-btn pl-row ${r.hero === true ? 'hero' : ''} ${v.at === g ? 'pl-chip' : ''}`,
      role: 'menuitem',
      'data-group': g,
      title: r.title,
      'data-cue': ROW_CUE[r.label] ?? 'ui_click',
      'data-cue-next': ROW_NEXT[r.label],
      onPointerEnter: () => {
        v.hold(g);
      },
      onFocus: () => {
        v.hold(g);
      },
      onClick: r.run,
    },
    h('span', { class: 'pl-tag', 'data-tag': STAGES[g], 'aria-hidden': 'true' }),
    h(
      'span',
      { class: 'pl-text' },
      h('span', { class: 'pl-label' }, r.label),
      r.meta === undefined ? null : h('span', { class: 'pl-meta-row' }, r.meta),
    ),
  );

const subEl = (it: Item) =>
  it.info === true
    ? h('div', { key: it.label, class: 'menu-info', role: 'none', title: it.title }, it.text)
    : h(
        'button',
        {
          key: it.label,
          class: `mm-btn pl-sub-item ${it.danger === true ? 'danger' : ''}`,
          role: 'menuitem',
          title: it.title,
          'data-cue': 'ui_click',
          'data-cue-next': SUB_NEXT[it.label],
          onClick: it.run,
        },
        it.text,
      );

const utilEl = (b: Branch, v: ViewCtx) => {
  const label = BRANCH_LABEL[b];
  const isOpen = v.branch === b;
  const button = h(
    'button',
    {
      class: 'mm-btn pl-util',
      role: 'menuitem',
      'data-cue': 'ui_click',
      'aria-haspopup': 'menu',
      'aria-expanded': isOpen,
      'aria-controls': `pl-${b}`,
      'data-group': UTIL,
      onFocus: () => {
        v.hold(UTIL);
      },
      onPointerEnter: () => {
        v.hold(UTIL);
      },
      onClick: () => {
        v.setBranch(isOpen ? null : b);
      },
    },
    label,
  );
  const list =
    isOpen &&
    h(
      'div',
      { class: 'pl-sub', id: `pl-${b}`, role: 'group', 'aria-label': label },
      v.items(b).map((it) => subEl(it)),
    );
  return h('span', { key: b, class: 'pl-util-item', role: 'none' }, button, list);
};

/** The spine: the rows, the utility line and (not on a phone) the test point. */
export function spine(rows: Row[], v: ViewCtx, phone: boolean): ReturnType<typeof h> {
  const tag = h('span', { class: `pl-tag pl-util-tag ${v.at === UTIL ? 'pl-chip' : ''}`, 'aria-hidden': 'true' });
  const utilities = h(
    'div',
    { class: 'pl-util-row', role: 'none' },
    tag,
    BRANCHES.map((b) => utilEl(b, v)),
  );
  const rowEls = rows.map((r, g) => rowEl(r, g, v));
  const testPoint = !phone && h(TestPoint, null);
  return h('div', { class: 'pl-spine', role: 'menu', 'aria-label': 'Paused' }, rowEls, utilities, testPoint);
}
