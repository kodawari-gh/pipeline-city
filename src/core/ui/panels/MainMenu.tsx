/* oxlint-disable import/max-dependencies -- the main menu puts its rows, its screens and the save loading together, each in its own module */
import type { VNode } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { bootProgress } from '@/app/boot';
import { autosaveOffer, previousAt, previousOffer, startSim } from '@/app/store';
import { saveSummary } from '../logic';
import { BUILD_HASH } from '../build';
import { bootLine } from '../bootLine';
import { DisplayTitle, TestPoint, TraceLayer } from '../kit/Pipeline';
import { PHONE_QUERY, STAGES } from '../kit/pipelineMarks';
import { buildOpen, galleryOpen, openSettings, settingsOpen } from '../state';
import { loadFromFile, loadOffer } from './loadgame';
import { menuRows } from './menuRows';
import { focusGroup, groupsIn, menuKey } from './menuSpine';
import { newGameOpen } from './newGameState';
import { mouseMayMoveFocus } from '../menuNav';
import { SettingsScreen } from './Settings';

// The MAIN MENU (screens 01 to 03 of docs/pipeline-city-menu-ui): a spine of tagged rows over the live room, with the display title and its
// strip. 01 has a save (Continue is the hero row), 02 has none, 03 is the loading screen while the 3D world boots (Build my PC and Gallery wait).
// The spine is a nav of plain buttons: rows, then the utility line (Previous save, Load file, Settings). A stage tag is an empty span whose
// letters come from its data-tag, so a button's text is its label alone.
// Keys: ↑ ↓ move between rows, ← → move between the utility buttons, Enter opens. The mouse does not move focus for one second
// after a key press. Styles: ui.css (the Pipeline section).

const desktopOnly = () => !matchMedia(PHONE_QUERY).matches;

const stage = (i: number) => STAGES[Math.min(i, STAGES.length - 1)] ?? 'WB';

function useDesktop(): boolean {
  const [desktop, setDesktop] = useState(desktopOnly);
  useEffect(() => {
    const mq = matchMedia(PHONE_QUERY);
    const on = () => {
      setDesktop(desktopOnly());
    };
    mq.addEventListener('change', on);
    return () => {
      mq.removeEventListener('change', on);
    };
  }, []);
  return desktop;
}

/** The chosen group: it follows the focus, the pointer and the arrows. `shape` is what changes the menu's rows. */
function useSpine(utilGroup: number, shape: { modal: boolean; saved: boolean; ready: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  const lastKey = useRef<number | null>(null);

  // The first enabled group takes focus when the menu shows.
  useEffect(() => {
    if (shape.modal) {
      return;
    }
    const [first] = groupsIn(root);
    if (first !== undefined) {
      setAt(first);
      focusGroup(root, first);
    }
    // (re-run only when the menu's shape changes)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shape.modal, shape.saved, shape.ready]);

  // A resting mouse does not steal focus after a key press.
  const onEnter = (g: number) => {
    if (mouseMayMoveFocus(lastKey.current, Date.now())) {
      setAt(g);
    }
  };

  const onKey = (e: KeyboardEvent) => {
    if (!['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
      return;
    }
    // oxlint-disable-next-line react/immutability -- a ref: its write draws nothing
    lastKey.current = Date.now();
    menuKey({ root, utilGroup, setAt }, e);
  };
  return { root, at, onEnter, onKey };
}

// The spine's parts are render functions, not components: the tests call `MainMenu` and read the buttons from the tree it returns.

/** A row: a plain button. Its stage tag is an empty span (the letters come from CSS), so the button's text is its label and meta. */
type SpineRow = ReturnType<typeof menuRows>[number];

function menuRow({ r, g, at, onEnter }: { r: SpineRow; g: number; at: number; onEnter: (g: number) => void }) {
  return (
    <button
      type="button"
      key={r.key}
      class={`mm-btn pl-row ${r.hero === true ? 'hero' : ''} ${at === g ? 'pl-chip' : ''}`}
      disabled={r.disabled}
      data-group={g}
      data-cue={r.key === 'continue' ? 'ui_confirm' : 'ui_click'}
      data-cue-next={r.key === 'new' || r.key === 'gallery' ? 'ui_transition_in' : undefined}
      onPointerEnter={() => {
        onEnter(g);
      }}
      onFocus={() => {
        onEnter(g);
      }}
      onClick={r.run}
    >
      <span class="pl-tag" data-tag={stage(g)} aria-hidden="true" />
      <span class="pl-text">
        <span class="pl-label">{r.label}</span>
        {r.meta !== undefined && r.meta !== '' && <span class="pl-meta-row">{r.meta}</span>}
      </span>
    </button>
  );
}

/** What a utility button takes: the utility line's group and what moves the chip to it. */
interface UtilityProps {
  group: number;
  onOn: () => void;
}

function previousSave({ group, onOn, save }: UtilityProps & { save: NonNullable<typeof previousOffer.value> }) {
  return (
    <button
      type="button"
      class="mm-btn pl-util"
      data-cue="ui_confirm"
      data-group={group}
      onClick={() => {
        startSim(save);
      }}
      onFocus={onOn}
      onPointerEnter={onOn}
    >
      Previous save<span class="pl-util-meta">{saveSummary(save, previousAt.value, Date.now())}</span>
    </button>
  );
}

function settingsButton({ group, onOn }: UtilityProps) {
  return (
    <button
      type="button"
      class="mm-btn pl-util"
      data-cue="ui_click"
      data-cue-next="ui_transition_in"
      data-group={group}
      onClick={() => {
        openSettings('menu');
      }}
      onFocus={onOn}
      onPointerEnter={onOn}
    >
      Settings
    </button>
  );
}

interface FileInput {
  current: HTMLInputElement | null;
}

function loadFileButton({ group, onOn, fileIn }: UtilityProps & { fileIn: FileInput }) {
  return (
    <button
      type="button"
      class="mm-btn pl-util"
      data-cue="ui_click"
      data-group={group}
      onClick={() => fileIn.current?.click()}
      onFocus={onOn}
      onPointerEnter={onOn}
    >
      Load file
    </button>
  );
}

/** The hidden input that Load file opens. */
function hiddenFileInput(fileIn: { current: HTMLInputElement | null }) {
  return (
    <input
      ref={fileIn}
      type="file"
      accept="application/json,.json"
      hidden
      data-cue="silent"
      onChange={(e) => {
        const f = e.currentTarget.files?.[0];
        if (f) {
          void loadFromFile(f);
        }
        e.currentTarget.value = '';
      }}
    />
  );
}

interface SpineView {
  rows: SpineRow[];
  at: number;
  onEnter: (g: number) => void;
  previous: typeof previousOffer.value;
  fileIn: FileInput;
  tp: boolean;
}

/** The nav: the rows, then the utility line (Previous save, Load file, Settings). */
function spineNav({ rows, at, onEnter, previous, fileIn, tp }: SpineView) {
  // The utility line takes the stage after the rows. Its buttons are one group; ← → move between them.
  const group = rows.length;
  // The utility buttons hold off the mouse like the rows do (`onEnter`), so a click within a second of a key does not move the chip.
  const onOn = () => {
    onEnter(group);
  };
  return (
    <nav class="pl-spine" aria-label="Main menu">
      {rows.map((r, g) => menuRow({ r, g, at, onEnter }))}
      <span class={`pl-tag pl-util-tag ${at === group ? 'pl-chip' : ''}`} data-tag={stage(group)} aria-hidden="true" />
      {previous && previousSave({ group, onOn, save: previous })}
      {loadFileButton({ group, onOn, fileIn })}
      {settingsButton({ group, onOn })}
      {hiddenFileInput(fileIn)}
      {tp && <TestPoint />}
    </nav>
  );
}

function MenuTitle({ loading, boot }: { loading: boolean; boot: typeof bootProgress.value }) {
  const { label, share } = boot;
  return loading ? (
    <DisplayTitle lines={['Pipeline', 'City']} share={share} meta={bootLine(label, share)} />
  ) : (
    <DisplayTitle lines={['Pipeline', 'City']} meta={`build ${BUILD_HASH}`} />
  );
}

/** `ready`: the 3D world is up. Build my PC and Gallery need it; the rest works while it loads (a game chosen starts after, `startSim`). */
export function MainMenu({ ready = true }: { ready?: boolean }): VNode {
  const offer = autosaveOffer.value;
  // Read here, so a change redraws the whole menu with its trace.
  const previous = previousOffer.value;
  const boot = bootProgress.value;
  const modal =
    newGameOpen.value || loadOffer.value !== null || settingsOpen.value || galleryOpen.value || buildOpen.value;
  const desktop = useDesktop();
  const rows = menuRows(offer, ready);
  const { root, at, onEnter, onKey } = useSpine(rows.length, { modal, saved: offer !== null, ready });
  const fileIn = useRef<HTMLInputElement>(null);
  const tp = desktop && !offer;

  return (
    <>
      {/* oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- the menu takes the keys of the focused rows inside it */}
      <div
        class={`pl-menu mainmenu ${ready ? '' : 'loading'} ${offer ? '' : 'nosave'}`}
        ref={root}
        onKeyDown={onKey}
        inert={modal}
      >
        <div class="pl-stack">
          <MenuTitle loading={!ready} boot={boot} />
          {spineNav({ rows, at, onEnter, previous, fileIn, tp })}
          {desktop && <p class="pl-hints">↑ ↓ move Enter open Esc back</p>}
          <TraceLayer root={root} at={at} tp={tp} />
        </div>
      </div>
      <SettingsScreen />
    </>
  );
}
