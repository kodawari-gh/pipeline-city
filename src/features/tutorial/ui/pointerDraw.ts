// What the guidance loop draws in the pointer layer each frame: the lead line from the card to the target and the ghost
// hand that shows a drag (see useGuidance.ts).

import { dragging } from '@/app/interaction';
import { domRect, ghostPath } from './guidanceTargets';
import { reducedMotion } from './motion';
import type { PointerState, Target } from './guidanceTypes';
import type * as place from '@/core/ui/place';

const GHOST_AFTER_MS = 8000;
const GHOST_PERIOD_MS = 2400;

const ease = (x: number) => x * x * (3 - 2 * x);

/** After a few idle seconds a ghost hand shows the drag: press on the tile, glide to the target, let go. Any drag by the player hides it. */
export function drawGhost(ghost: SVGElement, targets: string[], idleFor: number): void {
  const path = !reducedMotion() && idleFor > GHOST_AFTER_MS && !dragging.peek() ? ghostPath(targets) : null;
  if (!path) {
    ghost.style.opacity = '0';
    return;
  }
  const u = ((idleFor - GHOST_AFTER_MS) % GHOST_PERIOD_MS) / GHOST_PERIOD_MS;
  let k = u < 0.7 ? ease((u - 0.15) / 0.55) : 1;
  if (u < 0.15) {
    k = 0;
  }
  const fx = path.from.x + path.from.w / 2,
    fy = path.from.y + path.from.h / 2,
    tx = path.to.x + path.to.w / 2,
    ty = path.to.y + path.to.h / 2;
  let alpha = u > 0.88 ? (1 - u) / 0.12 : 1;
  if (u < 0.08) {
    alpha = u / 0.08;
  }
  ghost.setAttribute(
    'transform',
    `translate(${fx + (tx - fx) * k} ${fy + (ty - fy) * k}) scale(${u > 0.1 && u < 0.7 ? 1 : 0.8})`,
  );
  ghost.style.opacity = String(Math.max(0, Math.min(1, alpha)));
}

interface Lead {
  sx: number;
  sy: number;
  /** The lead starts at the Next button, so it may bend (SPEC 5.11). */
  fromButton: boolean;
}

/** The lead starts at the card's cue (the Next button on step 1, else the bottom right of the dialogue), else at the card edge nearest the target. */
function leadStart(card: Element, cardRect: place.Rect, goal: { x: number; y: number }): Lead {
  const cueBtn = domRect(card.querySelector('.pactions .primary'));
  const cue = cueBtn ?? domRect(card.querySelector('.dlg'));
  const fromButton = cue === cueBtn;
  if (cue) {
    return { sx: cue.x + cue.w, sy: fromButton ? cue.y + cue.h / 2 : cue.y + cue.h, fromButton };
  }
  const above = goal.y < cardRect.y + cardRect.h / 2;
  return {
    sx: Math.min(cardRect.x + cardRect.w - 24, Math.max(cardRect.x + 24, goal.x)),
    sy: above ? cardRect.y : cardRect.y + cardRect.h,
    fromButton,
  };
}

/** Moves the pointer's ends toward the new ones: a jump for a new pointer or with reduced motion. */
function glide(st: PointerState, goal: { x: number; y: number; sx: number; sy: number }, dt: number): void {
  if (!st.shown || reducedMotion()) {
    st.x = goal.x;
    st.y = goal.y;
    st.sx = goal.sx;
    st.sy = goal.sy;
  } else {
    // Short time constant: the pointer glides between steps but stays glued to the target while the camera moves.
    const k = 1 - Math.exp(-dt / 0.03);
    st.x += (goal.x - st.x) * k;
    st.y += (goal.y - st.y) * k;
    st.sx += (goal.sx - st.sx) * k;
    st.sy += (goal.sy - st.sy) * k;
  }
  st.shown = true;
}

function writeLead(svg: SVGSVGElement, st: PointerState, fromButton: boolean): void {
  const line = svg.querySelector('.ptr-line');
  line?.setAttribute('x1', String(st.sx));
  line?.setAttribute('y1', String(st.sy));
  line?.setAttribute('x2', String(st.x));
  line?.setAttribute('y2', String(st.y));
  // SPEC 5.11: from the button right along its line, then 45 degrees down into the target; else straight.
  const dy = st.y - st.sy,
    bend = st.x - dy;
  const pts =
    fromButton && dy > 0 && bend > st.sx
      ? `${st.sx},${st.sy} ${bend},${st.sy} ${st.x},${st.y}`
      : `${st.sx},${st.sy} ${st.x},${st.y}`;
  svg.querySelector('.ptr-path')?.setAttribute('points', pts);
  const dot = svg.querySelector('.ptr-dot');
  dot?.setAttribute('cx', String(st.x));
  dot?.setAttribute('cy', String(st.y));
  svg.classList.add('on');
}

/** Draws the lead line from the card to the target, or hides it when there is nothing to join. */
export function drawLead(
  svg: SVGSVGElement,
  st: PointerState,
  frame: { card: Element | null; target: Target | null; dt: number },
): void {
  const { card, target, dt } = frame;
  const cardRect = domRect(card);
  if (!target || !card || !cardRect) {
    svg.classList.remove('on');
    st.shown = false;
    return;
  }
  const x = target.rect.x + target.rect.w / 2,
    y = target.rect.y + target.rect.h / 2;
  const far = Math.hypot(x - (cardRect.x + cardRect.w / 2), y - (cardRect.y + cardRect.h / 2));
  // A HUD readout far from the card (the money at the top left) pulses by itself: a connector across the whole scene would only clutter it.
  if (target.hud === true && far > window.innerHeight * 0.45) {
    svg.classList.remove('on');
    st.shown = false;
    return;
  }
  const { sx, sy, fromButton } = leadStart(card, cardRect, { x, y });
  glide(st, { x, y, sx, sy }, dt);
  writeLead(svg, st, fromButton);
}
