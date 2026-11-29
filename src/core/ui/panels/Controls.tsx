import type { VNode } from 'preact';
import { useEffect } from 'preact/hooks';
import { focusedElement } from '../focused';
import { closeControls, controlsOpen } from '../state';

// The controls reference: the game's mouse moves, finger moves and keys in one place (the menu's Help, and the ? key). The studio screens print a key bar under their
// stage; the game view has none, so a player finds the keys here. Keep it in step with `core/render/three/pad.ts` (the pointers of every stage), `board3d.ts` (`onKey`) and
// `Hud.tsx` (Space, Esc, ?). Styles: ui.css (`.ctl`).

type Row = readonly [keys: readonly string[], does: string];

// oxlint-disable-next-line react/only-export-components -- the screen's test reads the lists from this module
export const MOUSE: readonly Row[] = [
  [['Drag'], 'Pan the view'],
  [['Right-drag'], 'Turn the view'],
  [['Scroll'], 'Zoom in or out at the pointer'],
  [['Double-click'], 'Fly to a part, or back to the room'],
  [['Click'], 'Pick a part and open its card'],
  [['Drag a part'], 'From the shelf onto the board to fit it'],
];

// The fingers do the same on every stage (the game, Build my PC, the Gallery): the page itself never zooms or scrolls.
// oxlint-disable-next-line react/only-export-components -- the screen's test reads the lists from this module
export const TOUCH: readonly Row[] = [
  [['1 finger'], 'Pan the view'],
  [['Pinch'], 'Zoom in or out between the fingers'],
  [['2 fingers'], 'Swipe together or twist to turn the view'],
  [['Double-tap'], 'Fly to a part, or back to the room'],
  [['Tap'], 'Pick a part and open its card'],
  [['Hold, drag'], 'Lift a part, from the shelf or the board'],
];

// oxlint-disable-next-line react/only-export-components -- the screen's test reads the lists from this module
export const KEYS: readonly Row[] = [
  [['Space'], 'Pause or resume'],
  [['F'], 'Zoom to the processor'],
  [['G'], 'Zoom to the graphics card'],
  [['B'], 'Zoom to the board'],
  [['R', 'Home'], 'Back to the whole room'],
  [['O'], 'Open or close the side panel'],
  [['P'], 'Power lens'],
  [['A'], 'Airflow lens'],
  [['N'], 'Network lens'],
  [['Esc'], 'Close what is open, or open the menu'],
  [['?'], 'This list'],
];

function Rows({ rows }: { rows: readonly Row[] }) {
  return (
    <>
      {rows.map(([keys, does]) => (
        <div class="ctl-row" key={does}>
          <span class="ctl-k">
            {keys.map((k, i) => (
              <span key={k}>
                {i > 0 && <i>or</i>}
                <kbd>{k}</kbd>
              </span>
            ))}
          </span>
          <span>{does}</span>
        </div>
      ))}
    </>
  );
}

/** While open: Esc closes the list, and closing it gives the focus back. */
function useEscClose(open: boolean) {
  useEffect(() => (open ? listenEscape() : undefined), [open]);
}

const onEscape = (e: KeyboardEvent) => {
  if (e.key === 'Escape') {
    e.preventDefault();
    e.stopPropagation();
    closeControls();
  }
};

/** Returns the clean-up: it stops listening and gives the focus back. */
function listenEscape(): () => void {
  const before = focusedElement();
  globalThis.window.addEventListener('keydown', onEscape);
  return () => {
    globalThis.window.removeEventListener('keydown', onEscape);
    if (before && document.contains(before)) {
      before.focus();
    }
  };
}

export function Controls(): VNode | null {
  const open = controlsOpen.value;
  useEscClose(open);
  if (!open) {
    return null;
  }
  return (
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- a click on the backdrop closes; Esc is the keyboard way
    <div
      class="modal-back ctl-back"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          closeControls();
        }
      }}
    >
      {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a dialog element brings its own box and open state */}
      <div class="card modal mm-card ctl" role="dialog" aria-modal="true" aria-label="Controls">
        <div class="big">Controls</div>
        <div class="ctl-cols">
          <section aria-label="Mouse">
            <h3>Mouse</h3>
            <Rows rows={MOUSE} />
          </section>
          <section aria-label="Touch">
            <h3>Touch</h3>
            <Rows rows={TOUCH} />
          </section>
          <section aria-label="Keys">
            <h3>Keys</h3>
            <Rows rows={KEYS} />
          </section>
        </div>
        <div class="pactions">
          <button
            type="button"
            class="primary"
            data-cue="ui_back"
            autofocus
            // oxlint-disable-next-line typescript/no-confusing-void-expression -- a source test reads this handler text
            onClick={() => closeControls()}
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
