import { useEffect, useRef, useState } from 'preact/hooks';
import { autosaveAt, autosaveOffer, startSim } from '@/app/store';
import { fmtAgo } from '../logic';
import { moveFocus, mouseMayMoveFocus } from '../menuNav';
import { DisplayTitle, TestPoint, TraceLayer } from '../kit/Pipeline';
import { PHONE_QUERY } from '../kit/pipelineMarks';
import { focusedElement } from '../focused';
import type { VNode } from 'preact';
import { loadOffer, saveFacts } from './loadgame';

// The LOAD CONFIRM screen (SPEC §5.5, screen 05): opened when a readable save file is picked. Two rows: NOP Cancel (focused first, the safe
// answer) and WB "Replace save and load". Esc cancels. Styles: ui.css (the Pipeline section).

const CANCEL = 0;
const REPLACE = 1;

/** The autosave facts, with the age of the save when it is known. */
function autosaveLine(offer: typeof autosaveOffer.value, savedAt: number | null): string {
  if (!offer) {
    return 'none';
  }
  const facts = saveFacts(offer);
  return savedAt === null ? facts : `${facts} · saved ${fmtAgo(Date.now() - savedAt)}`;
}

type Offer = NonNullable<typeof loadOffer.value>;

const cancel = () => {
  loadOffer.value = null;
};

/** Which row is chosen: it follows the focus, the pointer and ↑ ↓, and opens on Cancel for each file. */
function useRows(save: typeof loadOffer.value) {
  const root = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(CANCEL);
  const lastKey = useRef<number | null>(null);
  const focusRow = (g: number) => root.current?.querySelector<HTMLElement>(`[data-group="${g}"]`)?.focus();

  // Each time a file is read, the screen opens on Cancel.
  useEffect(() => {
    if (!save) {
      return;
    }
    setAt(CANCEL);
    focusRow(CANCEL);
    // (runs once per file)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [save]);

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      cancel();
      return;
    }
    if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) {
      return;
    }
    e.preventDefault();
    // oxlint-disable-next-line react/immutability -- a ref: its write draws nothing
    lastKey.current = Date.now();
    const g = Number(focusedElement()?.dataset['group']);
    const next = moveFocus(2, g, e.key);
    setAt(next);
    focusRow(next);
  };
  const hover = (g: number) => {
    if (mouseMayMoveFocus(lastKey.current, Date.now())) {
      setAt(g);
    }
  };
  return { root, at, setAt, onKey, hover };
}

/** The two rows: Cancel and Replace. */
// oxlint-disable-next-line eslint/max-lines-per-function -- two rows of markup with their lint reasons
function ConfirmRows({ rows, save, tp }: { rows: ReturnType<typeof useRows>; save: Offer; tp: boolean }) {
  const { at, setAt, hover } = rows;
  const replace = () => {
    loadOffer.value = null;
    startSim(save);
  };
  return (
    <nav class="pl-spine" aria-label="Load this game">
      {/* oxlint-disable-next-line jsx-a11y/control-has-associated-label -- the label is the text of the spans inside */}
      <button
        type="button"
        class={`pl-row ${at === CANCEL ? 'pl-chip' : ''}`}
        data-group={CANCEL}
        data-tag="NOP"
        data-cue="ui_back"
        onClick={cancel}
        onFocus={() => {
          setAt(CANCEL);
        }}
        onPointerEnter={() => {
          hover(CANCEL);
        }}
      >
        <span class="pl-tag" data-tag="NOP" aria-hidden="true" />
        <span class="pl-text">
          <span class="pl-label">Cancel</span>
          <span class="pl-meta-row">keep your save</span>
        </span>
      </button>
      {/* oxlint-disable-next-line jsx-a11y/control-has-associated-label -- the label is the text of the spans inside */}
      <button
        type="button"
        class={`pl-row hero bad ${at === REPLACE ? 'pl-chip' : ''}`}
        data-group={REPLACE}
        data-tag="WB"
        data-cue="ui_confirm"
        onClick={replace}
        onFocus={() => {
          setAt(REPLACE);
        }}
        onPointerEnter={() => {
          hover(REPLACE);
        }}
      >
        <span class="pl-tag" data-tag="WB" aria-hidden="true" />
        <span class="pl-text">
          <span class="pl-label">Replace save and load</span>
        </span>
      </button>
      {tp && <TestPoint />}
    </nav>
  );
}

export function LoadConfirm(): VNode | null {
  const save = loadOffer.value;
  const offer = autosaveOffer.value;
  const tp = !matchMedia(PHONE_QUERY).matches;
  const rows = useRows(save);
  const { root, at, onKey } = rows;

  if (!save) {
    return null;
  }

  // SAVE is the autosave the replacement takes the place of; FILE is the picked file.
  const saveLine = autosaveLine(offer, autosaveAt.value);

  return (
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- the screen takes the keys of the focused rows inside it
    <div class="pl-menu loadconfirm" ref={root} onKeyDown={onKey} role="alertdialog" aria-label="Load this game?">
      <div class="pl-stack">
        <DisplayTitle lines={['Load this', 'game?']} lit={4} meta="WB · load file · replaces your autosave" />
        <div class="pl-facts">
          <p>
            <b>SAVE</b>
            {saveLine}
          </p>
          <p>
            <b>FILE</b>
            {saveFacts(save)}
          </p>
        </div>
        <ConfirmRows rows={rows} save={save} tp={tp} />
        <p class="pl-hints">↑ ↓ choose Enter confirm Esc cancel</p>
        <TraceLayer root={root} at={at} source={4} tp={tp} />
      </div>
    </div>
  );
}
