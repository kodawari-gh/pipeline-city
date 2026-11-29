// The pointer gesture of a drag (drag3d.ts): the window listeners from the press to the release.
import { hover } from '@/app/hover';
import type { Point, Release } from './types';

export type Press = Point & { id: number; target: EventTarget | null };

export interface Gesture {
  /** Shows the drag, before the listeners go on. */
  start: () => void;
  move: (at: Point) => void;
  finish: (at: Release) => void;
}

type PointerType = 'pointermove' | 'pointerup' | 'pointercancel';

function capture({ id, target }: Press): void {
  try {
    if (target instanceof Element) {
      target.setPointerCapture(id);
    }
  } catch {
    /* not capturable */
  }
}

/** The listeners of one pointer: moves, the release, a cancel. */
function watch(
  { id, signal }: { id: number; signal: AbortSignal },
  type: PointerType,
  handle: (at: Point) => void,
): void {
  globalThis.addEventListener(
    type,
    (m: PointerEvent) => {
      if (m.pointerId === id) {
        handle({ cx: m.clientX, cy: m.clientY });
      }
    },
    { capture: true, signal },
  );
}

export function follow(press: Press, { start, move, finish }: Gesture): void {
  const { id, cx, cy } = press;
  hover.value = null;
  start();
  capture(press);
  let last: Point = { cx, cy };
  const done = new AbortController();
  const end = (at: Point, cancelled: boolean): void => {
    done.abort();
    finish({ ...at, cancelled });
  };
  const pointer = { id, signal: done.signal };
  watch(pointer, 'pointermove', (at) => {
    last = at;
    move(at);
  });
  watch(pointer, 'pointerup', (at) => {
    end(at, false);
  });
  watch(pointer, 'pointercancel', (at) => {
    end(at, true);
  });
  globalThis.addEventListener(
    'keydown',
    (k: KeyboardEvent) => {
      if (k.key === 'Escape') {
        k.stopPropagation();
        end(last, true);
      }
    },
    { capture: true, signal: done.signal },
  );
  globalThis.addEventListener(
    'blur',
    () => {
      end(last, true);
    },
    { signal: done.signal },
  );
  move({ cx, cy });
}
