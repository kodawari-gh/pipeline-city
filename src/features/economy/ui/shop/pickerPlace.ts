import { effect } from '@preact/signals';
import type { RefObject } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { viewInset } from '@/app/hover';
import { cameraRev } from '@/app/interaction';
import * as place from '@/core/ui/place';
import { anchorOf } from '@/features/tutorial/ui/anchor';

const GAP_REM = 0.9;

/** The popup: its shell, its content, whether it is open and the id of its object. */
interface Popup {
  shell: RefObject<HTMLDivElement | null>;
  content: RefObject<HTMLDivElement | null>;
  open: boolean;
  id: string | null;
}

/** What the popup points at, the area it may use and the order of the sides to try. */
interface Spot {
  anchor: place.Rect | null;
  free: place.Rect;
  order?: place.Side[];
}

/** The inventory tile of an `inv:` id, or the object's rect on the canvas. */
function spotOf(id: string): Spot {
  const inset = viewInset.peek();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const tile = id.startsWith('inv:') ? document.querySelector(`[data-inv~="${CSS.escape(id.slice(4))}"]`) : null;
  if (tile !== null) {
    const r = tile.getBoundingClientRect();
    // The popup stays above the shelf it is anchored to (the shelf's reserved space is the bottom inset).
    return {
      anchor: { x: r.left, y: r.top, w: r.width, h: r.height },
      free: { x: 0, y: inset.top, w: vw, h: vh - inset.top - inset.bottom },
      order: ['above', 'right', 'left'],
    };
  }
  const free = { x: inset.left, y: inset.top, w: vw - inset.left - inset.right, h: vh - inset.top - inset.bottom };
  const a = anchorOf(id);
  return { anchor: a?.visible === true ? { x: a.x, y: a.y, w: a.w, h: a.h } : null, free };
}

/** Puts the shell next to its object (or docked), as high as its content up to the free height. */
function reposition(el: HTMLElement, inner: HTMLElement, id: string): void {
  // A computed font size is always in px.
  const rem = Number(getComputedStyle(document.documentElement).fontSize.replace('px', ''));
  const { anchor, free: area, order } = spotOf(id);
  const margin = rem * 0.5;
  const free = { x: area.x + margin, y: area.y, w: Math.max(1, area.w - 2 * margin), h: Math.max(1, area.h - margin) };
  const width = el.offsetWidth;
  const maxH = Math.max(rem * 8, free.h);
  const natural = inner.offsetHeight + 2;
  const h = Math.min(natural, maxH);
  el.style.height = `${h}px`;
  const pl =
    anchor === null
      ? place.dockPlacement({ w: width, h }, free)
      : place.placePopup(anchor, { w: width, h }, { free, gap: rem * GAP_REM, order });
  el.dataset['side'] = pl.side;
  el.style.setProperty('--tail', `${pl.tail}px`);
  el.style.transform = `translate(${Math.round(pl.x)}px, ${Math.round(pl.y)}px)`;
}

/** Places the shell now and again when the content, the camera, the insets or the window change. Returns the stop. */
function follow(el: HTMLElement, inner: HTMLElement, id: string): () => void {
  const update = (): void => {
    reposition(el, inner, id);
  };
  const ro = new ResizeObserver(update);
  ro.observe(inner);
  const stop = effect(() => {
    // Read both signals so that the effect runs again when either changes.
    const watched = [cameraRev.value, viewInset.value];
    if (watched.length > 0) {
      update();
    }
  });
  window.addEventListener('resize', update);
  return () => {
    ro.disconnect();
    stop();
    window.removeEventListener('resize', update);
  };
}

/** A card that has just opened is placed at once (no glide in from the top left, where the shell starts). */
function followFromStart(el: HTMLElement, inner: HTMLElement, id: string): () => void {
  el.classList.add('nomove');
  const stop = follow(el, inner, id);
  // Reading a rect forces the layout, so the class comes off after the first placement is applied.
  el.getBoundingClientRect();
  el.classList.remove('nomove');
  return stop;
}

/**
 * Keeps the popup `shell` next to the object `id` while the card is `open`. A card that has just opened is placed at
 * once; a change of object glides there.
 */
export function usePopupPlacement({ shell, content, open, id }: Popup): void {
  const glideTimerRef = useRef<number>(0);
  const lastIdRef = useRef<string | null>(null);

  useEffect(() => {
    const el = shell.current;
    const inner = content.current;
    let stop: (() => void) | undefined;
    if (!open || el === null || inner === null || id === null || id === '') {
      lastIdRef.current = null;
    } else {
      const last = lastIdRef.current;
      // A different object: glide (slow transition) instead of following (short one).
      if (last !== null && last !== id) {
        el.classList.add('glide');
        globalThis.clearTimeout(glideTimerRef.current);
        glideTimerRef.current = globalThis.setTimeout(() => {
          el.classList.remove('glide');
        }, 520);
      }
      lastIdRef.current = id;
      stop = last === null ? followFromStart(el, inner, id) : follow(el, inner, id);
    }
    return stop;
  }, [shell, content, open, id]);
}
