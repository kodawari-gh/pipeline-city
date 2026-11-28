/* oxlint-disable import/max-dependencies -- the Paused screen puts its rows, items, view, keys and the save loading together, each in its own module */
import * as preact from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { lastRunSpeed, snapshot } from '@/app/store';
import type { Snapshot } from '@/worker/game/game';
import { billChip, fmtTicks } from '../logic';
import { mouseMayMoveFocus } from '../menuNav';
import { DisplayTitle, TraceLayer } from '../kit/Pipeline';
import { PHONE_QUERY } from '../kit/pipelineMarks';
import { gameMenuOpen, tutorial } from '../state';
import { loadFromFile } from './loadgame';
import { itemsOf } from './pausedItems';
import { onPausedKey, onPausedOpen } from './pausedKeys';
import { pauseRows } from './pausedRows';
import { savedToast, spine } from './pausedView';

export { escTarget } from './pausedKeys';

// The PAUSED screen (ticket #40; SPEC §5.10, §9, §10): the in-game menu, opened by Esc or the Menu button. A Pipeline spine over the frozen room:
// Resume (the hero), Save now, Settings, Controls, Main menu, then the utility line Files, Tools and Help, each with its own list. It holds the
// clock while it is open (state.ts). Keys: ↑ ↓ move, ← → move along the utility line, Enter opens, Esc closes the inner list, then the menu.
// Styles: ui.css (the Pipeline section, `.pl-menu.paused`). Parts: pausedRows.ts, pausedItems.ts, pausedView.ts, pausedKeys.ts.

/** The spine labels, top to bottom: Resume first, then the rows, then the utilities. */
export const PAUSE_SPINE = [
  'Resume',
  'Save now',
  'Settings',
  'Controls',
  'Main menu',
  'Files',
  'Tools',
  'Help',
] as const;

/** What a screen reader hears when the screen opens. */
export const PAUSED_ANNOUNCE = 'Paused. Clock stopped.';

/**
 * The labels of the three utility lists. `phone`: the HUD segments that the phone bar does not show are rows of Tools (power bill, machine
 * state, net, OS) with the slow motion switch. `tutorial`: Skip tutorial is listed while the tutorial runs.
 */
export function utilityLists(phone: boolean, inTutorial = false): { files: string[]; tools: string[]; help: string[] } {
  return {
    files: ['Export game', 'Import game', 'New game'],
    tools: phone
      ? ['Stats', 'Trace', 'Levels', 'Power bill', 'Machine', 'Network', 'OS', 'Zoom slow']
      : ['Stats', 'Trace', 'Levels'],
    help: inTutorial
      ? ['Replay tutorial', 'Skip tutorial', 'Show hints again']
      : ['Replay tutorial', 'Show hints again'],
  };
}

/** What the HUD tells the screen about two features, so core code imports none: the network chip and whether a tutorial step is on. */
export interface PausedFeatures {
  netChip: (s: Snapshot) => { text: string; title: string } | null;
  tutorialOn: (s: Snapshot) => boolean;
}
const NO_FEATURES: PausedFeatures = { netChip: () => null, tutorialOn: () => false };

type ItemCtx = Parameters<typeof itemsOf>[1];
type ViewCtx = Parameters<typeof spine>[1];
type Branch = ViewCtx['branch'];

/** The live state of the open screen, drawn by `layer`. */
interface PausedState {
  readonly root: { current: HTMLDivElement | null };
  readonly fileInput: { current: HTMLInputElement | null };
  readonly saved: boolean;
  readonly phone: boolean;
  readonly close: () => void;
  readonly rows: ReturnType<typeof pauseRows>;
  readonly view: ViewCtx;
  readonly onKey: (e: KeyboardEvent) => void;
}

/** The open utility list. Its ref is read by the Esc handler, which closes the list before the screen. */
function useBranch() {
  // oxlint-disable-next-line react/hook-use-state -- `setBranch` below also writes the ref
  const [branch, setBranchState] = useState<Branch>(null);
  const branchRef = useRef<Branch>(null);
  const setBranch = (b: Branch) => {
    branchRef.current = b;
    setBranchState(b);
  };
  return { branch, branchRef, setBranch };
}

/** The item context of the utility lists: the HUD chips of this snapshot and the screen's actions. */
function itemCtx(s: Snapshot | null, features: PausedFeatures, base: Pick<ItemCtx, 'close' | 'pickFile'>): ItemCtx {
  return { ...base, s, bill: s ? billChip(s) : null, net: s ? features.netChip(s) : null };
}

/** The screen's state and handlers. The first row takes focus when it opens; Esc and outside-click handlers are live while it is open. */
function usePaused(s: Snapshot | null, open: boolean, features: PausedFeatures): PausedState {
  const root = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const lastKey = useRef<number | null>(null);
  const [saved, setSaved] = useState(false);
  // The focused group: 0 to 4 are the rows, UTIL the utility line.
  const [at, setAt] = useState(0);
  const { branch, branchRef, setBranch } = useBranch();
  // The layout (SPEC §6.1) and the HUD's own phone breakpoint (ui.css, Hud.tsx): the bar hides its segments at the second one.
  const phone = globalThis.matchMedia?.(PHONE_QUERY).matches ?? false;
  const hudPhone = globalThis.matchMedia?.('(max-width: 48em)').matches ?? false;
  void tutorial.value; // (the tutorial state is read here, so the screen draws again when a step changes)
  const lists = utilityLists(hudPhone, s !== null && features.tutorialOn(s));
  const close = () => {
    setBranch(null);
    gameMenuOpen.value = false;
  };
  const hold = (g: number) => {
    if (mouseMayMoveFocus(lastKey.current, Date.now())) {
      setAt(g);
    }
  };
  const items = itemCtx(s, features, { close, pickFile: () => fileInput.current?.click() });
  useEffect(() => {
    if (!open) {
      setBranch(null);
    }
    return open ? onPausedOpen({ root, setAt, branchRef, setBranch, close }) : undefined;
    // (re-run only when the screen opens or closes)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  // A list opened from its utility line takes focus on its first entry.
  useEffect(() => {
    if (branch) {
      root.current?.querySelector<HTMLElement>(`#pl-${branch} [role="menuitem"]`)?.focus();
    }
  }, [branch]);
  const view: ViewCtx = { at, branch, hold, setBranch, items: (b) => itemsOf(lists[b], items) };
  const onKey = (e: KeyboardEvent) => {
    onPausedKey(e, { root, lastKey, setAt });
  };
  return { root, fileInput, saved, phone, close, rows: pauseRows({ saved, setSaved, close }), view, onKey };
}

/** The title, the spine, the key hints and the trace of the open screen. */
function stack(p: PausedState, state: Snapshot) {
  const stopped = `Clock stopped at ${fmtTicks(state.baseTick)}`;
  const meta = p.phone ? stopped : `${stopped} · resumes at ${lastRunSpeed.value / 4}x`;
  const title = preact.h(DisplayTitle, { lines: ['Paused'], meta });
  const hints = !p.phone && preact.h('p', { class: 'pl-hints' }, '↑ ↓ move   Enter open   Esc resume');
  const trace = preact.h(TraceLayer, { root: p.root, at: p.view.at, tp: !p.phone });
  return preact.h('div', { class: 'pl-stack' }, title, spine(p.rows, p.view, p.phone), hints, trace);
}

/** The open screen: the hidden file input of Import game, the "saved" toast and the stack. */
function layer(p: PausedState, state: Snapshot) {
  const onFile = (e: preact.TargetedEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const f = input.files?.[0];
    if (f) {
      void loadFromFile(f);
    }
    input.value = '';
    p.close();
  };
  const input = preact.h('input', {
    ref: p.fileInput,
    type: 'file',
    accept: 'application/json,.json',
    hidden: true,
    'data-cue': 'silent',
    onChange: onFile,
  });
  const toast = p.saved && savedToast();
  const props = { class: 'pl-menu paused', 'data-cue': 'ui_panel_open', ref: p.root, onKeyDown: p.onKey };
  return preact.h('div', props, input, toast, stack(p, state));
}

/** The Paused screen. Shows only while the menu is open (`gameMenuOpen`); its live region is always mounted, so the status is announced. */
export function Paused({ features = NO_FEATURES }: { features?: PausedFeatures } = {}): preact.VNode {
  const s = snapshot.value;
  const open = gameMenuOpen.value;
  const p = usePaused(s, open, features);
  return preact.h(
    preact.Fragment,
    null,
    // the live region is always mounted, so the status is announced when the screen opens
    preact.h('div', { class: 'sr-only', role: 'status', 'aria-live': 'polite' }, open ? PAUSED_ANNOUNCE : ''),
    open && s ? layer(p, s) : null,
  );
}
