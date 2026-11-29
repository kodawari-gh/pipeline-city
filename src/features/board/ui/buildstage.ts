// Build my PC's stage (BuildMode.tsx): it opens with the screen, takes the keys (buildkeys.ts) while it is open, and goes with it.
import { useEffect, useState } from 'preact/hooks';
import { DEVICE_SPECS } from '@/features/board/sim/specs';
import { buildKeys } from './buildkeys';
import { loadBuildStills } from './buildstills';
import type * as builddrag from './builddrag';
import type * as buildmode3d from '../render/three/buildmode3d';

export type Stage = buildmode3d.BuildStage;
export type Part = buildmode3d.BinPart;

export interface StageRun {
  host: { current: HTMLDivElement | null };
  /** The stage for the handlers, which outlive the render they were made in. */
  stageRef: { current: Stage | null };
  drag: Pick<ReturnType<typeof builddrag.useBuildDrag>, 'begin' | 'cancel' | 'air'>;
  sheets: {
    osRef: { current: boolean };
    benchRef: { current: boolean };
    setOsSheet: (open: boolean) => void;
    setBench: (open: boolean) => void;
  };
  /** The screen shuts: what it said goes. */
  leave: () => void;
}

/** A part dragged off the machine: the stage sees the grab, the screen's drag carries it. */
function grabs(s: Stage, begin: StageRun['drag']['begin']): void {
  s.onGrab = (device, e) => {
    const d = s.signals.parts.peek().find((v) => v.id === device);
    if (!d) {
      return;
    }
    begin({ from: 'machine', item: device, spec: d.spec, name: DEVICE_SPECS[d.spec]?.name ?? d.spec }, e, () => {
      s.select(device);
    });
  };
}

interface Show {
  setStage: (s: Stage | null) => void;
  setParts: (p: Part[]) => void;
  setFailed: (failed: boolean) => void;
}

/** The stage, opened on the host. None: the player left meanwhile (the stage's first picture takes a moment, so it is freed at once, `BuildStage.open`). */
async function loadStage(host: StageRun['host'], leaving: AbortSignal): Promise<{ s: Stage; parts: Part[] } | null> {
  // oxlint-disable-next-line react/todo -- a lazy chunk: the stage's code loads with the screen
  const m = await import('../render/three/buildmode3d');
  if (leaving.aborted || !host.current) {
    return null;
  }
  const s = await m.BuildStage.open(host.current, leaving);
  if (leaving.aborted) {
    s.dispose();
    return null;
  }
  return { s, parts: m.binParts() };
}

/** Takes the screen's keys. Returns the way to give them back. */
function takeKeys({ stageRef, sheets, drag }: StageRun): () => void {
  const onKey = buildKeys({
    stage: stageRef,
    os: sheets.osRef,
    bench: sheets.benchRef,
    air: drag.air,
    cancel: drag.cancel,
    closeOs: () => {
      sheets.setOsSheet(false);
    },
    closeBench: () => {
      sheets.setBench(false);
    },
  });
  globalThis.addEventListener('keydown', onKey);
  return () => {
    globalThis.removeEventListener('keydown', onKey);
  };
}

/** One stay on the screen: opens the stage and takes the keys. Returns the way out. */
function openStage(run: StageRun, show: Show): () => void {
  const { host, stageRef, sheets } = run;
  const { begin, cancel } = run.drag;
  // (the Start list's pictures: their list is small and comes long before the stage does)
  loadBuildStills();
  let s: Stage | null = null;
  const leaving = new AbortController();
  const start = async (): Promise<void> => {
    try {
      const loaded = await loadStage(host, leaving.signal);
      // (the screen can shut between the load and this line)
      if (!loaded || leaving.signal.aborted) {
        loaded?.s.dispose();
        return;
      }
      ({ s } = loaded);
      grabs(s, begin);
      stageRef.current = s;
      show.setParts(loaded.parts);
      show.setStage(s);
    } catch {
      show.setFailed(true);
    }
  };
  void start();
  const dropKeys = takeKeys(run);
  return () => {
    leaving.abort();
    dropKeys();
    cancel();
    stageRef.current = null;
    s?.dispose();
    show.setStage(null);
    show.setFailed(false);
    run.leave();
    sheets.setBench(false);
    sheets.setOsSheet(false);
  };
}

export function useStageOpen(open: boolean, run: StageRun): { stage: Stage | null; parts: Part[]; failed: boolean } {
  const [stage, setStage] = useState<Stage | null>(null);
  const [parts, setParts] = useState<Part[]>([]);
  const [failed, setFailed] = useState(false);
  // oxlint-disable-next-line react-hooks/exhaustive-deps -- the screen opens once per `open`: `run` is new on each render
  useEffect(() => (open ? openStage(run, { setStage, setParts, setFailed }) : undefined), [open]);
  return { stage, parts, failed };
}
