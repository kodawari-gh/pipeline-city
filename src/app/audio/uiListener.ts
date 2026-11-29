// The one document-level UI sound listener. It reads `data-cue` (uiCues.ts) for hover, keyboard focus, click, Enter and Space on non-native cue elements, checkbox change and arrow keys,
// and plays Esc as Back while a dialog or menu is open. Installed once from initAudio. playCue is silent before the unlock gesture.
import { playCue } from './engine';
import * as uiCues from './uiCues';

const CUE_SELECTOR = `[${uiCues.CUE_ATTR}]`;
/** Esc plays Back while one of these is open (checked in the capture phase, before the handler closes it). */
const OPEN_SELECTOR = '[role="dialog"], [role="alertdialog"], [role="menu"]';

const cueOf = (t: EventTarget | null): HTMLElement | null =>
  t instanceof Element ? t.closest<HTMLElement>(CUE_SELECTOR) : null;

/** A key target that can carry a tag or a role. Tests run without the DOM classes, so no `instanceof Element`. */
const isElementLike = (t: EventTarget | null): t is Element => t !== null && ('tagName' in t || 'getAttribute' in t);

/** The tag name of a key target. Without one, a role other than "button" means an element that makes no click of its own. */
function tagOf(t: Element | null): string {
  const tag = t?.tagName ?? '';
  if (tag !== '') {
    return tag;
  }
  const role = t?.getAttribute?.('role') ?? '';
  return role !== '' && role !== 'button' ? 'DIV' : 'BUTTON';
}

/** The part of the window the listener uses: the hover query and the capture-phase keydown. */
type CueWindow = Pick<Window, 'matchMedia' | 'addEventListener' | 'removeEventListener'>;

/** Plays the cue an element has for one kind of event, if any. */
function playFor(ev: uiCues.UiEvent, el: HTMLElement | null, on = false): void {
  const id = el && uiCues.uiCueFor(ev, el.getAttribute(uiCues.CUE_ATTR), on);
  if (id) {
    playCue(id);
  }
}

function playClick(el: HTMLElement): void {
  for (const s of uiCues.clickSteps(el.getAttribute(uiCues.CUE_ATTR), el.getAttribute(uiCues.NEXT_ATTR))) {
    playCue(s.id, { delayS: s.delayS });
  }
}

const rangeOf = (t: EventTarget | null): HTMLInputElement | null =>
  t instanceof HTMLInputElement && t.type === 'range' ? t : null;
const stepOf = (t: HTMLInputElement): number => uiCues.sliderStep(Number(t.min), Number(t.max), Number(t.value));

/** The slider ticks, one per 5 % step. A pointer press or focus records the step, so the first move compares with it. */
function createSliderTicks(): { remember: (target: EventTarget | null) => void; input: (e: Event) => void } {
  const steps = new WeakMap<Element, number>();
  return {
    remember(target: EventTarget | null): void {
      const t = rangeOf(target);
      if (t) {
        steps.set(t, stepOf(t));
      }
    },
    input(e: Event): void {
      const t = rangeOf(e.target);
      if (!t) {
        return;
      }
      const step = stepOf(t);
      const prev = steps.get(t);
      steps.set(t, step);
      if (prev !== step) {
        playCue('ui_slider_tick');
      }
    },
  };
}

/** The cue of a key: Esc is Back while a dialog or menu is open, Enter or Space click a cue element, ← → change a value. */
function keyCue(doc: Document, e: KeyboardEvent): void {
  if (e.key === 'Escape') {
    if (doc.querySelector(OPEN_SELECTOR)) {
      playCue('ui_back');
    }
    return;
  }
  if (!e.repeat && uiCues.keyNeedsCue(e.key, tagOf(isElementLike(e.target) ? e.target : null))) {
    // Enter or Space on a focused cue element that makes no click of its own (a role="radio" div): play its click steps here.
    const el = cueOf(e.target);
    if (el && e.target === el) {
      playClick(el);
    }
    return;
  }
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    playFor('value', cueOf(e.target));
  }
}

/** Moving between the parts of one element is not a new hover: only entering it from outside plays. */
function hoverCue(e: PointerEvent): void {
  const el = cueOf(e.target);
  if (el && !(e.relatedTarget instanceof Node && el.contains(e.relatedTarget))) {
    playFor('hover', el);
  }
}

function onClick(e: Event): void {
  const el = cueOf(e.target);
  if (el) {
    playClick(el);
  }
}

function onChange(e: Event): void {
  const t = e.target;
  if (t instanceof HTMLInputElement) {
    playFor('toggle', cueOf(t), t.checked);
  }
}

/** Installs the listeners on `doc`. Returns a function that removes them (tests). */
export function installUiCues(doc: Document = document, win: CueWindow = globalThis): () => void {
  const hover = typeof win.matchMedia === 'function' ? win.matchMedia('(hover: hover)') : null;
  // Keyboard focus moves play the focus cue; a pointer press turns that off until the next key.
  let keyboard = false;
  const slider = createSliderTicks();
  const onPointerDown = (e: Event) => {
    keyboard = false;
    slider.remember(e.target);
  };
  const onInput = (e: Event) => {
    slider.input(e);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    keyboard = true;
    keyCue(doc, e);
  };
  const onPointerOver = (e: PointerEvent) => {
    if (hover?.matches === true) {
      hoverCue(e);
    }
  };
  const onFocusIn = (e: FocusEvent) => {
    slider.remember(e.target);
    if (keyboard) {
      playFor('focus', cueOf(e.target));
    }
  };

  doc.addEventListener('pointerdown', onPointerDown, true);
  win.addEventListener('keydown', onKeyDown, true);
  doc.addEventListener('pointerover', onPointerOver);
  doc.addEventListener('focusin', onFocusIn);
  doc.addEventListener('click', onClick);
  doc.addEventListener('change', onChange);
  doc.addEventListener('input', onInput);
  return () => {
    doc.removeEventListener('input', onInput);
    doc.removeEventListener('pointerdown', onPointerDown, true);
    win.removeEventListener('keydown', onKeyDown, true);
    doc.removeEventListener('pointerover', onPointerOver);
    doc.removeEventListener('focusin', onFocusIn);
    doc.removeEventListener('click', onClick);
    doc.removeEventListener('change', onChange);
  };
}
