// The pad on an element: its DOM events feed a `PadCore` (pad.ts).
import { PadCore } from './pad';
import type { PadHost, Ptr } from './padhost';

const read = (e: PointerEvent): Ptr => ({
  id: e.pointerId,
  touch: e.pointerType !== 'mouse',
  x: e.clientX,
  y: e.clientY,
  button: e.button,
  shift: e.shiftKey,
  t: e.timeStamp,
  ev: e,
});

const menu = (e: Event): void => {
  e.preventDefault();
};

/** What the element's events do on `core`. */
function handlers(el: HTMLElement, core: PadCore) {
  return {
    down: (e: PointerEvent): void => {
      if (!core.down(read(e))) {
        return;
      }
      // (a pointer that is already gone, as a synthetic one in a test, cannot be captured)
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        /* not capturable */
      }
    },
    move: (e: PointerEvent): void => {
      core.move(read(e));
    },
    // (the up and the cancel come to the window: a pointer the host took over may be captured by another element, and its end must not be lost)
    up: (e: PointerEvent): void => {
      core.up(read(e));
      try {
        el.releasePointerCapture(e.pointerId);
      } catch {
        /* already released */
      }
    },
    cancel: (e: PointerEvent): void => {
      core.up(read(e), true);
    },
    wheel: (e: WheelEvent): void => {
      e.preventDefault();
      core.wheel(e);
    },
    blur: (): void => {
      core.cancel();
    },
  };
}

/** The browser leaves the element its fingers: no scroll, no page zoom, no text selection. */
function claimFingers(el: HTMLElement): void {
  const s = el.style as CSSStyleDeclaration | undefined;
  if (s) {
    s.touchAction = 'none';
    s.userSelect = 'none';
    s.setProperty('-webkit-user-select', 'none');
    s.setProperty('-webkit-touch-callout', 'none');
    s.setProperty('-webkit-tap-highlight-color', 'transparent');
  }
}

/** The pad on an element: its pointer events, wheel and context menu go to a `PadCore`; the browser leaves the element its fingers (`claimFingers`). */
export function attachPad(el: HTMLElement, host: PadHost): { core: PadCore; dispose: () => void } {
  const core = new PadCore(host);
  const on = handlers(el, core);
  // (the element's own window: a pop-out or a frame has its own. A test's stand-in element has no window and no style, and takes its own events alone)
  const win = el.ownerDocument?.defaultView ?? null;
  claimFingers(el);
  el.addEventListener('pointerdown', on.down);
  el.addEventListener('pointermove', on.move);
  el.addEventListener('wheel', on.wheel, { passive: false });
  el.addEventListener('contextmenu', menu);
  win?.addEventListener('pointerup', on.up);
  win?.addEventListener('pointercancel', on.cancel);
  win?.addEventListener('blur', on.blur);
  return {
    core,
    dispose() {
      el.removeEventListener('pointerdown', on.down);
      el.removeEventListener('pointermove', on.move);
      el.removeEventListener('wheel', on.wheel);
      el.removeEventListener('contextmenu', menu);
      win?.removeEventListener('pointerup', on.up);
      win?.removeEventListener('pointercancel', on.cancel);
      win?.removeEventListener('blur', on.blur);
      core.cancel();
    },
  };
}
