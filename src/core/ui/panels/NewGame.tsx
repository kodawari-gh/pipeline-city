/* oxlint-disable import/max-dependencies -- the screen uses the kit, the menu keys and the save facts, each in its own module */
import type { VNode } from 'preact';
import { useRef, useState, useEffect } from 'preact/hooks';
import { autosaveOffer, snapshot, startNewGame } from '@/app/store';
import { gameMenuOpen, resetTutorial } from '../state';
import { cycleValue, moveFocus, mouseMayMoveFocus } from '../menuNav';
import { DisplayTitle, TestPoint, TraceLayer } from '../kit/Pipeline';
import { PHONE_QUERY } from '../kit/pipelineMarks';
import { focusedElement } from '../focused';
import { newGameMode, newGameOpen } from './newGameState';
import { must } from '@/core/sim/must';
import { saveFacts } from './loadgame';

// The NEW GAME screen (SPEC §5.4, screen 04): a page of the Pipeline spine over the live room, not a dialog. Rows: IF (game type), ID (tutorial or
// start with) and WB (start). Two clicks reach a game: New game on the menu, then Start. Start asks nothing; the warn line says what it replaces.
// Keys: ↑ ↓ move between rows, ← → change the value of the focused row, Enter starts on WB, Esc goes back. Styles: ui.css (the Pipeline section).

type Mode = 'campaign' | 'sandbox';
const MODES: Mode[] = ['campaign', 'sandbox'];
const WB = 2;

interface Choices {
  mode: Mode;
  tutorialOn: boolean;
  assembled: boolean;
}

/** One branch row of the spine. */
interface Row {
  tag: string;
  label: string | null;
  rowMeta: string | null;
}

/** The choices of a row: the game type (0), the tutorial or the sandbox start (1). */
function optionsFor(g: number, mode: Mode): string[] {
  if (g === 0) {
    return ['Campaign', 'Sandbox'];
  }
  return mode === 'campaign' ? ['On', 'Off'] : ['Assembled', 'Bare board'];
}

function selectedFor(g: number, { mode, tutorialOn, assembled }: Choices): number {
  if (g === 0) {
    return MODES.indexOf(mode);
  }
  const first = mode === 'campaign' ? tutorialOn : assembled;
  return first ? 0 : 1;
}

function modeName(game: { sandbox?: boolean } | null): string {
  if (!game) {
    return 'none';
  }
  return game.sandbox === true ? 'sandbox' : 'campaign';
}

/** The label of the start row, and what the start replaces. */
function startText(running: boolean, save: typeof autosaveOffer.value): { label: string; warn: string | null } {
  if (running) {
    return { label: 'Discard game and start', warn: 'Discards the game you are playing.' };
  }
  if (save) {
    return { label: 'Replace save and start', warn: `Overwrites your autosave: ${saveFacts(save)}` };
  }
  return { label: 'Start', warn: null };
}

interface Root {
  current: HTMLDivElement | null;
}
const focusValue = (root: Root, g: number, i: number) =>
  root.current?.querySelector<HTMLElement>(`[data-group="${g}"][data-i="${i}"]`)?.focus();

// Back and Esc return to the opener: in game, that is the Game menu (Hud.tsx), which shows again.
function close() {
  newGameOpen.value = false;
  if (snapshot.value !== null) {
    gameMenuOpen.value = true;
  }
}

function start({ mode, tutorialOn, assembled }: Choices) {
  newGameOpen.value = false;
  if (mode === 'campaign') {
    resetTutorial(tutorialOn); // every new campaign asks, so a replayed or declined tutorial never carries over
  }
  startNewGame(mode === 'sandbox' ? { sandbox: true, preassembled: assembled, maxed: assembled } : {});
}

/** The choices and the chosen row. Each opening starts on the asked mode, with the game type focused. */
function useChoices(open: boolean) {
  const root = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<Mode>(newGameMode.value);
  const [assembled, setAssembled] = useState(true);
  const [tutorialOn, setTutorialOn] = useState(true);
  const [at, setAt] = useState(0);
  const lastKey = useRef<number | null>(null);

  const selected = (g: number): number => selectedFor(g, { mode, tutorialOn, assembled });
  const pick = (g: number, i: number) => {
    if (g === 0) {
      setMode(must(MODES[i], `game mode ${i}`));
    } else if (mode === 'campaign') {
      setTutorialOn(i === 0);
    } else {
      setAssembled(i === 0);
    }
  };

  // Opens on the chosen mode, with the game type focused.
  useEffect(() => {
    if (!open) {
      return;
    }
    const m = newGameMode.value;
    setMode(m);
    setAt(0);
    root.current?.querySelector<HTMLElement>(`[data-group="0"][data-i="${MODES.indexOf(m)}"]`)?.focus();
    // (runs once per opening)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // A resting mouse does not steal focus after a key press.
  const hover = (g: number) => {
    if (mouseMayMoveFocus(lastKey.current, Date.now())) {
      setAt(g);
    }
  };
  const keyed = () => {
    // oxlint-disable-next-line react/immutability -- a ref: its write draws nothing
    lastKey.current = Date.now();
  };
  return { root, mode, assembled, tutorialOn, at, setAt, selected, pick, hover, keyed };
}

type Screen = ReturnType<typeof useChoices>;

/** ↑ ↓ to a row: WB itself, or the chosen value of a branch row. */
function focusGroup({ root, selected }: Screen, g: number) {
  if (g === WB) {
    root.current?.querySelector<HTMLElement>(`[data-group="${WB}"]`)?.focus();
  } else {
    focusValue(root, g, selected(g));
  }
}

/** ← → change the value of a branch row. */
function valueKey({ root, mode, selected, pick, setAt }: Screen, g: number, key: string) {
  const i = cycleValue(optionsFor(g, mode).length, selected(g), key);
  pick(g, i);
  setAt(g);
  focusValue(root, g, i);
}

function screenKey(screen: Screen, e: KeyboardEvent) {
  if (e.key === 'Escape') {
    e.preventDefault();
    close();
    return;
  }
  if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
    return;
  }
  e.preventDefault();
  screen.keyed();
  const g = Number(focusedElement()?.dataset['group']);
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    if (g === 0 || g === 1) {
      valueKey(screen, g, e.key);
    }
    return;
  }
  const next = moveFocus(3, g, e.key);
  screen.setAt(next);
  focusGroup(screen, next);
}

// The rows are render functions, not components: the tests call `NewGameScreen` and read the buttons from the tree it returns.
function branch({ screen, g, tag, label, rowMeta }: Row & { screen: Screen; g: number }) {
  const { mode, at, setAt, selected, pick, hover } = screen;
  return (
    <div
      class={`pl-row branch ${at === g ? 'pl-chip' : ''}`}
      onPointerEnter={() => {
        hover(g);
      }}
    >
      <span class="pl-tag" data-tag={tag} aria-hidden="true" />
      <span class="pl-text">
        <span class="pl-vals" role="radiogroup" aria-label={label ?? (g === 0 ? 'Game type' : 'Options')}>
          {label !== null && label !== '' && <span class="pl-label">{label}</span>}
          {optionsFor(g, mode).map((o, i) => (
            <button
              type="button"
              key={o}
              // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a styled button in a radio group: an input has no text content
              role="radio"
              aria-checked={selected(g) === i}
              data-group={g}
              data-i={i}
              class="pl-val"
              data-cue="ui_value_change"
              onClick={() => {
                pick(g, i);
                setAt(g);
              }}
              onFocus={() => {
                setAt(g);
              }}
            >
              {o}
            </button>
          ))}
        </span>
        {rowMeta !== null && rowMeta !== '' && <span class="pl-meta-row">{rowMeta}</span>}
      </span>
    </div>
  );
}

/** The WB row: start, and the warn line that says what it replaces. */
function startRow({ screen, running, save }: { screen: Screen; running: boolean; save: typeof autosaveOffer.value }) {
  const { at, setAt, hover } = screen;
  const { label, warn } = startText(running, save);
  // Destructive start (it replaces a save or discards a game): the label is --c-bad. Any other start keeps the label ink (SPEC §4.4, §5.5).
  const destructive = running || save !== null;
  return (
    <div class="pl-wb">
      {/* oxlint-disable-next-line jsx-a11y/control-has-associated-label -- the label is the text of the spans inside */}
      <button
        type="button"
        class={`pl-row hero ${destructive ? 'bad' : ''} ${at === WB ? 'pl-chip' : ''}`}
        data-group={WB}
        data-tag="WB"
        data-cue="ui_confirm"
        onClick={() => {
          start(screen);
        }}
        onFocus={() => {
          setAt(WB);
        }}
        onPointerEnter={() => {
          hover(WB);
        }}
      >
        <span class="pl-tag" data-tag="WB" aria-hidden="true" />
        <span class="pl-text">
          <span class="pl-label">{label}</span>
        </span>
      </button>
      {warn !== null && warn !== '' && <p class="pl-wb-warn">{warn}</p>}
    </div>
  );
}

export function NewGameScreen(): VNode | null {
  const open = newGameOpen.value;
  const screen = useChoices(open);
  const save = autosaveOffer.value;
  const running = snapshot.value !== null;
  const tp = !globalThis.window.matchMedia(PHONE_QUERY).matches;

  if (!open) {
    return null;
  }

  const { root, mode, at } = screen;
  const meta = `ID · new game · last played: ${modeName(snapshot.value ?? save)}`;
  const ifMeta =
    mode === 'campaign'
      ? 'Bare board · starter crate · $600 · earn every part'
      : 'Unlimited money · every part unlocked · slots, watts and heat still count';

  return (
    // oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- the screen takes the keys of the focused rows inside it
    <div
      class={`pl-menu newgame ${running ? 'ingame' : ''}`}
      ref={root}
      onKeyDown={(e) => {
        screenKey(screen, e);
      }}
    >
      <button type="button" class="pl-back" data-cue="ui_back" onClick={close}>
        ← Back<span class="pl-esc">Esc</span>
      </button>
      <div class="pl-stack">
        <DisplayTitle lines={['New game']} lit={1} meta={meta} />
        <nav class="pl-spine" aria-label="New game">
          {branch({ screen, g: 0, tag: 'IF', label: null, rowMeta: ifMeta })}
          {branch({ screen, g: 1, tag: 'ID', label: mode === 'campaign' ? 'Tutorial' : 'Start with', rowMeta: null })}
          {startRow({ screen, running, save })}
          {tp && <TestPoint />}
        </nav>
        <p class="pl-hints">↑ ↓ stage ← → value Enter start Esc back</p>
        <TraceLayer root={root} at={at} source={1} tp={tp} />
      </div>
    </div>
  );
}
