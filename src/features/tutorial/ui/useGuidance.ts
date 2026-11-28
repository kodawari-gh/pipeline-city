import { effect } from '@preact/signals';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { viewInset } from '@/app/hover';
import { cameraRev, dragging } from '@/app/interaction';
import { flyTo } from './anchor';
import { flightTarget, isInView, resolveTarget } from './guidanceTargets';
import { drawGhost, drawLead } from './pointerDraw';
import { reducedMotion } from './motion';
import type { PointerState } from './guidanceTypes';
import type { RefObject } from 'preact';

interface Guidance {
  active: boolean;
  targets: string[];
  cardRef: RefObject<HTMLElement | null>;
  svgRef: RefObject<SVGSVGElement | null>;
}

/** What the loop reads afresh each frame. */
interface LoopRefs {
  targetsRef: RefObject<string[]>;
  cardRef: Guidance['cardRef'];
  svgRef: Guidance['svgRef'];
}

/** Fly to the new step's target when it is not already comfortably visible. */
function useFlight(active: boolean, targets: string[]): void {
  const key = targets.join('|');
  useEffect(() => {
    const world = active ? flightTarget(targets) : undefined;
    const t =
      world === undefined || dragging.peek() || isInView(world)
        ? undefined
        : setTimeout(() => {
            flyTo(world, { smooth: !reducedMotion() });
          }, 350);
    return () => {
      clearTimeout(t);
    };
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- `targets` is derived from `key`: only a change of the ids flies again
  }, [active, key]);
}

function drawFrame(st: PointerState, refs: LoopRefs, { now, dt }: { now: number; dt: number }): void {
  const targets = refs.targetsRef.current;
  const svg = refs.svgRef.current;
  const target = resolveTarget(targets);
  if (dragging.peek()) {
    st.idleAt = now;
  }
  const ghost = svg?.querySelector('.ptr-ghost');
  if (ghost instanceof SVGElement) {
    drawGhost(ghost, targets, now - st.idleAt);
  }
  if (svg) {
    drawLead(svg, st, { card: refs.cardRef.current, target, dt });
  }
}

/** Draws the pointer every frame until the returned stop is called. */
function runPointerLoop(st: PointerState, refs: LoopRefs): () => void {
  let raf = 0,
    last = performance.now();
  const loop = (now: number) => {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    drawFrame(st, refs, { now, dt });
  };
  raf = requestAnimationFrame(loop);
  return () => {
    cancelAnimationFrame(raf);
    st.shown = false;
    refs.svgRef.current?.classList.remove('on');
  };
}

/** The pointer and the ghost hand follow the camera every frame while a step is active. */
function usePointerLoop({ active, targets, cardRef, svgRef }: Guidance): void {
  const key = targets.join('|');
  const stateRef = useRef<PointerState>({ x: 0, y: 0, sx: 0, sy: 0, shown: false, idleAt: 0 });
  const targetsRef = useRef(targets);
  useLayoutEffect(() => {
    targetsRef.current = targets;
  });
  useEffect(() => {
    stateRef.current.idleAt = performance.now();
  }, [key]);
  useFlight(active, targets);
  useEffect(
    () => (active ? runPointerLoop(stateRef.current, { targetsRef, cardRef, svgRef }) : undefined),
    [active, cardRef, svgRef],
  );
}

/** "Show me" is offered when the world target is not comfortably in view (re-evaluated when the camera moves). */
function useOffscreen(active: boolean, targets: string[]): boolean {
  const [offscreen, setOffscreen] = useState(false);
  const key = targets.join('|');
  useEffect(
    () =>
      effect(() => {
        // Read both signals: a camera or layout change runs this again.
        void cameraRev.value;
        void viewInset.value;
        const world = active ? flightTarget(targets) : undefined;
        setOffscreen(world !== undefined && !isInView(world));
      }),
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- `targets` is derived from `key`: only a change of the ids watches again
    [active, key],
  );
  return offscreen;
}

/**
 * Guidance for the active step: (a) the camera glides to the first world target unless it is already comfortably in
 * view (any press, wheel or pinch by the player cancels the flight and nothing re-flies until "Show me"); (b) an animated
 * pointer, a thin glowing connector from the card to the target, glides from the previous target to the next and follows
 * the object while the camera moves; (c) the card lifts when it would cover the target. Interactive guidance: it keeps
 * running while the game is paused. `prefers-reduced-motion` turns the glides into jumps.
 */
export function useGuidance(g: Guidance): { offscreen: boolean; showMe: () => void } {
  usePointerLoop(g);
  const offscreen = useOffscreen(g.active, g.targets);
  const showMe = () => {
    const world = flightTarget(g.targets);
    if (world !== undefined) {
      flyTo(world, { smooth: !reducedMotion() });
    }
  };
  return { offscreen, showMe };
}
