// The drag of a part in Build my PC: off the shelf onto the machine, or out of the machine onto the shelf. The press, the move and the let-go are
// window listeners, so the drag goes on over the panels; the stage outlines what the part fits while it is held (`BuildStage.carry`).
import type { RefObject } from 'preact';
import { useRef, useState } from 'preact/hooks';
import { playCue } from '@/app/audio/engine';
import { netKindOf } from '@/features/board/sim/buildnet';
import { devNode } from '@/features/board/sim/removal';
import type * as buildmode3d from '../render/three/buildmode3d';

type Stage = buildmode3d.BuildStage;

type Over = 'bin' | 'stage' | null;
export interface Source {
  from: 'shelf' | 'machine';
  item: string;
  spec: string;
  name: string;
}
/** `target`: for a shelf part over the stage, the socket it would fit in ('' when none takes it, undefined when not over the stage). */
export type Drag = Source & { x: number; y: number; over: Over; target?: string | undefined };

/** Pixels a press may move before it is a drag. */
const SLOP = 6;

/** Is a client point inside an element's box? */
const within = (el: HTMLElement | null, x: number, y: number): boolean => {
  const r = el?.getBoundingClientRect();
  return r !== undefined && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
};

/** Is a client point over the stage itself (the stage fills the screen; the panels float over it and are not the stage)? */
const onStage = (el: HTMLElement | null, x: number, y: number): boolean => {
  const hit = document.elementFromPoint(x, y);
  return el !== null && hit !== null && el.contains(hit);
};

/** A catalogue id that has no socket on the board: a case or a board, or an OS, a router or an internet plan (fitted to the room). */
const isShell = (item: string): boolean => /^(?:case|board)\d$/u.test(item) || netKindOf(item) !== null;

/** What a drag works between: the stage, its host, the shelf, and `note`, which says why a drop did nothing. */
export interface DragEnds {
  stage: { current: Stage | null };
  host: RefObject<HTMLElement | null>;
  shelf: RefObject<HTMLElement | null>;
  note: (text: string, x: number, y: number) => void;
}

/** The shelf takes a machine part: its panel, and the note that holds the parts flyout's place (the desk's flyout is a box beside the rail). */
const inBin = ({ shelf }: DragEnds, x: number, y: number): boolean =>
  within(shelf.current, x, y) || within(shelf.current?.querySelector<HTMLElement>('.bld-bin-note') ?? null, x, y);

function overAt(ends: DragEnds, x: number, y: number): Over {
  if (inBin(ends, x, y)) {
    return 'bin';
  }
  return onStage(ends.host.current, x, y) ? 'stage' : null;
}

/** A part off the machine, let go: on the shelf it comes out. */
function dropOut(ends: DragEnds, src: Source, { x, y }: { x: number; y: number }): void {
  if (inBin(ends, x, y)) {
    void ends.stage.current?.remove(devNode(src.item));
  } else if (onStage(ends.host.current, x, y)) {
    ends.note('Drop it on the shelf to take it out', x, y);
  }
}

/** A part off the shelf, let go: on the stage it goes in. */
function dropIn(ends: DragEnds, src: Source, { x, y }: { x: number; y: number }): void {
  const st = ends.stage.current;
  if (!st || !onStage(ends.host.current, x, y)) {
    return;
  }
  // (a bare case has no socket at all: the stage's own refusal says why, on the hint line)
  if (st.dropTarget(src.item, x, y) !== null) {
    void st.fit(src.item, st.slotAt(x, y) ?? undefined);
  } else if (st.bare.peek()) {
    void st.fit(src.item);
  } else {
    ends.note(`${src.name} fits no socket in this machine`, x, y);
  }
}

function drop(ends: DragEnds, src: Source, at: { x: number; y: number }): void {
  if (!ends.stage.current) {
    return;
  }
  const letGo = src.from === 'machine' ? dropOut : dropIn;
  letGo(ends, src, at);
}

/** A press that moved past the slop becomes a drag: the part leaves its place and is carried. */
function pickUp(st: Stage | null, src: Source): void {
  playCue('ui_pickup');
  st?.carry(src.from === 'shelf' ? { item: src.item } : { device: src.item });
  // a shelf part can only land on a socket with the case open
  if (src.from === 'shelf' && st && !isShell(src.item) && !st.bare.peek() && !st.insideOpen) {
    st.openInside(true);
  }
}

/** The carried part at the pointer: the stage outlines the socket it would fit in. */
function carriedTo(ends: DragEnds, src: Source, { clientX: x, clientY: y }: PointerEvent): Drag {
  const st = ends.stage.current;
  const over = overAt(ends, x, y);
  const target = src.from === 'shelf' && over === 'stage' ? (st?.dropTarget(src.item, x, y) ?? '') : undefined;
  st?.showTarget(target === '' ? null : (target ?? null));
  return { ...src, x, y, over, target };
}

interface Press {
  ends: DragEnds;
  src: Source;
  e: PointerEvent;
  click: () => void;
  setDrag: (drag: Drag | null) => void;
  air: { current: boolean };
  stop: { current: () => void };
}

/** Stops no press: none is followed. */
const idle = (): void => {
  // nothing to stop
};

/** The drag and what the stage calls to take a press or let go of one. */
export interface BuildDrag {
  drag: Drag | null;
  begin: (src: Source, e: PointerEvent, click: () => void) => void;
  cancel: () => void;
  air: { current: boolean };
}

/** Follow a press to its let-go. */
function follow({ ends, src, e, click, setDrag, air, stop }: Press): void {
  const sx = e.clientX,
    sy = e.clientY;
  let moving = false;
  const move = (m: PointerEvent) => {
    if (!moving) {
      if (Math.hypot(m.clientX - sx, m.clientY - sy) < SLOP) {
        return;
      }
      moving = true;
      air.current = true;
      pickUp(ends.stage.current, src);
    }
    setDrag(carriedTo(ends, src, m));
  };
  const end = (u: PointerEvent | null) => {
    globalThis.removeEventListener('pointermove', move);
    globalThis.removeEventListener('pointerup', up);
    globalThis.removeEventListener('pointercancel', cancel);
    stop.current = idle;
    air.current = false;
    ends.stage.current?.showTarget(null);
    ends.stage.current?.carry(null);
    setDrag(null);
    if (!u) {
      return;
    }
    if (moving) {
      drop(ends, src, { x: u.clientX, y: u.clientY });
    } else {
      click();
    }
  };
  function up(u: PointerEvent): void {
    end(u);
  }
  function cancel(): void {
    end(null);
  }
  stop.current = cancel;
  globalThis.addEventListener('pointermove', move);
  globalThis.addEventListener('pointerup', up);
  globalThis.addEventListener('pointercancel', cancel);
}

/**
 * The drag. `begin(src, e, click)` takes a press: a move past the slop is a drag (the ghost follows; a shelf part opens the side panel and outlines
 * its sockets); no move is a `click`. The handlers read refs and setters only, so the copies made when the stage opened stay right.
 */
export function useBuildDrag(ends: DragEnds): BuildDrag {
  const [drag, setDrag] = useState<Drag | null>(null);
  const stop = useRef(idle);
  /** A drag is in the air (the press has moved past the slop). */
  const air = useRef(false);
  const begin = (src: Source, e: PointerEvent, click: () => void): void => {
    follow({ ends, src, e, click, setDrag, air, stop });
  };
  /** Let go of a drag in the air without a drop (Escape, a close). */
  const cancel = (): void => {
    stop.current();
  };
  return { drag, begin, cancel, air };
}
