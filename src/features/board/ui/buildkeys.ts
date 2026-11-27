// The keys of Build my PC (BuildMode.tsx): O the side panel, P and A the overlays, F focus, R reset, Delete take out, Ctrl+Z / Ctrl+Y, and Escape,
// which steps back one level: the OS sheet, the benchmark sheet, a part in the air, the selection, then the build mode itself.
import { airflowLens, powerLens } from '@/app/hover';
import { devNode } from '@/features/board/sim/removal';
import { buildOpen, settingsOpen } from '@/core/ui/state';
import type * as buildmode3d from '../render/three/buildmode3d';

type Stage = buildmode3d.BuildStage;

/** What the handler reads. Refs, because it outlives the render it was made in. */
export interface KeyContext {
  stage: { current: Stage | null };
  os: { current: boolean };
  bench: { current: boolean };
  /** The part in the air. */
  air: { current: unknown };
  cancel: () => void;
  closeOs: () => void;
  closeBench: () => void;
}

function escape(c: KeyContext): void {
  const st = c.stage.current;
  // (the stage fast-forwards the step that plays; the graphics modal shuts itself)
  if (st?.status.peek().busy === true) {
    return;
  }
  const flying = Boolean(c.air.current);
  if (c.os.current) {
    c.closeOs();
  } else if (c.bench.current) {
    c.closeBench();
  } else if (flying) {
    c.cancel();
  } else if (st && Boolean(st.selected.peek())) {
    st.select(null);
  } else if (!settingsOpen.peek()) {
    buildOpen.value = false;
  }
}

/** A box that takes text keeps the keys; a checkbox (the benchmark sheet's) does not, so Escape still leaves. */
const typing = (t: EventTarget | null): boolean =>
  t instanceof HTMLTextAreaElement || (t instanceof HTMLInputElement && t.type !== 'checkbox');

function chord(st: Stage, e: KeyboardEvent, k: string): void {
  if (k === 'z' && !e.shiftKey) {
    e.preventDefault();
    void st.undo();
  } else if (k === 'y' || (k === 'z' && e.shiftKey)) {
    e.preventDefault();
    void st.redo();
  }
}

function plainKey(st: Stage, e: KeyboardEvent, k: string): void {
  const picked = st.selected.peek();
  const has = picked !== null && picked !== '';
  const { busy } = st.status.peek();
  if (k === 'o' && !busy) {
    st.openInside(!st.insideOpen);
  } else if (k === 'p') {
    powerLens.value = !powerLens.value;
  } else if (k === 'a') {
    airflowLens.value = !airflowLens.value;
  } else if (k === 'f' && has) {
    st.focusDevice(picked);
  } else if (k === 'r' || k === 'home') {
    st.resetView();
  } else if ((k === 'delete' || k === 'backspace') && has && !busy) {
    e.preventDefault();
    void st.remove(devNode(picked));
  }
}

export function buildKeys(c: KeyContext): (e: KeyboardEvent) => void {
  return (e) => {
    if (typing(e.target)) {
      return;
    }
    if (e.key === 'Escape') {
      escape(c);
      return;
    }
    const st = c.stage.current;
    // (while a sheet is open the stage's keys wait)
    if (e.altKey || !st || c.bench.current || c.os.current) {
      return;
    }
    const k = e.key.toLowerCase();
    if (e.ctrlKey || e.metaKey) {
      chord(st, e, k);
    } else {
      plainKey(st, e, k);
    }
  };
}
