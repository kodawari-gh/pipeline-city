import type { RefObject } from 'preact';
import { useEffect } from 'preact/hooks';

/** Scrolls `box` up or down until `item` sits inside it. */
function keepInViewY(box: HTMLElement, item: HTMLElement): void {
  const b = box.getBoundingClientRect();
  const t = item.getBoundingClientRect();
  if (t.top < b.top) {
    box.scrollTop -= b.top - t.top;
  } else if (t.bottom > b.bottom) {
    box.scrollTop += t.bottom - b.bottom;
  }
}

/** Scrolls `box` left or right until `item` sits inside it. */
function keepInViewX(box: HTMLElement, item: HTMLElement): void {
  const b = box.getBoundingClientRect();
  const t = item.getBoundingClientRect();
  if (t.left < b.left) {
    box.scrollLeft -= b.left - t.left;
  } else if (t.right > b.right) {
    box.scrollLeft += t.right - b.right;
  }
}

/** A part chosen by a key (the Gallery's arrows) brings its tile into view: the list scrolls to it, the page does not (a stacked screen keeps its stage on top). */
export function useCurrentTileInView(
  list: RefObject<HTMLElement | null>,
  current: string | undefined,
  kind: string,
): void {
  useEffect(() => {
    const box = list.current;
    const tile = box?.querySelector<HTMLElement>('.bld-tile.on');
    if (box && tile) {
      keepInViewY(box, tile);
    }
  }, [list, current, kind]);
}

/** Fade the rail's cut edges and hang the desk flyout beside the chosen tag (`--seltop`, ui.css). */
function markRailFade(rail: HTMLElement, bin: HTMLElement): void {
  const up = rail.scrollTop > 1;
  const down = rail.scrollTop + rail.clientHeight < rail.scrollHeight - 1;
  if (up || down) {
    rail.dataset['fade'] = `${up ? 't' : ''}${down ? 'b' : ''}`;
  } else {
    delete rail.dataset['fade'];
  }
  const tag = rail.querySelector<HTMLElement>('[aria-selected="true"]');
  if (tag) {
    bin.style.setProperty(
      '--seltop',
      `${Math.round(tag.getBoundingClientRect().top - bin.getBoundingClientRect().top - 6)}px`,
    );
  }
}

/** Tightens the rows of a rail that does not fit, then brings the chosen tag into view. */
function fitRail(rail: HTMLElement): void {
  delete rail.dataset['tight'];
  if (rail.scrollHeight > rail.clientHeight + 1) {
    rail.dataset['tight'] = '';
  }
  const tag = rail.querySelector<HTMLElement>('[aria-selected="true"]');
  if (tag) {
    keepInViewY(rail, tag);
    keepInViewX(rail, tag);
  }
}

/** Keeps the rail fitted and faded while it scrolls or changes size; returns the undo. */
function watchRail(rail: HTMLElement | null): (() => void) | undefined {
  const bin = rail?.closest<HTMLElement>('.bld-bin');
  if (!rail || !bin) {
    return undefined;
  }
  const mark = (): void => {
    markRailFade(rail, bin);
  };
  const fit = (): void => {
    fitRail(rail);
    mark();
  };
  fit();
  rail.addEventListener('scroll', mark, { passive: true });
  const ro = new ResizeObserver(fit);
  ro.observe(rail);
  return () => {
    rail.removeEventListener('scroll', mark);
    ro.disconnect();
  };
}

/**
 * The rail on a short screen (SPEC 6.4 step 5a): the rows shrink (`data-tight`), then the rail scrolls inside its tab with the chosen tag in view and a fade
 * on the cut edge (`data-fade`); the desk's flyout hangs beside the chosen tag wherever it is (`--seltop`).
 */
export function useRailFit(railBox: RefObject<HTMLElement | null>, kind: string, shown: boolean): void {
  useEffect(() => watchRail(railBox.current), [railBox, kind, shown]);
}
