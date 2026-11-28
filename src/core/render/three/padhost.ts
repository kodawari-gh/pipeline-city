// What passes between a stage and its pad (pad.ts): the calls on the host, what a press may lift, one pointer event.
import type * as gestureTypes from './gesture';

/** What a press may lift. `lift` takes the pointer over (a drag of the host's own) and says so; false: refused (it said why), the press goes on as it was. */
export interface Grab {
  eager: boolean;
  lift: (e: PointerEvent) => boolean;
}

type PadKind = 'pan' | 'turn' | 'pinch';

export interface PadHost {
  /** The first pointer went down at `at` (client px). What a drag from here may lift, or null. */
  press?: (at: gestureTypes.Pt, e: PointerEvent) => Grab | null;
  /** A gesture starts about `at` (the press for a pan or a turn, the fingers' middle for a pinch or a swipe): where the surface that follows the pointers is. */
  begin?: (kind: PadKind, at: gestureTypes.Pt) => void;
  /** The content follows the pointer by (dx, dy) px: one finger, the left or the middle button, and a pinch's middle. */
  pan: (dx: number, dy: number) => void;
  /** The view turns by (dx, dy) px of drag: the right button, shift, two fingers' swipe. */
  turn: (dx: number, dy: number) => void;
  /** Zoom by the factor `k` on the height shown (under 1 closer), toward the client point `at`: a wheel notch, a trackpad's pinch, two fingers. */
  zoom: (k: number, at: gestureTypes.Pt) => void;
  /** Two fingers twisted by `rad` (clockwise positive) about `at`. */
  twist?: (rad: number, at: gestureTypes.Pt) => void;
  /** The gesture is over (the last pointer is up): the host settles the view. */
  end?: () => void;
  /** A press that did not move: a click or a tap. */
  tap?: (at: gestureTypes.Pt, e: PointerEvent) => void;
  /** A second tap, near and soon after the first (a double click). */
  focus?: (at: gestureTypes.Pt, e: PointerEvent) => void;
}

/** One pointer event, as the recogniser reads it. */
export interface Ptr {
  id: number;
  touch: boolean;
  x: number;
  y: number;
  button: number;
  shift: boolean;
  t: number;
  ev: PointerEvent;
}
