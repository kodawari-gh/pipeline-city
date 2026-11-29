import type { VNode } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { ackStep, declineOsLesson, takeOsLesson } from '@/core/ui/state';
import { CardActions, CardHead, Meter } from './cardParts';
import { CHAR_MS, pagesOf } from './dialogue';
import { Pointer } from './Pointer';
import { useTutorialCard } from './useTutorialCard';
import { reducedMotion } from './motion';
import { playCue } from '@/app/audio/engine';
import { typeTickDue } from '@/app/audio/uiCues';

type StepView = Extract<ReturnType<typeof useTutorialCard>, { kind: 'step' }>;

/** The page being read and how many of its characters are written. A new text starts at its first page. */
function useTypedPages(text: string) {
  const pages = pagesOf(text);
  const [page, setPage] = useState(0);
  const [n, setN] = useState(0);
  const cur = pages[Math.min(page, pages.length - 1)] ?? '';
  useEffect(() => {
    setPage(0);
    setN(0);
  }, [text]);
  useEffect(() => {
    let id: ReturnType<typeof setInterval> | undefined;
    if (reducedMotion()) {
      setN(cur.length);
    } else {
      setN(0);
      id = setInterval(() => {
        setN((k) => {
          if (k >= cur.length) {
            clearInterval(id);
            return k;
          }
          return k + 1;
        });
      }, CHAR_MS);
    }
    return () => {
      clearInterval(id);
    };
  }, [cur]);
  return {
    cur,
    n,
    more: page < pages.length - 1,
    showAll: () => {
      setN(cur.length);
    },
    turn: () => {
      setPage(page + 1);
    },
  };
}

/** One tick per third character as the text types (a skip to the end plays none: only single steps count). */
function useTypeTick(n: number): void {
  const typedRef = useRef(0);
  useEffect(() => {
    const prev = typedRef.current;
    typedRef.current = n;
    if (n === prev + 1 && typeTickDue(n) && !reducedMotion()) {
      playCue('ui_type_tick');
    }
  }, [n]);
}

/**
 * JRPG-style dialogue: the text types out, a click (or Enter) completes the page, and the bobbing triangle shows a
 * finished page; on a page with more after it, the click turns the page. The unwritten rest stays in the layout, invisible,
 * so the box never jumps while it types. Reduced motion shows the whole page at once.
 */
function Dialogue({ text, onEnd }: { text: string; onEnd?: (atEnd: boolean) => void }) {
  const { cur, n, more, showAll, turn } = useTypedPages(text);
  useTypeTick(n);
  const done = n >= cur.length;
  useEffect(() => {
    onEnd?.(done && !more);
  }, [done, more, text, onEnd]);
  const advance = () => {
    if (!done) {
      showAll();
    } else if (more) {
      turn();
    }
  };
  const finished = more ? 'more' : 'end';
  return (
    <button
      type="button"
      class="dlg"
      data-cue="ui_click"
      onClick={advance}
      aria-label={more || !done ? 'Next' : 'Dialogue'}
    >
      <span class="dlg-text" aria-live="polite">
        <span>{cur.slice(0, n)}</span>
        <span class="dlg-rest">{cur.slice(n)}</span>
      </span>
      <span class={`dlg-next ${done && more ? 'on' : ''}`} aria-hidden="true">
        Click to continue
      </span>
      <span class={`dlg-arrow ${done ? finished : ''}`} aria-hidden="true" />
    </button>
  );
}

/** An explain-only step: the dialogue, then a Got it that appears once the last page is written. */
function AckDialogue({ id, text }: { id: string; text: string }) {
  const [atEnd, setAtEnd] = useState(false);
  return (
    <>
      <Dialogue text={text} onEnd={setAtEnd} />
      <div class={`pactions dlg-actions ${atEnd ? 'on' : ''}`}>
        <button
          type="button"
          class="primary"
          data-cue="ui_confirm"
          onClick={() => {
            ackStep(id);
          }}
        >
          Got it
        </button>
      </div>
    </>
  );
}

/**
 * The next-lesson offer: the instruction tab (desktop, bottom left) or the ramp block (phone), over a dimmed
 * board; the buttons appear when the last page is written. `pointer` draws the lead line inside the dim layer.
 */
function OfferPopup({ pointer }: { pointer: VNode }) {
  const [atEnd, setAtEnd] = useState(false);
  return (
    <div class="modal-back dlg-back">
      {pointer}
      {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a dialog element brings its own box styles and stays shut without showModal */}
      <div class="tut dlg-popup" role="dialog" aria-modal="true" aria-label="offer" data-step="offer">
        <div class="tut-in">
          <div class="thead">
            <span class="mute">Next lesson</span>
          </div>
          <div class="ptitle">The operating system</div>
          <Dialogue
            text="With an operating system the machine stays on and runs jobs from the drive, instead of rebooting for every job. Drives, an OS and the new steps are in the shop."
            onEnd={setAtEnd}
          />
          <div class={`pactions dlg-actions ${atEnd ? 'on' : ''}`}>
            <button
              type="button"
              data-cue="ui_back"
              onClick={declineOsLesson}
              title="Not now. This card will not come back."
            >
              Not now
            </button>
            <button type="button" class="primary" data-cue="ui_confirm" onClick={takeOsLesson}>
              Start the lesson
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** A line that is only "nothing yet, hold on" and not a mistake: shown calmly, without the warning colour. */
const isWaiting = (t: string) => /^(?:No key yet|Waiting for|Need \S+ more)|still starting/iu.test(t);

/** What the card says about its step: the text, the meter, the notes and the buttons. */
function StepText({ view }: { view: StepView }) {
  const { step, problem } = view;
  const meter = step.meter?.(view.snapshot);
  return (
    <>
      <div class="ptitle">{step.title}</div>
      {step.ack === true ? <AckDialogue id={step.id} text={step.text} /> : <Dialogue text={step.text} />}
      {meter && <Meter pct={meter.pct} label={meter.label} />}
      {step.id === 'welcome' && (
        // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- the div and its styles stay
        <div class="tut-stage" role="note">
          Only the money, the menu and the dock are on for now. The other controls come in after this step.
        </div>
      )}
      {problem !== '' && (
        // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- an output element is inline: the note keeps its box
        <div class={`pline ${isWaiting(problem) ? 'wait' : 'warn'}`} role="status">
          {problem}
        </div>
      )}
      <CardActions id={step.id} />
    </>
  );
}

function StepCard({ view }: { view: StepView }) {
  const { step, label, problem, praise, offscreen, showMe } = view;
  return (
    <aside class="card tut" ref={view.cardRef} aria-label="Tutorial" data-step={step.id}>
      {view.tip && problem === '' && (
        // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- the div and its styles stay
        <div class="tut-tip" role="note">
          Tip: press and hold the glowing part, move it to the glowing spot, then let go. On a touch screen, drag with
          your finger.
        </div>
      )}
      {praise !== null && (
        // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- an output element is inline: the note keeps its box
        <div class="tut-praise" role="status" key={praise}>
          ✓ {praise}: done
        </div>
      )}
      <div class="tut-in">
        <CardHead label={label} offscreen={offscreen} showMe={showMe} />
        <div class="tut-text" key={step.id}>
          <StepText view={view} />
        </div>
      </div>
    </aside>
  );
}

/**
 * The guided tutorial. The step comes from the snapshot's progress flags (see tutorial.ts), never from a button:
 * the welcome (Next) and the last card (Got it) have a button; the other steps wait for the player's actions. The
 * next-lesson offer is a centred modal; every step, the welcome included, is a card (desktop: bottom centre; phone:
 * the ramp block) with text that cross-fades between steps, a pointer to the target, and the camera gliding there.
 * While a step is active its target ids are written to `highlight`, which the renderer rings (and the HUD pulses the
 * inventory button). Install steps open the inventory.
 */
export function TutorialCard(): VNode | null {
  const view = useTutorialCard();
  if (view.kind === 'none') {
    return null;
  }
  const pointer = <Pointer svgRef={view.svgRef} />;
  if (view.kind === 'offer') {
    return <OfferPopup pointer={pointer} />;
  }
  return (
    <>
      {pointer}
      <StepCard view={view} />
    </>
  );
}
