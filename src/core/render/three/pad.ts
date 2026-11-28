// The pointers of a stage, read the same on every stage (docs/render/interact.md "Camera"): the game's board, Build my PC, the Gallery's viewer.
// `PadCore` is the recogniser (pure: events in, calls on the host out, tested in `pad.test.ts`); `attachPad` (paddom.ts) feeds it from an element's
// DOM events; the host's side of it is `PadHost` (padhost.ts).
//   mouse   drag pans · right-drag, shift-drag turn · middle-drag pans · the wheel zooms at the pointer · double-click focuses
//   touch   one finger pans · hold on a part, then drag, lifts it · two fingers: pinch zooms (they drag the view along; a twist turns it), swipe turns · double-tap focuses
// What a drag that starts on a part means (lift it, or pan) is the host's call (`press`): a part it hands out as `eager` lifts as the pointer moves,
// any other lifts after a hold (a part too big on the screen to be a thing to carry, a machine that runs: a drag there pans, as on the empty board).
import { must } from '../must';
import { twoMove, twoStart, wheelZoom } from './gesture';
import type * as gestureTypes from './gesture';
import type { Grab, PadHost, Ptr } from './padhost';

export type { Grab, PadHost, Ptr } from './padhost';

export const SLOP_MOUSE = 5,
  SLOP_TOUCH = 10;
/** A press that stays this long (ms) without moving lifts what it holds. */
const HOLD_MS = 400;
/** A second tap within this many ms and px of the first is a double. */
export const DOUBLE_MS = 380;
const DOUBLE_PX = 30;

type Mode = 'idle' | 'press' | 'pan' | 'turn' | 'two' | 'lifted' | 'spent';
type Later = (ms: number, fn: () => void) => () => void;
/** What stops a hold that does not wait. */
const nothing = (): void => undefined;

interface Press {
  id: number;
  x0: number;
  y0: number;
  x: number;
  y: number;
  touch: boolean;
  turn: boolean;
  grab: Grab | null;
  ev: PointerEvent;
}

export class PadCore {
  private mode: Mode = 'idle';
  private readonly ptrs = new Map<number, gestureTypes.Pt>();
  /** The first pointer's press: where, when, what it means (`turn`: a drag turns), and what it may lift. */
  private p: Press | null = null;
  private two: gestureTypes.Two | null = null;
  /** Stops the hold's wait. */
  private stop: () => void = nothing;
  private tapped: { x: number; y: number; t: number } | null = null;
  /** Did the gesture that runs move anything? (the host's `end` follows it) */
  private moved = false;

  constructor(
    private readonly host: PadHost,
    private readonly later: Later = (ms, fn) => {
      const t = setTimeout(fn, ms);
      return () => {
        clearTimeout(t);
      };
    },
  ) {}

  /** Is a pointer down that the pad has? */
  get busy(): boolean {
    return this.mode !== 'idle';
  }

  /** A pointer went down. False: the pad does not take it (a third finger, one the host holds). */
  down(q: Ptr): boolean {
    // (a mouse has one press at a time: a new one means the pointer the host held is gone, its up lost)
    if (this.mode === 'lifted' && !q.touch) {
      this.cancel();
    }
    if (this.mode === 'lifted') {
      return false;
    }
    if (q.touch) {
      if (this.ptrs.size >= 2) {
        return false;
      }
      this.ptrs.set(q.id, { x: q.x, y: q.y });
      if (this.ptrs.size === 2) {
        // the second finger: the press, if it is still one, is no tap, no lift and no pan (a pan that ran goes on as the pinch's)
        this.unhold();
        this.p = null;
        this.two = twoStart(...this.fingers());
        if (this.mode !== 'pan' && this.mode !== 'turn') {
          this.moved = false;
        }
        this.mode = 'two';
        return true;
      }
    } else if (this.mode === 'idle') {
      this.ptrs.set(q.id, { x: q.x, y: q.y });
    } else {
      return false;
    }
    const turn = !q.touch && (q.button === 2 || (q.button === 0 && q.shift));
    // (the middle button pans over everything: it lifts nothing)
    const grab = !turn && q.button === 0 ? (this.host.press?.({ x: q.x, y: q.y }, q.ev) ?? null) : null;
    this.p = { id: q.id, x0: q.x, y0: q.y, x: q.x, y: q.y, touch: q.touch, turn, grab, ev: q.ev };
    this.mode = 'press';
    this.moved = false;
    if (grab && !grab.eager) {
      this.stop = this.later(HOLD_MS, () => {
        this.hold();
      });
    }
    return true;
  }

  move(q: Ptr): void {
    if (!this.ptrs.has(q.id)) {
      return;
    }
    this.ptrs.set(q.id, { x: q.x, y: q.y });
    const { p } = this;
    if (this.mode === 'press' && p && q.id === p.id) {
      this.movePress(q, p);
      return;
    }
    if ((this.mode === 'pan' || this.mode === 'turn') && p && q.id === p.id) {
      this.send(q.x - p.x, q.y - p.y);
      p.x = q.x;
      p.y = q.y;
      return;
    }
    if (this.mode === 'two' && this.two && this.ptrs.size === 2) {
      this.moveTwo(q, this.two);
    }
  }

  private movePress(q: Ptr, p: Press): void {
    p.ev = q.ev;
    if (Math.hypot(q.x - p.x0, q.y - p.y0) < (p.touch ? SLOP_TOUCH : SLOP_MOUSE)) {
      return;
    }
    this.unhold();
    if (p.grab?.eager === true && p.grab.lift(q.ev)) {
      this.give();
      return;
    }
    this.mode = p.turn ? 'turn' : 'pan';
    this.host.begin?.(this.mode, { x: p.x0, y: p.y0 });
    this.moved = true;
    // (the whole travel since the press: the content stays under the pointer, the slop is no dead zone)
    this.send(q.x - p.x0, q.y - p.y0);
    p.x = q.x;
    p.y = q.y;
  }

  private moveTwo(q: Ptr, two: gestureTypes.Two): void {
    const [a, b] = this.fingers(),
      was = two.kind,
      who = [...this.ptrs.keys()].indexOf(q.id) === 0 ? 0 : 1,
      r = twoMove(two, { a, b, who });
    this.two = r.two;
    const m = r.move;
    if (!m.kind) {
      return;
    }
    if (!was) {
      this.host.begin?.(m.kind === 'swipe' ? 'turn' : 'pinch', m.at);
    }
    this.moved = true;
    if (m.kind === 'swipe') {
      if (m.dx || m.dy) {
        this.host.turn(m.dx, m.dy);
      }
      return;
    }
    if (m.zoom !== 1) {
      this.host.zoom(m.zoom, m.at);
    }
    if (m.dx || m.dy) {
      this.host.pan(m.dx, m.dy);
    }
    if (m.twist) {
      this.host.twist?.(m.twist, m.at);
    }
  }

  up(q: Ptr, cancelled = false): void {
    if (!this.ptrs.has(q.id)) {
      return;
    }
    this.ptrs.delete(q.id);
    const { p } = this;
    if (this.mode === 'press' && p && q.id === p.id) {
      this.unhold();
      this.p = null;
      this.mode = 'idle';
      // (a right or middle button's click is no tap)
      if (cancelled || (!q.touch && q.button !== 0)) {
        return;
      }
      this.tap({ x: q.x, y: q.y }, q.ev, q.t);
      return;
    }
    if (this.mode === 'pan' || this.mode === 'turn') {
      this.finish();
    } else if (this.mode === 'two') {
      // (the finger left behind neither pans nor taps)
      if (this.moved) {
        this.host.end?.();
      }
      this.two = null;
      this.mode = this.ptrs.size > 0 ? 'spent' : 'idle';
      return;
    } else if (this.mode === 'lifted') {
      this.mode = 'idle';
    }
    if (this.ptrs.size === 0) {
      this.mode = 'idle';
    }
  }

  /** The press has held still: a part a drag would only pan over lifts now. */
  hold(): void {
    const { p } = this;
    if (this.mode !== 'press' || !p?.grab) {
      return;
    }
    if (p.grab.lift(p.ev)) {
      this.give();
    }
  }

  /** The pointers are gone without a click (the window lost focus, a pointer cancel): whatever runs ends. */
  cancel(): void {
    this.unhold();
    if (this.moved && this.mode !== 'lifted') {
      this.host.end?.();
    }
    this.ptrs.clear();
    this.p = null;
    this.two = null;
    this.mode = 'idle';
  }

  /** A wheel notch, or a trackpad's pinch (the browser sends it as a wheel with ctrl held). */
  wheel(e: { clientX: number; clientY: number; deltaY: number; deltaMode: number; ctrlKey: boolean }): void {
    this.host.zoom(wheelZoom(e), { x: e.clientX, y: e.clientY });
  }

  // ---------------------------------------------------------------- inside
  /** The two fingers that are down. */
  private fingers(): [gestureTypes.Pt, gestureTypes.Pt] {
    const [a, b] = this.ptrs.values();
    return [must(a, 'first finger'), must(b, 'second finger')];
  }

  private unhold(): void {
    this.stop();
    this.stop = nothing;
  }

  /** The host holds the pointer now: the pad lets it go, and ignores it until it is up. */
  private give(): void {
    this.p = null;
    this.mode = 'lifted';
  }

  private send(dx: number, dy: number): void {
    if (this.mode === 'turn') {
      this.host.turn(dx, dy);
    } else {
      this.host.pan(dx, dy);
    }
  }

  private finish(): void {
    this.p = null;
    this.mode = 'idle';
    if (this.moved) {
      this.host.end?.();
    }
  }

  private tap(at: gestureTypes.Pt, ev: PointerEvent, t: number): void {
    const was = this.tapped;
    if (was && t - was.t <= DOUBLE_MS && Math.hypot(at.x - was.x, at.y - was.y) <= DOUBLE_PX) {
      this.tapped = null;
      this.host.focus?.(at, ev);
      return;
    }
    this.tapped = { x: at.x, y: at.y, t };
    this.host.tap?.(at, ev);
  }
}
