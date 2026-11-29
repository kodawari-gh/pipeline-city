import type { JSX, RefObject } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { signal } from '@preact/signals';
import type { Snapshot } from '@/worker/game/game';
import { airflowLens, networkLens, powerLens } from '@/app/hover';
import { highlight } from '@/app/interaction';
import { Icon } from '@/core/ui/kit/Icons';
import { AirflowButton, LensButton, NetLensButton } from './DockButtons';

/** Whether the phone's lens branch is open (its "Lens" button on the dock). */
const lensBranchOpen = signal(false);

/** The name of the lens that is on; null when none is. */
function lensName(): string | null {
  if (powerLens.value) {
    return 'Power';
  }
  if (airflowLens.value) {
    return 'Airflow';
  }
  return networkLens.value ? 'Network' : null;
}

/** While the branch is open, a click outside it or Escape closes it. */
function useDismiss(
  open: boolean,
  rootRef: RefObject<HTMLElement | null>,
  toggleRef: RefObject<HTMLElement | null>,
): void {
  useEffect(() => {
    const outside = (e: PointerEvent): void => {
      const root = rootRef.current;
      if (root !== null && e.target instanceof Node && !root.contains(e.target)) {
        lensBranchOpen.value = false;
      }
    };
    // (capture on the document: the menu's Escape handler reads defaultPrevented and leaves the key to this branch)
    const key = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') {
        return;
      }
      e.preventDefault();
      lensBranchOpen.value = false;
      toggleRef.current?.focus();
    };
    if (open) {
      document.addEventListener('pointerdown', outside, true);
      document.addEventListener('keydown', key, true);
    }
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', key, true);
    };
  }, [open, rootRef, toggleRef]);
}

function LensToggle({
  open,
  toggleRef,
}: {
  open: boolean;
  toggleRef: RefObject<HTMLButtonElement | null>;
}): JSX.Element {
  const lens = lensName();
  const lit = lens !== null || open;
  return (
    <button
      type="button"
      ref={toggleRef}
      class={`invbtn lens-toggle ${lit ? 'on' : ''} ${!open && highlight.value.includes('hud:lens') ? 'pulse' : ''}`}
      data-cue="ui_click"
      aria-expanded={open}
      aria-haspopup="true"
      aria-label="Lenses"
      title="Lenses: power, airflow and network views of the machine"
      onClick={() => {
        lensBranchOpen.value = !open;
      }}
    >
      <Icon name="eye" size={14} /> {lens ?? 'Lens'}
    </button>
  );
}

/**
 * The three lens switches. On a wider screen they sit in the dock; on a phone they fold into one "Lens" button that opens them as an upward
 * branch, and the button reads the name of the lens that is on. A click outside, a pick of a lens or Escape closes the branch.
 */
export function LensBranch({ s }: { s: Snapshot }): JSX.Element {
  const open = lensBranchOpen.value;
  const rootRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  useDismiss(open, rootRef, toggleRef);
  return (
    <div class={`lens-branch ${open ? 'open' : ''}`} ref={rootRef}>
      <LensToggle open={open} toggleRef={toggleRef} />
      {/* oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- only closes the branch after a button inside it is clicked; a key press on that button clicks it */}
      <div
        class="lens-pop"
        onClick={(e) => {
          if (e.target instanceof Element && e.target.closest('button') !== null) {
            lensBranchOpen.value = false;
          }
        }}
      >
        <LensButton />
        <AirflowButton />
        <NetLensButton s={s} />
      </div>
    </div>
  );
}
